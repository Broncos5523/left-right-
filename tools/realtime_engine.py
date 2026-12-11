"""Read-only realtime event journal, independent of television rendering.

ESPN event IDs are stable within a league/game. First observation is a baseline,
never a replay. Provider wallclock is optional; game clock is display metadata
only. Candidate events are NOT permission to mount production takeovers yet.
"""
from collections import OrderedDict, deque
from datetime import datetime, timezone
from threading import RLock
import re
import time

LEAGUES = {"nfl","cfb","nba","cbb","wnba","nhl","mlb"}
MAX_GAMES = 24
HISTORY = 128
MAX_AGE_MS = 30_000
LEAD_MS = 2_000

def now_ms():
    return int(time.time() * 1000)

def obj(x):
    return x if isinstance(x, dict) else {}

def arr(x):
    return x if isinstance(x, list) else []

def provider_time(p, observed):
    # Only explicit wall-clock fields. Never parse displayClock or period.
    for key in ("wallclock", "wallClock", "wallClockTime", "timeActual"):
        raw = p.get(key)
        if not isinstance(raw, str) or "T" not in raw:
            continue
        try:
            dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
            if dt.tzinfo is None:
                continue
            ms = int(dt.timestamp()*1000)
            if 0 < ms <= observed + 5000:
                return ms
        except (ValueError, OverflowError):
            pass
    return None

def classify(league, p):
    t = obj(p.get("type"))
    kind = str(t.get("text") or t.get("abbreviation") or "").lower()
    text = str(p.get("text") or p.get("shortText") or "")
    if re.search(r"\b(no play|overturned|nullified|reversed)\b", text, re.I):
        return None
    scored = p.get("scoringPlay") is True or p.get("_officialScoring") is True
    try:
        points = int(p.get("scoreValue") or 0)
    except (ValueError,TypeError):
        points = 0
    if league in {"nfl","cfb"}:
        if scored:
            if "touchdown" in kind or "touchdown" in text.lower():
                return "pick6" if "interception" in kind or "interception return" in text.lower() else "touchdown"
            if "field goal" in kind and not re.search(r"miss|no good|blocked",kind+" "+text,re.I):
                return "fieldgoal"
            if "safety" in kind:
                return "safety"
        if re.search(r"interception|intercepted",kind) or re.search(r"\bintercepted by\b",text,re.I):
            return "interception"
        if "fumble recovery" in kind and re.search(r"\brecovered\b",text,re.I):
            return "fumble-candidate" # receiving team needs verification
        if re.search(r"turnover on downs",kind+" "+text,re.I):
            return "downs-candidate"
    elif league in {"nba","cbb","wnba"}:
        if scored and points in (2,3):
            return "three-pointer" if points==3 else "made-basket"
        if "substitution" in kind:
            return "substitution"
        if re.search(r"fouled out|foul out",kind+" "+text,re.I):
            return "foulout-candidate"
    elif league=="nhl":
        if scored and "goal" in kind and not p.get("shootout") and "shootout" not in kind:
            return "goal"
    elif league=="mlb":
        if scored:
            return "home-run" if re.search(r"home run|homered",kind+" "+text,re.I) else "run-scored"
    return None

def football_turnovers(summary):
    """Credit defense using completed drive evidence, not the offensive play team."""
    comp=obj((arr(obj(summary.get("header")).get("competitions")) or [{}])[0])
    teams={str(obj(x.get("team")).get("id") or "") for x in arr(comp.get("competitors"))}
    teams.discard("")
    if len(teams)!=2:return {}
    d=obj(summary.get("drives"))
    previous=arr(d.get("previous"))
    current=obj(d.get("current"))
    drives=previous+([current] if current and not any(x.get("id")==current.get("id") for x in previous) else [])
    scoring={str(p.get("id")) for p in arr(summary.get("scoringPlays"))}
    out={}
    for i,drive in enumerate(drives):
        off=str(obj(drive.get("team")).get("id") or "")
        if off not in teams or not drive.get("id"):continue
        opponent=next(t for t in teams if t!=off)
        r=drive.get("result")
        result=" ".join(str(x) for x in (r if isinstance(r,str) else "",obj(r).get("text"),obj(r).get("displayName"),obj(r).get("shortDisplayName"),obj(r).get("abbreviation"),drive.get("description")) if x)
        if re.search(r"touchdown|missed field goal|punt",result,re.I):continue
        plays=[p for p in arr(drive.get("plays")) if p.get("id") and not re.search(r"end of|timeout|two.minute warning|end period",str(obj(p.get("type")).get("text") or ""),re.I)]
        if not plays:continue
        p=plays[-1];pid=str(p["id"])
        kind=str(obj(p.get("type")).get("text") or obj(p.get("type")).get("abbreviation") or "")
        desc=" ".join(str(x) for x in (kind,p.get("text"),p.get("shortText")) if x)
        if pid in scoring or p.get("scoringPlay") is True or re.search(r"no play|overturned|nullified|reversed|touchdown|penalty accepted|incomplete.*intercept",desc,re.I):continue
        explicit_int=bool(re.search(r"interception|intercepted",kind,re.I) or re.search(r"\bintercepted by\b|\bpass intercepted\b",desc,re.I))
        int_result=bool(re.search(r"\binterception\b|\bINT\b",result,re.I))
        downs_result=bool(re.search(r"turnover on downs|\bdowns\b",result,re.I))
        explicit_downs=bool(re.search(r"turnover on downs",desc,re.I))
        next_team=str(obj((drives[i+1] if i+1<len(drives) else {}).get("team")).get("id") or "")
        end=obj(p.get("end"))
        end_team=str(obj(end.get("team") or end.get("possessionTeam") or p.get("possessionTeam")).get("id") or "")
        if explicit_int or int_result and re.search(r"intercept",desc,re.I):
            if re.search(r"fumble",desc,re.I) and next_team!=opponent and end_team!=opponent:continue
            event_kind="interception"
        elif i<len(previous) and (downs_result or explicit_downs) and (str(obj(p.get("start")).get("down") or p.get("down"))=="4" or explicit_downs):
            if not downs_result and next_team!=opponent and end_team!=opponent:continue
            event_kind="downs-candidate"
        elif i<len(previous) and re.search(r"\bfumble\b",result,re.I) and re.search(r"fumble",desc,re.I) and (next_team==opponent or end_team==opponent):
            event_kind="fumble-candidate"
        else:continue
        out[pid]=(event_kind,opponent)
    return out

def extract(league, summary, observed):
    plays=arr(summary.get("plays"))
    drives=obj(summary.get("drives"))
    plays=plays+[p for d in arr(drives.get("previous"))+[obj(drives.get("current"))] for p in arr(obj(d).get("plays"))]
    # Official scoring list wins over a duplicate ordinary play object.
    plays=plays+[{**obj(p),"_officialScoring":True} for p in arr(summary.get("scoringPlays"))]
    unique=OrderedDict()
    for p in plays:
        p=obj(p)
        pid=str(p.get("id") or "")
        if not pid:continue
        if pid in unique:
            unique[pid]={**unique[pid],**p}
        else:unique[pid]=p
    credits=football_turnovers(summary) if league in {'nfl','cfb'} else {}
    out={}
    for pid,p in unique.items():
        kind=classify(league,p)
        if pid in credits:kind=credits[pid][0]
        if not kind:continue
        stamp=provider_time(p,observed)
        out[pid]={"playId":pid,"kind":kind,"providerAt":stamp,
                  "teamId":credits[pid][1] if pid in credits else str(obj(p.get("team")).get("id") or ""),
                  "period":obj(p.get("period")).get("number"),
                  "gameClock":obj(p.get("clock")).get("displayValue"),
                  "text":str(p.get("text") or p.get("shortText") or "")[:400],
                  "source":"espn","verification":"candidate"}
    return out

class RealtimeJournal:
    def __init__(self, clock=now_ms):
        self.clock=clock
        self.lock=RLock()
        self.games=OrderedDict()
        self.seq=self.clock()*1000

    def observe(self, league, event, summary, source='espn-summary', source_changed=False):
        event=str(event)
        if league not in LEAGUES or not re.fullmatch(r"\d{5,15}",event):
            raise ValueError("invalid game")
        if str(obj(summary.get("header")).get("id"))!=event:
            raise ValueError("wrong game")
        comp=obj((arr(obj(summary.get("header")).get("competitions")) or [{}])[0])
        state=obj(obj(comp.get("status")).get("type")).get("state")
        if state not in ("pre","in","post"):
            raise ValueError("missing game status")
        observed=self.clock()
        candidates=extract(league,summary,observed)
        key=(league,event)
        with self.lock:
            game=self.games.get(key)
            if game is None:
                if len(self.games)>=MAX_GAMES:self.games.popitem(last=False)
                self.games[key]={"seen":set(candidates),"events":deque(maxlen=HISTORY),"lastObserved":observed,"state":state}
                return []
            self.games.move_to_end(key)
            prev=game["state"]
            game["state"]=state
            game["lastObserved"]=observed
            fresh=[]
            for pid,p in candidates.items():
                if pid in game["seen"]:continue
                game["seen"].add(pid)
                if state=="pre" or prev=="post":continue
                stamp=p["providerAt"]
                if source_changed and stamp is None:continue
                if stamp is not None and observed-stamp>MAX_AGE_MS:continue
                self.seq+=1
                fresh.append({**p,"source":source,"id":league+":"+event+":"+pid,
                              "seq":self.seq,"league":league,"event":event,
                              "observedAt":observed,"releaseAt":observed+LEAD_MS,
                              "expiresAt":observed+LEAD_MS+8000,
                              "timestampBasis":"provider-wallclock" if stamp is not None else "first-observed"})
            game["events"].extend(fresh)
            return fresh

    def read(self,league,event,since=None):
        with self.lock:
            game=self.games.get((league,str(event)))
            events=list(game["events"]) if game else []
            now=self.clock()
            cursor=self.seq
            # New clients baseline; reconnects receive unexpired missed events only.
            return {"league":league,"event":str(event),"serverNow":now,"cursor":cursor,
                    "observedAt":game["lastObserved"] if game else None,
                    "events":[e for e in events if since is not None and e["seq"]>since and e["expiresAt"]>now],
                    "mode":"shadow-candidates"}
