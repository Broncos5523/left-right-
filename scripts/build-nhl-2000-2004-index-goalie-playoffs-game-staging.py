#!/usr/bin/env python3
"""Acquire bounded earliest NHL seasons; preserve null values and source provenance."""
import collections,csv,gzip,hashlib,json,pathlib,time,urllib.request,urllib.parse,urllib.robotparser,urllib.error
OUT=pathlib.Path("nhl-2000-2004-index-goalie-playoffs-game-staging")
PILOT=pathlib.Path("nhl-early-game-api-pilot")
BASE="https://api.nhle.com/stats/rest/en/"
UA="ManCaveSportsBookHistoryAudit/1.0"
YEARS=range(2000,2004)
LIMIT=100
MAX_REQUESTS=600
def get(url):
    with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":UA,"Accept":"application/json"}),timeout=45) as f:b=f.read(8_000_001)
    assert len(b)<=8_000_000
    return b,json.loads(b)
def main():
    OUT.mkdir(exist_ok=True)
    pilot=json.loads((PILOT/"manifest.json").read_text())
    assert pilot["requestsRecorded"]==42 and not pilot["haltedOnAccessRestrictionOrRateLimit"]
    assert all(z["status"]=="game_granularity_observed" for z in pilot["results"])
    robot=urllib.robotparser.RobotFileParser()
    try:
        with urllib.request.urlopen(urllib.request.Request("https://api.nhle.com/robots.txt",headers={"User-Agent":UA}),timeout=30) as f:robot.parse(f.read().decode().splitlines())
    except urllib.error.HTTPError as e:
        if e.code!=404:raise
        robot.parse([])
    rows={};assets=[];coverage=[];issues=collections.Counter();requests=0;halt=False
    for y in YEARS:
        if halt:break
        for typ in (2,3):
            if halt:break
            for role in (("team","goalie") if typ==2 else ("team","skater","goalie")):
                if halt:break
                start=0;expected=None;seen=set();status="complete_report"
                while expected is None or start<expected:
                    if requests>=MAX_REQUESTS:status="request_budget_reached";halt=True;break
                    params={"isAggregate":"false","isGame":"true","start":start,"limit":LIMIT,"cayenneExp":f"seasonId={y}{y+1} and gameTypeId={typ}","sort":json.dumps([{"property":"gameId","direction":"ASC"},{"property":"teamId" if role=="team" else "playerId","direction":"ASC"}],separators=(",",":"))}
                    url=BASE+role+"/summary?"+urllib.parse.urlencode(params)
                    if not robot.can_fetch(UA,url):status="robots_disallowed";halt=True;break
                    requests+=1
                    try:b,obj=get(url)
                    except urllib.error.HTTPError as e:
                        status=f"http_{e.code}";halt=True;break
                    except Exception as e:
                        status="request_failed";issues[type(e).__name__]+=1;halt=True;break
                    page,total=obj.get("data"),obj.get("total")
                    if not isinstance(page,list) or not isinstance(total,int) or len(page)>LIMIT or total<0:
                        status="invalid_response";halt=True;break
                    if expected is None:expected=total
                    if total!=expected or total>=10000:
                        status="unstable_or_capped_total";halt=True;break
                    if len(page)!=min(LIMIT,expected-start):
                        status="pagination_count_mismatch";halt=True;break
                    path=OUT/f"{y}-{typ}-{role}-{start}.json";path.write_bytes(b)
                    assets.append({"season":y,"gameType":typ,"role":role,"start":start,"rows":len(page),"file":path.name,"sha256":hashlib.sha256(b).hexdigest(),"url":url})
                    for r in page:
                        g=r.get("gameId");pid=r.get("teamId" if role=="team" else "playerId")
                        side=r.get("homeRoad")
                        if not g or not pid or side not in ("H","R"):
                            issues["invalid_identity"]+=1;continue
                        k=(y,typ,role,str(g),str(pid))
                        if k in seen:
                            issues["duplicate_report_key"]+=1;continue
                        seen.add(k);rows[k]=r
                    start+=len(page)
                    time.sleep(1.1)
                if expected is not None and len(seen)!=expected and status=="complete_report":status="identity_count_mismatch"
                coverage.append({"season":y,"gameType":typ,"role":role,"reportedRows":expected,"acquiredUniqueRows":len(seen),"status":status})
    teamrows=collections.defaultdict(list)
    for (y,typ,role,g,p),r in rows.items():
        if role=="team":teamrows[(y,typ,g)].append(r)
    complete=set();gameaudit=[]
    for k,rs in sorted(teamrows.items()):
        sides={r["homeRoad"] for r in rs}
        valid=len(rs)==2 and sides=={"H","R"} and all(isinstance(r.get("goalsFor"),int) and isinstance(r.get("goalsAgainst"),int) for r in rs)
        if valid:valid=rs[0]["goalsFor"]==rs[1]["goalsAgainst"] and rs[1]["goalsFor"]==rs[0]["goalsAgainst"]
        if valid:complete.add(k)
        gameaudit.append((*k,len(rs),"paired_reciprocal_scores" if valid else "unresolved_team_score_pair"))
    with gzip.open(OUT/"game-coverage.csv.gz","wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(["seasonStart","gameType","gameId","teamRows","status"]);w.writerows(gameaudit)
    fields={"skater":["gamesPlayed","goals","assists","points","penaltyMinutes","plusMinus","shots","ppGoals","shGoals","gameWinningGoals"],"goalie":["gamesPlayed","gamesStarted","wins","losses","ties","goalsAgainst","shotsAgainst","saves","shutouts","timeOnIce"],"team":["gamesPlayed","goalsFor","goalsAgainst","wins","losses","ties","points"]}
    numeric=collections.Counter();nulls=collections.Counter();source_counts=collections.Counter()
    with gzip.open(OUT/"observed-game-facts.csv.gz","wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(["seasonStart","gameType","gameId","role","sourceEntityId","teamAbbrev","homeRoad","metric","sourceValue","coverageStatus"])
        for (y,typ,role,g,p),r in sorted(rows.items()):
            source_counts[role]+=1
            for metric in fields[role]:
                v=r.get(metric)
                if not isinstance(v,(int,float)) or isinstance(v,bool):
                    nulls[(role,metric)]+=1;continue
                numeric[(role,metric)]+=1
                # Source numeric zero retained as reported, not certified historical availability.
                w.writerow([y,typ,g,role,p,r.get("teamAbbrev",""),r["homeRoad"],metric,v,"source-reported-not-era-certified"])
    report={"sourcePilotRun":48931937927,"requestedSeasons":[2000,2004],"excludedCancelledSeasons":[2004],"requests":requests,"halted":halt,"reportCoverage":coverage,"sourceRows":len(rows),"roleRows":dict(source_counts),"teamSourceGames":len(teamrows),"reciprocalScoreGames":len(complete),"sourceNumericFields":sum(numeric.values()),"numericCounts":{"|".join(k):v for k,v in sorted(numeric.items())},"nullCounts":{"|".join(k):v for k,v in sorted(nulls.items())},"issues":dict(issues),"assets":assets,"productionPromotionAllowed":False,"policy":"Bounded sequential official source reports; no request after access restriction or budget cap. Source numeric fields including zeros are not era-certified. Team reciprocal scores are an internal check only. No full historic coverage or source rights claim; no production integration. Reported cap is not complete coverage."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NHL_2000_2004_INDEX_GOALIE_PLAYOFFS",json.dumps({k:v for k,v in report.items() if k!="assets"}),flush=True)
if __name__=="__main__":main()
