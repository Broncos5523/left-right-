#!/usr/bin/env python3
"""Stage published professional basketball box scores; keep league and season types separate."""
import argparse,collections,importlib.util,json,pathlib,math,urllib.request,urllib.robotparser
import pyarrow.parquet as pq
spec=importlib.util.spec_from_file_location("football",pathlib.Path(__file__).with_name("build-ncaaf-ncaa-game-data-staging.py"))
n=importlib.util.module_from_spec(spec);spec.loader.exec_module(n)
LEAGUES={"nba":(1994,1994),"wnba":(2002,2003)}
COMMON={"field_goals_made","field_goals_attempted","three_point_field_goals_made","three_point_field_goals_attempted","free_throws_made","free_throws_attempted","offensive_rebounds","defensive_rebounds","assists","steals","blocks","turnovers","fouls"}
CONFIG={"player_box":("player_boxscores",COMMON|{"points","rebounds"}),"team_box":("team_boxscores",COMMON|{"team_score","total_rebounds","total_turnovers"})}
def ident(v):
    if v is None:return ""
    s=str(v).strip()
    if s.endswith(".0") and s[:-2].isdigit():s=s[:-2]
    return s if s.isdigit() and int(s)>0 else ""
def number(v):
    if v is None or isinstance(v,bool):return False
    try:
        x=float(v)
        return math.isfinite(x) and x>=0 and x.is_integer()
    except (ValueError,TypeError):return False
def main():
    parser=argparse.ArgumentParser();parser.add_argument("league",choices=sorted(LEAGUES));args=parser.parse_args()
    league=args.league;floors=LEAGUES[league];YEARS=range(floors[0],2027)
    OUT=pathlib.Path(f"{league}-espn-box-history-staging");OUT.mkdir(exist_ok=True)
    robot=urllib.robotparser.RobotFileParser()
    with urllib.request.urlopen(urllib.request.Request("https://github.com/robots.txt",headers={"User-Agent":n.UA}),timeout=30) as r:robot.parse(r.read().decode().splitlines())
    assets=[];gaps=[];games={};players=set();teams=set();types=collections.Counter()
    for y in YEARS:
        for dataset,(tag,metrics) in CONFIG.items():
            if dataset=="team_box" and y<floors[1]:continue
            url=f"{n.BASE}/espn_{league}_{tag}/{dataset}_{y}.parquet"
            path=OUT/f"{dataset}_{y}.parquet"
            try:
                if not robot.can_fetch(n.UA,url):raise RuntimeError("robots disallows asset")
                digest,size=n.fetch(url,path,limit=150_000_000)
                pf=pq.ParquetFile(path);cols=set(pf.schema_arrow.names)
                core={"game_id","team_id","season","season_type"}|({"athlete_id","did_not_play"} if dataset=="player_box" else set())
                assert core<=cols,(dataset,sorted(core-cols),sorted(cols))
                observed=metrics&cols
                assert len(observed)>=5 and pf.metadata.num_rows>0
                stats=collections.Counter();keys=collections.Counter();validgames=set();ids=set();teamids=set();validrows=0;dnp=0;unknownplay=0;unresolved=0;typecounts=collections.Counter();gametypes=collections.defaultdict(set)
                for batch in pf.iter_batches(columns=sorted(core|observed)):
                    for r in batch.to_pylist():
                        assert int(r["season"])==y
                        st=str(r["season_type"]) if r["season_type"] is not None else "unknown"
                        if dataset=="player_box":
                            if r["did_not_play"] is True:dnp+=1;continue
                            if r["did_not_play"] is not False:unknownplay+=1;continue
                        g,t=ident(r["game_id"]),ident(r["team_id"])
                        p=ident(r.get("athlete_id")) if dataset=="player_box" else ""
                        if not g or not t or (dataset=="player_box" and not p):unresolved+=1;continue
                        vals=[k for k in observed if number(r[k])]
                        if not vals:continue
                        validrows+=1;stats.update(vals);keys[(g,t,p)]+=1;validgames.add(g);teamids.add(t);typecounts[st]+=1;gametypes[g].add(st)
                        if p:ids.add(p)
                assert validgames,("no identifiable numeric games",y,dataset)
                games[(y,dataset)]=validgames;players.update(ids);teams.update(teamids)
                for st,c in typecounts.items():types[(dataset,st)]+=c
                assets.append({"seasonTypeRows":dict(typecounts),"conflictingGameTypes":sum(len(v)>1 for v in gametypes.values()),"dataset":dataset,"season":y,"source":url,"sha256":digest,"bytes":size,"rows":pf.metadata.num_rows,"numericIdentifiedRows":validrows,"didNotPlayRowsExcluded":dnp,"unknownParticipationRowsExcluded":unknownplay,"unresolvedRows":unresolved,"duplicateCandidateRows":sum(v-1 for v in keys.values() if v>1),"gameIds":len(validgames),"playerIds":len(ids),"teamIds":len(teamids),"numericMetricRows":dict(stats),"schema":str(pf.schema_arrow)})
            except Exception as e:
                path.unlink(missing_ok=True);gaps.append({"season":y,"dataset":dataset,"error":repr(e)})
    coverage=[]
    for y in YEARS:
        p=games.get((y,"player_box"),set());t=games.get((y,"team_box"),set())
        coverage.append({"season":y,"playerGames":len(p),"teamGames":len(t),"both":len(p&t),"playerOnly":len(p-t),"teamOnly":len(t-p)})
    report={"league":league.upper(),"seasonConvention":"NBA ending year, WNBA calendar year; excludes NBA 2026-27","source":"https://github.com/sportsdataverse/"+("hoopR-nba-data" if league=="nba" else "wehoop-wnba-data"),"documentedMissingTeamSeasons":[y for y in YEARS if y<floors[1]],"seasonTypePolicy":"Retain source season type; regular season and playoffs must be calculated separately; unknowns quarantined before aggregation.","productionPromotionAllowed":False,"policy":"Research staging only; publication rights review pending. Identifiable numeric source rows do not prove complete box scores. DNP and unknown participation excluded from numeric coverage. Duplicate keys reported, not summed. No cross-source identity merge.","assets":assets,"coverage":coverage,"gaps":gaps}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("PRO_BASKETBALL_BOX_HISTORY",json.dumps({"league":league.upper(),"seasonTypeRows":{d:{st:c for (ds,st),c in types.items() if ds==d} for d in CONFIG},"assets":len(assets),"rowsByDataset":{d:sum(a["rows"] for a in assets if a["dataset"]==d) for d in CONFIG},"numericRowsByDataset":{d:sum(a["numericIdentifiedRows"] for a in assets if a["dataset"]==d) for d in CONFIG},"externalPlayerIds":len(players),"externalTeamIds":len(teams),"coverage":coverage,"gaps":gaps}),flush=True)
    assert not gaps,gaps
if __name__=="__main__":main()
