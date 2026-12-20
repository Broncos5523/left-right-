"""Shadow-only ESPN provider failover. Never chooses a provider based on RTT alone."""
from collections import OrderedDict, deque
from threading import Lock
from contextlib import contextmanager
from time import monotonic
from datetime import datetime
from zoneinfo import ZoneInfo
from realtime_engine import LEAGUES, extract, now_ms
from nba_core_shadow import NBACoreShadow
import hashlib
import json

SPORTS={"nfl":"football/nfl","cfb":"football/college-football","nba":"basketball/nba","cbb":"basketball/mens-college-basketball","wnba":"basketball/wnba","nhl":"hockey/nhl","mlb":"baseball/mlb"}

def urls(league,event):
    sport=SPORTS[league]
    return {
      "espn-summary":"https://site.api.espn.com/apis/site/v2/sports/"+sport+"/summary?event="+event,
      "espn-cdn":"https://cdn.espn.com/core/"+sport.split("/")[-1]+"/playbyplay?gameId="+event+"&xhr=1"
    }

def verified(source,raw,event):
    if not isinstance(raw,dict):raise ValueError("not an object")
    if source=="espn-cdn":
        raw=raw.get("gamepackageJSON") or raw.get("gamePackage") or raw
    header=raw.get("header") or {}
    if str(header.get("id"))!=str(event):raise ValueError("wrong or missing game identity")
    comps=header.get("competitions") or []
    state=(((comps[0].get("status") or {}).get("type") or {}).get("state") if comps else None)
    if state not in ("pre","in","post"):raise ValueError("missing game status")
    if not any(isinstance(raw.get(k),list) for k in ("plays","scoringPlays")) and not isinstance(raw.get("drives"),dict):
        raise ValueError("missing play data")
    return raw


def nfl_situation(summary,board,event):
    """Use only the matching game's authoritative scoreboard situation.
    Preserve the summary scores and credited plays for FX and box scores."""
    match=next((x for x in board.get("events",[]) if str(x.get("id"))==str(event)),None)
    if not match:return summary
    sc=(summary.get("header",{}).get("competitions") or [{}])[0]
    bc=(match.get("competitions") or [{}])[0]
    if {str(x.get("team",{}).get("id")) for x in sc.get("competitors",[])}!={str(x.get("team",{}).get("id")) for x in bc.get("competitors",[])}:return summary
    if bc.get("status",{}).get("type",{}).get("state")!="in":return summary
    if sc.get("status",{}).get("type",{}).get("state")!="in":return summary
    sit=bc.get("situation")
    if not isinstance(sit,dict) or not sit:return summary
    # Avoid applying a scoreboard situation that is behind the summary's period.
    sp=sc.get("status",{}).get("period")
    bp=bc.get("status",{}).get("period")
    if isinstance(sp,int) and isinstance(bp,int) and bp<sp:return summary
    return {**summary,"situation":sit,"scoreboardSituation":sit,"scoreboardStatus":bc.get("status",{}),"scoreboardScores":{str(x.get("team",{}).get("id")):x.get("score") for x in bc.get("competitors",[])}}



def mlb_situation(summary,board,event):
    """Use only the same game's same-inning, same-score live situation."""
    sc=(summary.get("header",{}).get("competitions") or [{}])[0]
    match=next((x for x in board.get("events",[]) if str(x.get("id"))==str(event)),None)
    if not match:return summary
    bc=(match.get("competitions") or [{}])[0]
    a,b=sc.get("status",{}),bc.get("status",{})
    if any(s.get("type",{}).get("state")!="in" for s in (a,b)):return summary
    if a.get("period") is None or a.get("period")!=b.get("period"):return summary
    def half(s):
        text=str(s.get("type",{}).get("shortDetail") or s.get("type",{}).get("detail") or "").lower()
        if text.startswith("top"):return "top"
        if text.startswith("bot"):return "bottom"
        return ""
    if not half(a) or half(a)!=half(b):return summary
    def scores(c):
        return {str(x.get("team",{}).get("id","")):str(x.get("score")) for x in c.get("competitors",[])}
    aa,bb=scores(sc),scores(bc)
    if len(aa)!=2 or aa!=bb or not all(k.isdigit() and v.isdigit() for k,v in aa.items()):return summary
    sit=bc.get("situation")
    if not isinstance(sit,dict) or not sit:return summary
    return {**summary,"scoreboardSituation":sit,"scoreboardStatus":b}

def core_plays(fetch,event,league="nfl"):
    sport="football" if league=="nfl" else "basketball"
    if league not in ("nfl","nba"):raise ValueError("unsupported Core league")
    url=f"https://sports.core.api.espn.com/v2/sports/{sport}/leagues/{league}/events/{event}/competitions/{event}/plays?limit={500 if league=='nfl' else 1000}"
    data=fetch(url)
    if data.get("pageCount",1)>1:
        data=fetch(url+"&page="+str(int(data["pageCount"])))
    items=data.get("items",[])
    if not any(p.get("id") for p in items):
        # Never follow arbitrary links from upstream.
        from concurrent.futures import ThreadPoolExecutor
        refs=[p.get("$ref","").replace("http://","https://") for p in items[-5:]]
        prefix=f"https://sports.core.api.espn.com/v2/sports/{sport}/leagues/{league}/events/{event}/competitions/{event}/plays/"
        refs=[r for r in refs if r.startswith(prefix) and r[len(prefix):].split("?")[0].isdigit()]
        with ThreadPoolExecutor(max_workers=5) as pool:
            items=list(pool.map(fetch,refs))
    return [p for p in items if str(p.get("id","")).startswith(event) and str(p.get("id","")).isdigit()]

def core_confirmed(summary,items,state,event):
    """Isolate verified early events from the box score and analytics inputs.
    Core never overrides player statistics. Scoring requires scoreboard corroboration."""
    import re
    from datetime import timezone
    ids={str(p.get("id")) for p in items}
    seen=state.get("coreSeen")
    if seen is None:
        state["coreSeen"]=ids
        state["coreBaselineScores"]={str(x.get("team",{}).get("id")):x.get("score") for x in (summary.get("header",{}).get("competitions") or [{}])[0].get("competitors",[])}
        return []
    state["coreSeen"]=seen|ids
    candidates=state.setdefault("corePending",{})
    comp=(summary.get("header",{}).get("competitions") or [{}])[0]
    teams={str(x.get("team",{}).get("id")):x for x in comp.get("competitors",[])}
    if len(teams)!=2 or comp.get("status",{}).get("type",{}).get("state")!="in":return []
    def team_id(p):
        if not isinstance(p,dict):return ""
        t=p.get("team") or {}
        if not isinstance(t,dict):return ""
        return str(t.get("id") or str(t.get("$ref","")).split("?")[0].rstrip("/").split("/")[-1])
    def score(v):
        try:return int(v)
        except (ValueError,TypeError):return None
    official={str(p.get("id")) for p in summary.get("scoringPlays",[])}
    drives=summary.get("drives") or {}
    known_plays={str(p.get("id")) for d in (drives.get("previous") or [])+[drives.get("current") or {}] for p in d.get("plays",[])}
    for p in items:
        pid=str(p["id"])
        if pid in seen or pid in known_plays or pid in official:continue
        text=str(p.get("text",""))
        typ=str((p.get("type") or {}).get("text",""))
        if re.search(r"no play|overturned|nullified|reversed|penalty accepted",text,re.I):continue
        start,end=team_id(p.get("start")),team_id(p.get("end"))
        if re.search(r"fumble recovery\s*\(opponent\)|interception return",typ,re.I) and not re.search(r"touchdown",text,re.I) and start in teams and end in teams and start!=end:
            candidates[pid]={"kind":"turnover","play":p,"offense":start,"defense":end}
        elif re.search(r"field goal good|touchdown|safety",typ,re.I) and not re.search(r"no good|missed|blocked|extra point",text,re.I):
            tid=team_id(p)
            if tid in teams:
                candidates[pid]={"kind":"score","play":p,"team":tid}
    # The first Core observation is a baseline, not a historical replay.
    # Keep only recent candidates and require exact score corroboration.
    now=datetime.now(timezone.utc).timestamp()
    confirmed=[]
    for pid,entry in list(candidates.items()):
        p=entry["play"]
        try:age=now-datetime.fromisoformat(str(p.get("wallclock","")).replace("Z","+00:00")).timestamp()
        except (ValueError,TypeError):age=1e9
        if age>180 or age< -10 or pid in official or (entry["kind"]=="turnover" and pid in known_plays):
            candidates.pop(pid,None);continue
        if entry["kind"]=="score":
            tid=entry["team"]
            side=teams[tid].get("homeAway")
            if side not in ("home","away"):continue
            target=score(p.get(side+"Score"))
            board=score((summary.get("scoreboardScores") or {}).get(tid))
            old=score(teams[tid].get("score"))
            # Exact official scoreboard score, never infer points from text alone.
            base=score(state.get("coreBaselineScores",{}).get(tid))
            if target is None or board!=target or old is None or base is None or target<=base or target<old:continue
            typ=str((p.get("type") or {}).get("text","")).lower()
            points=3 if "field goal" in typ else 2 if "safety" in typ else 6
            if target-old not in (0,points,points+1 if points==6 else points):continue
        confirmed.append(entry)
    return confirmed[-12:]

class ProviderRouter:
    """One request per active game per interval, alternate on error.
    Source changes seed un-timestamped unknown plays instead of replaying history.
    Explicit fresh wallclock events are eligible. No cross-provider-ID guessing.
    """
    def __init__(self,fetch,journal,clock=now_ms,interval=4.0):
        self.fetch=fetch
        self.journal=journal
        self.clock=clock
        self.interval=interval
        self.lock=Lock()
        self.games=OrderedDict()
        self.nba_shadow=NBACoreShadow(fetch,core_plays,clock)
    @contextmanager
    def game_state(self,key,create=True):
        # The registry lock protects only lookup and eviction, never network I/O.
        with self.lock:
            state=self.games.get(key)
            if state is None and create:
                if len(self.games)>=24:
                    idle=next((k for k,v in self.games.items() if not v["users"]),None)
                    if idle is None:raise RuntimeError("active game capacity reached")
                    self.games.pop(idle)
                state={"lastAttempt":-1e30,"source":None,"lastSuccess":None,"errors":{},"httpMs":None,"attempts":0,"snapshots":deque(maxlen=6),"lock":Lock(),"users":0,"league":key[0],"event":key[1]}
                self.games[key]=state
            if state is not None:
                state["users"]+=1
                self.games.move_to_end(key)
        if state is None:
            yield None
            return
        try:
            with state["lock"]:
                yield state
        finally:
            with self.lock:
                state["users"]-=1
    def poll(self,league,event):
        if league not in LEAGUES or not str(event).isdigit():raise ValueError("invalid game")
        event=str(event)
        key=(league,event)
        # Same-game readers share a fetch; different games do not block each other.
        with self.game_state(key) as state:
            if monotonic()-state["lastAttempt"]<self.interval:return self.status(state)
            state["lastAttempt"]=monotonic()
            for source,url in urls(league,event).items():
                started=monotonic()
                state["attempts"]+=1
                try:
                    summary=verified(source,self.fetch(url),event)
                    if league in ("nfl","cfb","mlb"):
                        comp=(summary.get("header",{}).get("competitions") or [{}])[0]
                        date=comp.get("date") or summary.get("header",{}).get("date")
                        if date and comp.get("status",{}).get("type",{}).get("state")=="in":
                            try:
                                day=datetime.fromisoformat(date.replace("Z","+00:00")).astimezone(ZoneInfo("America/New_York")).strftime("%Y%m%d")
                                board=self.fetch("https://site.api.espn.com/apis/site/v2/sports/"+SPORTS[league]+"/scoreboard?dates="+day+("&limit=25" if league=="nfl" else "&limit=500&groups=80" if league=="cfb" else "&limit=100"))
                                summary=mlb_situation(summary,board,event) if league=='mlb' else nfl_situation(summary,board,event)
                                state["errors"].pop("nfl-scoreboard",None)
                            except Exception as e:state["errors"]["nfl-scoreboard"]=str(e)[:160]
                    if league=="nfl" and (summary.get("header",{}).get("competitions") or [{}])[0].get("status",{}).get("type",{}).get("state")=="in":
                        try:
                            items=core_plays(self.fetch,event)
                            summary={**summary,"coreConfirmedEvents":core_confirmed(summary,items,state,event)}
                            state["errors"].pop("espn-core",None)
                        except Exception as e:state["errors"]["espn-core"]=str(e)[:160]
                    switched=state["source"] is not None and state["source"]!=source
                    self.journal.observe(league,event,summary,source=source,source_changed=switched)
                    observed=self.clock()
                    if league in ("nfl","nba","cbb","wnba","cfb","mlb"):
                        compact={k:summary[k] for k in ("header","boxscore","scoringPlays","drives","plays","situation","winprobability","winProbability","injuries","leaders","scoreboardSituation","scoreboardStatus","scoreboardScores","coreConfirmedEvents") if k in summary}
                        if league in ("nba","cbb","wnba","mlb"):compact=summary  # preserve all approved analytics inputs
                        encoded=json.dumps(compact,sort_keys=True,separators=(",",":"),allow_nan=False)
                        digest=hashlib.sha256(encoded.encode()).hexdigest()
                        if switched or digest!=state.get("snapshotDigest"):
                            if state["snapshots"]:observed=max(observed,state["snapshots"][-1]["seq"]+1)
                            # Freeze the published value; later source mutations cannot
                            # silently change an already scheduled snapshot.
                            state["snapshots"].append({"seq":observed,"releaseAt":observed+2000,"summary":json.loads(encoded)})
                            state["snapshotDigest"]=digest
                    state.update(source=source,lastSuccess=self.clock(),httpMs=round((monotonic()-started)*1000))
                    state["errors"].pop(source,None)
                    if league=="nba":
                        try:self.nba_shadow.observe(event,summary)
                        except Exception:pass  # audit cannot interrupt production
                    return self.status(state)
                except Exception as e:
                    state["errors"][source]=(type(e).__name__+": "+str(e))[:160]
            return self.status(state)
    def snapshots(self,league,event,since=None):
        with self.game_state((league,str(event)),create=False) as state:
            records=list(state["snapshots"]) if state else []
            return records[-1:] if not since else [r for r in records if r["seq"]>since]
    def status(self,state):
        now=self.clock()
        last=state["lastSuccess"]
        audit={"nbaCoreShadow":self.nba_shadow.status(state["event"])} if state.get("league")=="nba" else {}
        return {**audit,"source":state["source"],"lastSuccessAt":last,"ageMs":None if last is None else max(0,now-last),
                "httpMs":state["httpMs"],"errors":dict(state["errors"]),"attempts":state["attempts"],
                "mode":"degraded" if last is None or now-last>15000 else ("fallback" if state["source"]=="espn-cdn" else "primary")}
