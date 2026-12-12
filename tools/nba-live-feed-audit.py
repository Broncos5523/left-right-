"""Read-only NBA CDN vs ESPN arrival-time audit. No production writes."""
import argparse,json,re,time,urllib.request,statistics
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime,timezone
from zoneinfo import ZoneInfo

NBA="https://cdn.nba.com/static/json/liveData/"
ESPN="https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event="
def get(url):
    req=urllib.request.Request(url,headers={"Accept":"application/json","User-Agent":"ManCaveSportsBook/1.0","Cache-Control":"no-cache"})
    with urllib.request.urlopen(req,timeout=8) as r:
        raw=r.read(8_000_001)
        if len(raw)>8_000_000:raise ValueError("response size limit")
        return json.loads(raw),{k:r.headers.get(k) for k in ("Age","Date","Cache-Control")}

def clock_ms(v):
    s=str(v or "")
    m=re.fullmatch(r"PT(\d+)M(\d+(?:\.\d+)?)S",s)
    if not m:m=re.fullmatch(r"(\d+):(\d+(?:\.\d+)?)",s)
    return round((int(m[1])*60+float(m[2]))*1000) if m else None

def utc_ms(v):
    try:
        d=datetime.fromisoformat(str(v).replace("Z","+00:00"))
        return round(d.timestamp()*1000) if d.tzinfo else None
    except (ValueError,TypeError):return None

def map_game(summary,board,event):
    h=summary.get("header",{})
    if str(h.get("id"))!=event:raise ValueError("ESPN game mismatch")
    c=h["competitions"][0]
    teams={x["homeAway"]:x["team"]["abbreviation"].upper() for x in c["competitors"]}
    aliases={"SA":"SAS","GS":"GSW","NY":"NYK","NO":"NOP","UTAH":"UTA","WSH":"WAS","BKN":"BKN"}
    teams={k:aliases.get(v,v) for k,v in teams.items()}
    date=c.get("date") or h.get("date")
    start=utc_ms(date)
    if start is None:raise ValueError("missing ESPN date")
    local_day=datetime.fromtimestamp(start/1000,timezone.utc).astimezone(ZoneInfo("America/New_York")).date()
    matches=[]
    for g in board["scoreboard"]["games"]:
        gid=str(g.get("gameId",""))
        when=utc_ms(g.get("gameTimeUTC"))
        if re.fullmatch(r"\d{10}",gid) and when is not None and datetime.fromtimestamp(when/1000,timezone.utc).astimezone(ZoneInfo("America/New_York")).date()==local_day and g.get("homeTeam",{}).get("teamTricode")==teams.get("home") and g.get("awayTeam",{}).get("teamTricode")==teams.get("away"):
            matches.append(gid)
    if len(matches)!=1:raise ValueError(f"NBA mapping not unique: {teams}, {local_day}, matches={matches}")
    return matches[0],teams

def score_key(period,home,away):
    try:
        a,b,c=int(period),int(home),int(away)
        return (a,b,c) if a>0 and min(b,c)>=0 else None
    except (ValueError,TypeError):return None

def nba_events(d,gid):
    g=d["game"]
    if str(g.get("gameId"))!=gid:raise ValueError("NBA game mismatch")
    scores={};subs={}
    for a in g.get("actions",[]):
        aid=str(a.get("actionNumber",""))
        if not aid:continue
        if a.get("isFieldGoal")==1 and str(a.get("shotResult","")).lower()=="made":
            k=score_key(a.get("period"),a.get("scoreHome"),a.get("scoreAway"))
            if k:scores[aid]={"key":k,"clock":clock_ms(a.get("clock")),"team":a.get("teamTricode"),"name":a.get("playerNameI") or a.get("playerName"),"actual":utc_ms(a.get("timeActual")),"desc":a.get("description")}
        if str(a.get("actionType","")).lower()=="substitution" and str(a.get("subType","")).lower() in ("in","out") and a.get("personId"):
            subs[aid]={"direction":a["subType"].lower(),"name":a.get("playerNameI") or a.get("playerName"),"team":a.get("teamTricode"),"clock":clock_ms(a.get("clock")),"period":a.get("period"),"actual":utc_ms(a.get("timeActual"))}
    return scores,subs

def espn_events(d,event):
    if str(d.get("header",{}).get("id"))!=event:raise ValueError("ESPN game mismatch")
    scores={};subs={}
    plays={str(p.get("id")):p for p in d.get("plays",[]) if p.get("id")}
    for p in d.get("scoringPlays",[]):
        if p.get("id"):plays[str(p["id"])]={**plays.get(str(p["id"]),{}),**p,"scoringPlay":True}
    for aid,p in plays.items():
        desc=str(p.get("text",""))
        if p.get("scoringPlay") is True and p.get("scoreValue") in (2,3,"2","3") and "free throw" not in desc.lower():
            k=score_key(p.get("period",{}).get("number"),p.get("homeScore"),p.get("awayScore"))
            if k:scores[aid]={"key":k,"clock":clock_ms(p.get("clock",{}).get("displayValue")),"actual":utc_ms(p.get("wallclock") or p.get("timeActual")),"desc":desc}
        if re.search(r"enters the game for",desc,re.I):subs[aid]={"desc":desc,"clock":clock_ms(p.get("clock",{}).get("displayValue"))}
    return scores,subs

def timed(fn,url):
    start=time.monotonic()
    try:
        d,headers=get(url);return {"data":d,"at":round(time.time()*1000),"rttMs":round((time.monotonic()-start)*1000),"headers":headers}
    except Exception as e:return {"error":str(e)[:200]}

def core_sample(event):
    url=f"https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba/events/{event}/competitions/{event}/plays?limit=1000"
    d,h=get(url)
    if d.get("pageCount",1)>1:d,h=get(url+"&page="+str(int(d["pageCount"])))
    items=d.get("items",[])
    if items and not any(p.get("id") for p in items):
        prefix=f"https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba/events/{event}/competitions/{event}/plays/"
        refs=[p.get("$ref","").replace("http://","https://") for p in items[-12:]]
        refs=[r for r in refs if r.startswith(prefix) and r[len(prefix):].split("?")[0].isdigit()]
        with ThreadPoolExecutor(max_workers=4) as pool:items=[v[0] for v in pool.map(get,refs)]
    valid=[p for p in items if str(p.get("id","")).isdigit() and str(p["id"]).startswith(event)]
    if not valid:raise ValueError("No verified Core plays")
    return {"header":{"id":event},"plays":valid},h

def core_compare(event,seconds,report):
    state={n:{"seen":None,"new":{},"subs":{},"rtt":[],"errors":[],"latest":[]} for n in ("core","summary")}
    def sample(n):
        started=time.monotonic()
        try:
            d,h=core_sample(event) if n=="core" else get(ESPN+event)
            at=round(time.time()*1000);scores,subs=espn_events(d,event)
            return at,round((time.monotonic()-started)*1000),scores,subs,d.get("plays",[])
        except Exception as e:return str(e)[:200]
    end=time.monotonic()+seconds
    with ThreadPoolExecutor(max_workers=2) as pool:
        while time.monotonic()<end:
            tick=time.monotonic();fs={n:pool.submit(sample,n) for n in state}
            for n,f in fs.items():
                r=f.result();s=state[n]
                if isinstance(r,str):s["errors"].append(r);continue
                at,rtt,scores,subs,plays=r;s["rtt"].append(rtt)
                records={**{k:("basket",v) for k,v in scores.items()},**{k:("substitution",v) for k,v in subs.items()}}
                s["latest"]=[{"id":p.get("id"),"text":p.get("text"),"type":p.get("type"),"clock":p.get("clock"),"wallclock":p.get("wallclock"),"scoreValue":p.get("scoreValue"),"participants":p.get("participants")} for p in plays[-3:]]
                if s["seen"] is None:s["seen"]=set(records);continue
                for k,(kind,v) in records.items():
                    if k not in s["seen"]:s["new"][k]={"kind":kind,"observed":at,**v}
                s["seen"].update(records)
            time.sleep(max(0,4-(time.monotonic()-tick)))
    matches=[]
    a,b=state["core"]["new"],state["summary"]["new"]
    for k in a.keys()&b.keys():
        x,y=a[k],b[k]
        if x["kind"]!=y["kind"] or x.get("key")!=y.get("key"):continue
        matches.append({"id":k,"kind":x["kind"],"coreLeadMs":y["observed"]-x["observed"],"description":y.get("desc")})
    return {"event":event,"accessProbes":report,"comparison":"ESPN Core vs Summary","sources":{n:{"successfulSamples":len(s["rtt"]),"medianRttMs":statistics.median(s["rtt"]) if s["rtt"] else None,"errors":s["errors"],"newEvents":s["new"],"latestPlaySamples":s["latest"]} for n,s in state.items()},"matchedEvents":matches,"medianCoreLeadMs":statistics.median([m["coreLeadMs"] for m in matches]) if matches else None,"caveat":"Matching exact ESPN play IDs; first sample excluded; 4-second sampling uncertainty; no matches means no measured lead. Runner observation is not TV latency."}

def audit(event,seconds):
    # Probe independently: a forbidden NBA request must not erase ESPN results.
    probes={"espn-summary":ESPN+event,"nba-scoreboard":NBA+"scoreboard/todaysScoreboard_00.json","espn-core":f"https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba/events/{event}/competitions/{event}/plays?limit=1000"}
    with ThreadPoolExecutor(max_workers=3) as pool:
        pending={n:pool.submit(timed,None,url) for n,url in probes.items()}
        results={n:f.result() for n,f in pending.items()}
    report={n:{k:v for k,v in r.items() if k!="data"} for n,r in results.items()}
    for n,r in results.items():
        if "data" in r:report[n]["responseKeys"]=list(r["data"])[:12]
    print("INDEPENDENT ACCESS PROBES",json.dumps(report),flush=True)
    if "data" not in results["espn-summary"] or "data" not in results["nba-scoreboard"]:
        if "data" in results["espn-summary"] and "data" in results["espn-core"]:return core_compare(event,seconds,report)
        return {"event":event,"accessProbes":report,"caveat":"Mapping prerequisites unavailable; no cross-feed latency conclusion."}
    initial=results["espn-summary"]["data"];board=results["nba-scoreboard"]["data"]
    gid,teams=map_game(initial,board,event)
    print("VERIFIED GAME",event,gid,teams,flush=True)
    sources={"nba":(NBA+"playbyplay/playbyplay_"+gid+".json",nba_events,gid),"espn":(ESPN+event,espn_events,event)}
    states={n:{"baseline":None,"seen":set(),"subs":set(),"new":[],"newSubs":[],"errors":[],"rtt":[],"ages":[]} for n in sources}
    end=time.monotonic()+seconds
    with ThreadPoolExecutor(max_workers=2) as pool:
        while time.monotonic()<end:
            started=time.monotonic()
            results={n:pool.submit(timed,None,x[0]) for n,x in sources.items()}
            for n,f in results.items():
                s=states[n];r=f.result()
                if "error" in r:s["errors"].append(r["error"]);continue
                try:a,b=sources[n][1](r["data"],sources[n][2])
                except Exception as e:s["errors"].append(str(e));continue
                s["rtt"].append(r["rttMs"]);s["ages"].append(r["headers"].get("Age"))
                if s["baseline"] is None:
                    s["baseline"]=r["at"];s["seen"].update(a);s["subs"].update(b);continue
                for i,v in a.items():
                    if i not in s["seen"]:s["new"].append({**v,"id":i,"observed":r["at"]})
                for i,v in b.items():
                    if i not in s["subs"]:s["newSubs"].append({**v,"id":i,"observed":r["at"]})
                s["seen"].update(a);s["subs"].update(b)
            time.sleep(max(0,4-(time.monotonic()-started)))
    matched=[]
    for a in states["nba"]["new"]:
        candidates=[b for b in states["espn"]["new"] if b["key"]==a["key"] and a["clock"] is not None and b["clock"] is not None and abs(b["clock"]-a["clock"])<=2000]
        if len(candidates)==1 and sum(x["key"]==a["key"] for x in states["nba"]["new"])==1:
            b=candidates[0];matched.append({"score":a["key"],"nbaAction":a["id"],"espnPlay":b["id"],"nbaLeadMs":b["observed"]-a["observed"],"nbaDescription":a["desc"],"espnDescription":b["desc"]})
    result={"event":event,"nbaGameId":gid,"teams":teams,"accessProbes":report,"sources":{n:{"successfulSamples":len(s["rtt"]),"medianRttMs":statistics.median(s["rtt"]) if s["rtt"] else None,"cacheAge":s["ages"],"errors":s["errors"],"newBaskets":s["new"],"newSubstitutions":s["newSubs"]} for n,s in states.items()},"matchedBaskets":matched,"medianNbaLeadMs":statistics.median([m["nbaLeadMs"] for m in matched]) if matched else None,"caveat":"Observed arrival difference on GitHub runner; 4-second sampling uncertainty; not broadcast or Render timing. Baselines excluded."}
    return result

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--event",default="401909456");p.add_argument("--seconds",type=int,default=75);a=p.parse_args()
    try:result=audit(a.event,max(20,min(180,a.seconds)))
    except Exception as e:result={"event":a.event,"error":str(e),"caveat":"No latency conclusion"}
    with open("nba-feed-audit.json","w") as f:json.dump(result,f,indent=2)
    print(json.dumps(result,indent=2),flush=True)
