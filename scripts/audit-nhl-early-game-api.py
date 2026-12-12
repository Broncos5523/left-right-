#!/usr/bin/env python3
"""Bounded historical NHL stats REST pilot, checking actual game-level coverage by era."""
import collections,hashlib,json,pathlib,time,urllib.request,urllib.parse,urllib.robotparser,urllib.error
OUT=pathlib.Path("nhl-early-game-api-pilot")
BASE="https://api.nhle.com/stats/rest/en/"
UA="ManCaveSportsBookHistoryAudit/1.0"
YEARS=(1917,1942,1967,1980,1997,2008,2009)
def get(url):
    with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":UA,"Accept":"application/json"}),timeout=40) as f:
        b=f.read(5_000_001)
    assert len(b)<=5_000_000
    return b,json.loads(b)
def main():
    OUT.mkdir(exist_ok=True)
    robot=urllib.robotparser.RobotFileParser()
    try:
        with urllib.request.urlopen(urllib.request.Request("https://api.nhle.com/robots.txt",headers={"User-Agent":UA}),timeout=30) as f:robot.parse(f.read().decode().splitlines())
    except urllib.error.HTTPError as e:
        if e.code!=404:raise
        robot.parse([])
    results=[];halt=False
    for y in YEARS:
        if halt:break
        for typ in (2,3):
            if halt:break
            for role in ("skater","goalie","team"):
                params={"isAggregate":"false","isGame":"true","start":0,"limit":50,"cayenneExp":f"seasonId={y}{y+1} and gameTypeId={typ}","sort":json.dumps([{"property":"gameId","direction":"ASC"}]+([{"property":"playerId","direction":"ASC"}] if role!="team" else [{"property":"teamId","direction":"ASC"}]),separators=(",",":"))}
                url=BASE+role+"/summary?"+urllib.parse.urlencode(params)
                if not robot.can_fetch(UA,url):
                    results.append({"season":y,"type":typ,"role":role,"status":"robots_disallowed"});halt=True;break
                try:
                    b,obj=get(url);rows=obj.get("data");total=obj.get("total")
                    assert isinstance(rows,list) and isinstance(total,int) and len(rows)<=50 and total>=len(rows)
                    path=OUT/f"{y}-{typ}-{role}.json";path.write_bytes(b)
                    fields=sorted(set().union(*(set(r) for r in rows))) if rows else []
                    games={str(r["gameId"]) for r in rows if r.get("gameId") is not None}
                    ids={str(r["playerId" if role!="team" else "teamId"]) for r in rows if r.get("playerId" if role!="team" else "teamId") is not None}
                    numeric=collections.Counter(k for r in rows for k,v in r.items() if isinstance(v,(int,float)) and not isinstance(v,bool))
                    results.append({"season":y,"type":typ,"role":role,"status":"game_granularity_observed" if rows and all(r.get("gameId") is not None for r in rows) else "no_game_granularity_or_empty","reportedRows":total,"sampleRows":len(rows),"sampleDistinctGames":len(games),"sampleDistinctIds":len(ids),"fields":fields,"numericFieldCounts":dict(numeric),"sha256":hashlib.sha256(b).hexdigest(),"source":url})
                except urllib.error.HTTPError as e:
                    results.append({"season":y,"type":typ,"role":role,"status":"http_error","httpStatus":e.code})
                    if e.code in (401,403,429,503):halt=True;break
                except Exception as e:results.append({"season":y,"type":typ,"role":role,"status":"error","error":repr(e)})
                time.sleep(1)
    report={"source":"NHL Stats REST API","requestedStartingSeasons":YEARS,"requestedGameTypes":[2,3],"reports":["skater/summary","goalie/summary","team/summary"],"requestsRecorded":len(results),"haltedOnAccessRestrictionOrRateLimit":halt,"results":results,"productionPromotionAllowed":False,"policy":"Small capped sample only, public read-only endpoints; respect robots and stop on access restrictions or rate limits. Reported totals are provider claims, not acquired rows. Check game-level keys and field availability; no missing-as-zero, no boxscore completeness claim. Rights and attribution review before distribution."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NHL_EARLY_API_PILOT",json.dumps([ {k:v for k,v in z.items() if k not in ("source","sha256","numericFieldCounts","fields")} for z in results]),flush=True)
    print("NHL_EARLY_API_SCHEMA",json.dumps({f'{z["season"]}-{z["type"]}-{z["role"]}':z.get("fields",[]) for z in results}),flush=True)
if __name__=="__main__":main()
