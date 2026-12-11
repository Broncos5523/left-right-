"""Bounded read-only latency experiment. No provider is promoted by this script.
HTTP response time is distinct from event arrival time. Cross-provider arrival
comparisons require an exact event identity match (never compare raw IDs).
"""
import argparse, concurrent.futures, json, time, urllib.request
from datetime import datetime, timezone
from pathlib import Path
from realtime_engine import extract

SPORTS={"nfl":"football/nfl","cfb":"football/college-football","nba":"basketball/nba","cbb":"basketball/mens-college-basketball","wnba":"basketball/wnba","nhl":"hockey/nhl","mlb":"baseball/mlb"}
def request(url):
    start=time.monotonic()
    try:
        with urllib.request.urlopen(urllib.request.Request(url,headers={"Accept":"application/json","User-Agent":"ManCaveSportsBook personal latency benchmark"}),timeout=10) as r:
            raw=r.read(5_000_001)
            if len(raw)>5_000_000:raise ValueError("response too large")
            data=json.loads(raw)
            return {"ok":True,"httpMs":round((time.monotonic()-start)*1000),"at":int(time.time()*1000),"bytes":len(raw),"age":r.headers.get("Age"),"data":data}
    except Exception as e:
        return {"ok":False,"httpMs":round((time.monotonic()-start)*1000),"at":int(time.time()*1000),"error":type(e).__name__+": "+str(e)[:140]}
def summary_url(league,event):
    return "https://site.api.espn.com/apis/site/v2/sports/"+SPORTS[league]+"/summary?event="+event
def endpoints(league,event,official=None):
    slug=SPORTS[league].split("/")[-1]
    urls={"espn-summary":summary_url(league,event),
          "espn-cdn":"https://cdn.espn.com/core/"+slug+"/playbyplay?gameId="+event+"&xhr=1"}
    if official:
        if league in {"nba","wnba"} and len(official)==10 and official.isdigit():
            urls["league-pbp"]="https://cdn."+league+".com/static/json/liveData/playbyplay/playbyplay_"+official+".json"
        elif league=="nhl" and len(official)==10 and official.isdigit():
            urls["league-pbp"]="https://api-web.nhle.com/v1/gamecenter/"+official+"/play-by-play"
        elif league=="mlb" and official.isdigit():
            urls["league-pbp"]="https://statsapi.mlb.com/api/v1.1/game/"+official+"/feed/live"
    return urls
def normalize(source,data,league,event,official,at):
    if source=="espn-cdn":
        data=data.get("gamepackageJSON") or data.get("gamePackage") or data
    if source.startswith("espn"):
        if str((data.get("header") or {}).get("id"))!=event:
            raise ValueError("missing verified ESPN game identity")
        return [{"id":p["playId"],"kind":p["kind"],"providerAt":p["providerAt"],"text":p["text"],"period":p["period"],"clock":p["gameClock"]} for p in extract(league,data,at).values()]
    if league in {"nba","wnba"}:
        game=data.get("game") or {}
        if str(game.get("gameId"))!=official:raise ValueError("wrong league game")
        return [{"id":str(p.get("actionNumber")),"kind":p.get("actionType"),"providerAt":p.get("timeActual"),"text":p.get("description"),"period":p.get("period"),"clock":p.get("clock")} for p in game.get("actions",[]) if p.get("actionNumber") is not None]
    if league=="nhl":
        if str(data.get("id"))!=official:raise ValueError("wrong NHL game")
        return [{"id":str(p["eventId"]),"kind":p.get("typeDescKey"),"providerAt":None,"period":(p.get("periodDescriptor") or {}).get("number"),"clock":p.get("timeRemaining")} for p in data.get("plays",[]) if "eventId" in p]
    if league=="mlb":
        if str(data.get("gamePk"))!=official:raise ValueError("wrong MLB game")
        return [{"id":str(p["atBatIndex"]),"kind":(p.get("result") or {}).get("eventType"),"providerAt":(p.get("about") or {}).get("endTime"),"period":(p.get("about") or {}).get("inning"),"text":(p.get("result") or {}).get("description")} for p in (data.get("liveData") or {}).get("plays",{}).get("allPlays",[]) if "atBatIndex" in p and (p.get("about") or {}).get("isComplete")]
    raise ValueError("unsupported source")
def main():
    p=argparse.ArgumentParser()
    p.add_argument("--league",choices=SPORTS,default="nfl")
    p.add_argument("--event",default="401873109")
    p.add_argument("--official-id",help="Explicit independently verified same-matchup league ID. No guessing.")
    p.add_argument("--rounds",type=int,default=3)
    p.add_argument("--output",default="realtime-benchmark.json")
    args=p.parse_args()
    if not args.event.isdigit():p.error("numeric ESPN event required")
    urls=endpoints(args.league,args.event,args.official_id)
    seen={};rows=[];first={}
    for i in range(max(1,min(4,args.rounds))):
        with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
            jobs={s:pool.submit(request,u) for s,u in urls.items()}
            for source,j in jobs.items():
                r=j.result();data=r.pop("data",{})
                row={"round":i,"source":source,**r}
                if r["ok"]:
                    try:
                        plays=normalize(source,data,args.league,args.event,args.official_id,r["at"])
                        ids={x["id"] for x in plays}
                        fresh=[] if source not in seen else [x for x in plays if x["id"] not in seen[source]]
                        seen.setdefault(source,set()).update(ids)
                        row.update({"verifiedIdentity":True,"events":len(plays),"newEvents":fresh[:20]})
                        # ESPN alternate shares IDs. Cross-provider IDs are NOT equivalent.
                        if source.startswith("espn"):
                            for item in fresh:first.setdefault(item["id"],{})[source]=r["at"]
                    except Exception as e:row.update({"verifiedIdentity":False,"schemaError":str(e)})
                rows.append(row);print(json.dumps(row,ensure_ascii=False),flush=True)
        if i+1<min(4,args.rounds):time.sleep(8)
    pairs=[{"playId":k,"cdnMinusSummaryMs":v["espn-cdn"]-v["espn-summary"]} for k,v in first.items() if len(v)==2]
    report={"league":args.league,"event":args.event,"officialId":args.official_id,"rounds":rows,"matchedESPNArrivalDifferences":pairs,"note":"HTTP RTT is not broadcast latency. Arrival differences are sampled at eight-second resolution; no live matches means no ranking."}
    Path(args.output).write_text(json.dumps(report,indent=2),encoding="utf-8")
if __name__=="__main__":main()
