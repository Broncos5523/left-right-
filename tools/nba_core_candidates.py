"""NBA early-shot evidence. Shadow only: never mutate box scores or trigger TVs."""
from datetime import datetime, timezone
from urllib.parse import urlsplit
import re

def ref_id(value,kind):
    if not isinstance(value,dict):return ""
    direct=str(value.get("id") or "")
    if direct.isdigit():return direct
    url=urlsplit(str(value.get("$ref") or ""))
    if url.scheme not in ("http","https") or url.hostname!="sports.core.api.espn.com":return ""
    path=url.path.rstrip("/")
    if "/sports/basketball/leagues/nba/" not in path:return ""
    m=re.search(r"/"+kind+r"/(\d+)$",path)
    return m[1] if m else ""

def integer(value):
    if isinstance(value,bool) or value is None:return None
    try:
        n=int(value)
        return n if str(value)==str(n) or isinstance(value,int) else None
    except (ValueError,TypeError,OverflowError):return None

def early_baskets(summary,scoreboard,core_items,baseline_ids,now_ms):
    """Only one contiguous, scoreboard-corroborated 2/3 point basket.
    Keep source box stats unchanged; player total reconciliation remains necessary
    before a production animation may claim a new cumulative point total."""
    event=str(summary.get("header",{}).get("id",""))
    if not event.isdigit():return []
    sc=(summary.get("header",{}).get("competitions") or [{}])[0]
    match=next((e for e in scoreboard.get("events",[]) if str(e.get("id"))==event),None)
    if not match:return []
    bc=(match.get("competitions") or [{}])[0]
    if any(c.get("status",{}).get("type",{}).get("state")!="in" for c in (sc,bc)):return []
    teams={x.get("homeAway"):str(x.get("team",{}).get("id","")) for x in sc.get("competitors",[])}
    boardteams={x.get("homeAway"):str(x.get("team",{}).get("id","")) for x in bc.get("competitors",[])}
    if set(teams)!={"home","away"} or teams!=boardteams or not all(t.isdigit() for t in teams.values()):return []
    old={x.get("homeAway"):integer(x.get("score")) for x in sc["competitors"]}
    target={x.get("homeAway"):integer(x.get("score")) for x in bc["competitors"]}
    if any(n is None for n in [*old.values(),*target.values()]):return []
    changes={side:target[side]-old[side] for side in teams}
    sides=[s for s in changes if changes[s] in (2,3)]
    if len(sides)!=1:return []
    side=sides[0]
    if any(changes[s]!=0 for s in teams if s!=side):return []
    roster={str(a.get("athlete",{}).get("id")) for row in summary.get("boxscore",{}).get("players",[]) if str(row.get("team",{}).get("id"))==teams[side] for g in row.get("statistics",[]) for a in g.get("athletes",[]) if not a.get("didNotPlay")}
    known={str(p.get("id")) for p in summary.get("plays",[])}|set(baseline_ids)
    out=[]
    for p in core_items:
        pid=str(p.get("id",""))
        if not pid.isdigit() or not pid.startswith(event) or pid in known:continue
        text=str(p.get("text",""))
        if p.get("scoringPlay") is not True or p.get("shootingPlay") is not True or integer(p.get("scoreValue"))!=changes[side]:continue
        if re.search(r"free.throw|overturned|nullified|no play|misses",text,re.I):continue
        if ref_id(p.get("team"),"teams")!=teams[side]:continue
        if any(integer(p.get(s+"Score"))!=target[s] for s in teams):continue
        shooter=[ref_id(q.get("athlete"),"athletes") for q in p.get("participants",[]) if str(q.get("type","")).lower()=="shooter"]
        if len(shooter)!=1 or shooter[0] not in roster:continue
        try:age=now_ms-datetime.fromisoformat(str(p.get("wallclock","")).replace("Z","+00:00")).timestamp()*1000
        except (ValueError,TypeError):continue
        if not -5000<=age<=90000:continue
        normalized={**p,"team":{"id":teams[side]},"participants":[{"athlete":{"id":shooter[0]}}]}
        out.append({"id":pid,"source":"espn-core","play":normalized,"scoreboard":target,"boxscoreStatus":"not-yet-reconciled"})
    return out if len(out)==1 else []


def early_substitutions(summary,core_items,baseline_ids,now_ms):
    """Only explicit, recent substitutions with two uniquely identified teammates.
    No guesses from lineup flags or unlabelled participant order."""
    import unicodedata
    event=str(summary.get("header",{}).get("id",""))
    comp=(summary.get("header",{}).get("competitions") or [{}])[0]
    if not event.isdigit() or comp.get("status",{}).get("type",{}).get("state")!="in":return []
    teams={str(x.get("team",{}).get("id","")) for x in comp.get("competitors",[])}
    def norm(s):return re.sub(r"[^a-z0-9]","",unicodedata.normalize("NFKD",str(s)).encode("ascii","ignore").decode().lower())
    roster={}
    for row in summary.get("boxscore",{}).get("players",[]):
        tid=str(row.get("team",{}).get("id",""))
        if tid not in teams:continue
        for g in row.get("statistics",[]):
            for a in g.get("athletes",[]):
                person=a.get("athlete",{})
                pid=str(person.get("id",""))
                name=norm(person.get("displayName") or person.get("fullName") or "")
                if pid.isdigit() and name:roster.setdefault(tid,{}).setdefault(name,set()).add(pid)
    known={str(p.get("id")) for p in summary.get("plays",[])}|set(baseline_ids)
    out=[]
    for p in core_items:
        pid=str(p.get("id",""))
        if not pid.isdigit() or not pid.startswith(event) or pid in known:continue
        if "substitution" not in str(p.get("type",{}).get("text","")).lower():continue
        m=re.fullmatch(r"(.+?) enters the game for (.+?)[.]?",str(p.get("text","")),re.I)
        if not m:continue
        tid=ref_id(p.get("team"),"teams")
        if tid not in roster:continue
        ins=roster[tid].get(norm(m[1]),set());outs=roster[tid].get(norm(m[2]),set())
        if len(ins)!=1 or len(outs)!=1 or ins==outs:continue
        try:age=now_ms-datetime.fromisoformat(str(p.get("wallclock","")).replace("Z","+00:00")).timestamp()*1000
        except (ValueError,TypeError):continue
        if not -5000<=age<=35000:continue
        out.append({"id":pid,"source":"espn-core","kind":"substitution","teamId":tid,"inId":next(iter(ins)),"outId":next(iter(outs)),"play":{"id":pid,"text":p["text"],"period":p.get("period"),"clock":p.get("clock")}})
    return out[-5:]
