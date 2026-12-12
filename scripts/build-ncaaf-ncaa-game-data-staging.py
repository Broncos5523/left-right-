#!/usr/bin/env python3
"""Acquire published NCAA football parquet releases and audit game coverage."""
import collections,hashlib,json,pathlib,urllib.request,urllib.error,urllib.robotparser
import pyarrow.parquet as pq
BASE="https://github.com/sportsdataverse/sportsdataverse-data/releases/download"
UA="ManCaveSportsBookHistoryAudit/1.0"
OUT=pathlib.Path("ncaaf-ncaa-game-data-staging")
DATASETS=("player_stats","team_stats","schedule","rosters")
YEARS=range(2013,2026)
def fetch(url,dest,limit=100_000_000):
    digest=hashlib.sha256();size=0
    with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":UA}),timeout=60) as r,dest.open("wb") as f:
        while True:
            chunk=r.read(1024*1024)
            if not chunk:break
            size+=len(chunk)
            if size>limit:raise ValueError("asset exceeds limit")
            digest.update(chunk);f.write(chunk)
    return digest.hexdigest(),size
def main():
    OUT.mkdir(exist_ok=True)
    robot=urllib.robotparser.RobotFileParser()
    with urllib.request.urlopen(urllib.request.Request("https://github.com/robots.txt",headers={"User-Agent":UA}),timeout=30) as r:robot.parse(r.read().decode().splitlines())
    results=[];gaps=[];ids={}
    for y in YEARS:
        for dataset in DATASETS:
            tag="ncaa_mfb_"+dataset
            url=f"{BASE}/{tag}/{tag}_{y}.parquet"
            path=OUT/f"{tag}_{y}.parquet"
            try:
                if not robot.can_fetch(UA,url):raise RuntimeError("robots disallows published asset")
                digest,size=fetch(url,path)
                pf=pq.ParquetFile(path)
                columns=pf.schema_arrow.names
                assert pf.metadata.num_rows>0 and "season" in columns
                required={"player_stats":{"contest_id","player_id","team_id","category"},"team_stats":{"contest_id","team_id"},"schedule":{"contest_id","team_id"},"rosters":{"player_id","team_id"}}[dataset]
                assert required<=set(columns),(dataset,sorted(required-set(columns)),columns)
                keys=sorted(required|{"season"})
                t=pf.read(columns=keys)
                assert set(t["season"].to_pylist())=={y},("season mismatch",y)
                sets={k:{str(v) for v in t[k].to_pylist() if v is not None and str(v).strip()} for k in required if k.endswith("_id")}
                nulls={k:t[k].null_count for k in keys}
                if "contest_id" in sets:
                    ids[(y,dataset)]=sets["contest_id"]
                results.append({"dataset":dataset,"season":y,"source":url,"sha256":digest,"bytes":size,"rows":pf.metadata.num_rows,"distinctIds":{k:len(v) for k,v in sets.items()},"nulls":nulls,"schema":str(pf.schema_arrow),"productionPromotionAllowed":False})
            except Exception as e:
                path.unlink(missing_ok=True);gaps.append({"dataset":dataset,"season":y,"error":repr(e)})
    coverage=[]
    for y in YEARS:
        sched=ids.get((y,"schedule"),set());p=ids.get((y,"player_stats"),set());t=ids.get((y,"team_stats"),set())
        coverage.append({"season":y,"scheduleContestIds":len(sched),"playerBoxContestIds":len(p),"teamBoxContestIds":len(t),"bothBoxContestIds":len(p&t),"scheduledIdsWithBoth":len(sched&p&t),"scheduleIdsWithoutPlayerStats":len(sched-p),"scheduleIdsWithoutTeamStats":len(sched-t),"playerIdsOutsideSchedule":len(p-sched),"teamIdsOutsideSchedule":len(t-sched)})
    report={"league":"NCAAF","source":"https://github.com/sportsdataverse/ncaa-mfb-football-data","attribution":"Data: SportsDataverse (sportsdataverse.org), CC BY 4.0.","license":"https://creativecommons.org/licenses/by/4.0/","policy":"Unmodified published assets for staging and research. Upstream rights review required. Coverage counts are source contest IDs, not independently verified completed games. No cross-provider identity merge or aggregation.","seasonConvention":"starting year","productionPromotionAllowed":False,"assets":results,"coverage":coverage,"gaps":gaps}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NCAAF_NCAA_GAME_DATA",json.dumps({"assets":len(results),"rowsByDataset":{d:sum(r["rows"] for r in results if r["dataset"]==d) for d in DATASETS},"coverage":coverage,"gaps":gaps}),flush=True)
    assert not gaps,gaps
if __name__=="__main__":main()
