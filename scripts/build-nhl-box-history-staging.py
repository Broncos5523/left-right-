#!/usr/bin/env python3
"""Stage NHL player/team boxes and schedule, report observed numeric coverage."""
import collections,hashlib,importlib.util,json,pathlib,re,urllib.request,urllib.robotparser
import pyarrow.parquet as pq
spec=importlib.util.spec_from_file_location("fetcher",pathlib.Path(__file__).with_name("build-ncaaf-ncaa-game-data-staging.py"))
n=importlib.util.module_from_spec(spec);spec.loader.exec_module(n)
OUT=pathlib.Path("nhl-box-history-staging")
CONFIG={"player_box":("nhl_player_boxscores",{"game_id","team_id","player_id","position"},{"goals","assists","points","plus_minus","pim","hits","power_play_goals","shots_on_goal","blocked_shots","shifts","giveaways","takeaways","goals_against","shots_against","saves"}),"team_box":("nhl_team_boxscores",{"game_id","team_id"},{"goals","shots_on_goal","pim","hits","blocked_shots","giveaways","takeaways","power_play_goals","saves","goals_against"}),"nhl_schedule":("nhl_schedules",{"game_id","game_type","game_state"},{"home_score","away_score"})}
def integer(v):
    if v is None or isinstance(v,bool):return None
    s=str(v).strip()
    if not re.fullmatch(r"[+-]?\d+(?:\.0+)?",s):return None
    return int(s.split(".")[0])
def main():
    OUT.mkdir(exist_ok=True)
    robot=urllib.robotparser.RobotFileParser()
    with urllib.request.urlopen(urllib.request.Request("https://github.com/robots.txt",headers={"User-Agent":n.UA}),timeout=30) as r:robot.parse(r.read().decode().splitlines())
    assets=[];gaps=[];players=set();teams=set();coverage=[];issues=collections.Counter()
    for y in range(2010,2027):
        game_sets={};finals=set();schedule_types=collections.Counter()
        for dataset in ("nhl_schedule","player_box","team_box"):
            tag,core,metrics=CONFIG[dataset];url=f"{n.BASE}/{tag}/{dataset}_{y}.parquet";path=OUT/f"{dataset}_{y}.parquet"
            try:
                assert robot.can_fetch(n.UA,url)
                digest,size=n.fetch(url,path,limit=150_000_000)
                pf=pq.ParquetFile(path);cols=set(pf.schema_arrow.names)
                assert core<=cols,(sorted(core-cols),sorted(cols))
                observed=metrics&cols
                assert len(observed)>=(2 if dataset=="nhl_schedule" else 5)
                keys=collections.Counter();games=set();counts=collections.Counter();valid=0;ids=set();teamids=set();roles=collections.Counter();types=collections.Counter()
                for batch in pf.iter_batches(columns=sorted(core|observed)):
                    for r in batch.to_pylist():
                        gid=integer(r["game_id"]);g=str(gid or "")
                        if not re.fullmatch(r"\d{10}",g) or int(g[:4])!=y-1:
                            issues[dataset+":unexpected_game_id"]+=1;continue
                        game_type=g[4:6];types[game_type]+=1
                        if game_type not in ("02","03"):continue
                        if dataset=="nhl_schedule":
                            schedule_types[str(r["game_type"])]+=1
                            if str(r["game_state"]).upper() not in ("FINAL","OFF"):continue
                            if any(integer(r[k]) is None for k in observed):continue
                            finals.add(g);games.add(g);valid+=1;keys[(g,)]+=1;continue
                        t=integer(r["team_id"]);p=integer(r.get("player_id")) if dataset=="player_box" else None
                        if not t or (dataset=="player_box" and not p):
                            issues[dataset+":unresolved_identity"]+=1;continue
                        # Participation not inferred merely from presence in roster/box.
                        fields=[k for k in observed if integer(r[k]) is not None and (integer(r[k])>=0 or k=="plus_minus")]
                        if not fields:continue
                        games.add(g);valid+=1;counts.update(fields);keys[(g,t,p)]+=1;teamids.add(t)
                        if p:ids.add(p);roles[str(r["position"])]+=1
                assert valid and games
                players.update(ids);teams.update(teamids);game_sets[dataset]=games
                assets.append({"dataset":dataset,"season":y,"source":url,"sha256":digest,"bytes":size,"rawRows":pf.metadata.num_rows,"identifiedNumericRows":valid,"games":len(games),"playerIds":len(ids),"teamIds":len(teamids),"duplicateCandidateRows":sum(v-1 for v in keys.values() if v>1),"numericMetricRows":dict(counts),"sourceGameTypeRows":dict(types),"positions":dict(roles),"columns":sorted(cols)})
            except Exception as e:
                path.unlink(missing_ok=True);gaps.append({"season":y,"dataset":dataset,"error":repr(e)})
        p=game_sets.get("player_box",set());t=game_sets.get("team_box",set())
        coverage.append({"season":y,"scheduleFinals":len(finals),"playerGames":len(p),"teamGames":len(t),"both":len(p&t),"bothMatchingFinals":len(p&t&finals),"finalsMissingEither":len(finals-(p&t)),"scheduleGameTypes":dict(schedule_types)})
    report={"league":"NHL","source":"https://github.com/sportsdataverse/fastRhockey-nhl-data","seasonConvention":"ending year","assets":assets,"coverage":coverage,"externalPlayerIds":len(players),"externalTeamIds":len(teams),"issues":dict(issues),"gaps":gaps,"productionPromotionAllowed":False,"policy":"Research staging. Raw releases preserved; source game ID type 02/03 separated. Numeric rows are not proof of appearances or complete box scores; no aggregation of percentages, no backup-goalie participation inference. Underlying NHL data rights review pending."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NHL_BOX_HISTORY",json.dumps({"assets":len(assets),"rawRows":{d:sum(a["rawRows"] for a in assets if a["dataset"]==d) for d in CONFIG},"numericRows":{d:sum(a["identifiedNumericRows"] for a in assets if a["dataset"]==d) for d in CONFIG},"coverage":coverage,"externalPlayerIds":len(players),"externalTeamIds":len(teams),"issues":dict(issues),"gaps":gaps}),flush=True)
    assert not gaps,gaps
if __name__=="__main__":main()
