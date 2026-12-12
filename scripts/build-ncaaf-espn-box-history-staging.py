#!/usr/bin/env python3
"""Stage complementary ESPN-derived football box scores with season coverage and identity audit."""
import collections,importlib.util,json,pathlib,math,re,urllib.request,urllib.robotparser
import pyarrow.parquet as pq
spec=importlib.util.spec_from_file_location("ncaa",pathlib.Path(__file__).with_name("build-ncaaf-ncaa-game-data-staging.py"))
n=importlib.util.module_from_spec(spec);spec.loader.exec_module(n)
OUT=pathlib.Path("ncaaf-espn-box-history-staging")
YEARS=range(2004,2026)
CONFIG={"player_box":({"game_id","team_id","athlete_id","athlete_name","category"},["passing_yards","passingYards","rushing_yards","rushingYards","receiving_yards","receivingYards","total_tackles","totalTackles","receptions","sacks","rushing_attempts","rushingAttempts","passing_touchdowns","passingTouchdowns","interceptions"]),
"team_box":({"game_id","team_id"},["total_yards","totalYards","first_downs","firstDowns","rushing_yards","rushingYards","net_passing_yards","netPassingYards","turnovers"])}
def numeric(v):
    if v is None or isinstance(v,bool):return False
    try:return math.isfinite(float(str(v).strip().replace(",","")))
    except (ValueError,TypeError):return False
def ident(v):return str(v).strip() if v is not None else ""
def main():
    OUT.mkdir(exist_ok=True)
    robot=urllib.robotparser.RobotFileParser()
    with urllib.request.urlopen(urllib.request.Request("https://github.com/robots.txt",headers={"User-Agent":n.UA}),timeout=30) as r:robot.parse(r.read().decode().splitlines())
    assets=[];gaps=[];game_sets={};athletes=set()
    for y in YEARS:
        for dataset,(required,metrics) in CONFIG.items():
            url=f"{n.BASE}/espn_cfb_{dataset}/{dataset}_{y}.parquet"
            path=OUT/f"{dataset}_{y}.parquet"
            try:
                if not robot.can_fetch(n.UA,url):raise RuntimeError("robots disallows published asset")
                digest,size=n.fetch(url,path)
                pf=pq.ParquetFile(path);cols=set(pf.schema_arrow.names)
                assert required|{"season"}<=cols,(dataset,sorted(cols))
                stat_cols=sorted(cols&set(metrics))
                assert stat_cols,("no recognized numeric columns",dataset)
                assert pf.metadata.num_rows>0
                t=pf.read(columns=sorted(required|{"season"}|set(stat_cols)))
                assert {int(v) for v in t["season"].to_pylist() if v is not None}=={y} and t["season"].null_count==0
                games=set();row_keys=collections.Counter();stat_rows=0;unresolved=0;raw_only=0;players=set();team_games=collections.defaultdict(set)
                for r in t.to_pylist():
                    game,team=ident(r["game_id"]),ident(r["team_id"])
                    if not any(numeric(r[k]) for k in stat_cols):
                        raw_only+=1;continue
                    stat_rows+=1
                    if not game or not team:unresolved+=1;continue
                    if dataset=="player_box":
                        player,cat=ident(r["athlete_id"]),ident(r["category"])
                        if not player or not cat:unresolved+=1;continue
                        players.add(player);row_keys[(game,team,player,cat)]+=1
                    else:row_keys[(game,team)]+=1
                    games.add(game);team_games[game].add(team)
                assert games,("no games with identified numeric stats",dataset,y)
                game_sets[(y,dataset)]=games;athletes.update(players)
                assets.append({"dataset":dataset,"season":y,"source":url,"sha256":digest,"bytes":size,"rows":pf.metadata.num_rows,"numericRows":stat_rows,"rowsWithoutRecognizedNumericStats":raw_only,"unresolvedNumericRows":unresolved,"duplicateCandidateKeys":sum(v-1 for v in row_keys.values() if v>1),"gamesWithIdentifiedStats":len(games),"gamesWithTwoTeams":sum(len(v)==2 for v in team_games.values()),"externalAthleteIds":len(players),"recognizedNumericColumns":stat_cols,"schema":str(pf.schema_arrow)})
            except Exception as e:
                path.unlink(missing_ok=True);gaps.append({"season":y,"dataset":dataset,"error":repr(e)})
    coverage=[]
    for y in YEARS:
        p=game_sets.get((y,"player_box"),set());t=game_sets.get((y,"team_box"),set())
        coverage.append({"season":y,"playerGames":len(p),"teamGames":len(t),"both":len(p&t),"playerOnly":len(p-t),"teamOnly":len(t-p)})
    report={"league":"NCAAF","source":"https://github.com/sportsdataverse/cfbfastR-cfb-data","documentation":"https://js.sportsdataverse.org/docs/cfb/reference/loaders","attribution":"SportsDataverse / ESPN-derived published releases","rightsPolicy":"Research staging only; upstream data and publication rights require review. No assumed license beyond documented source rights.","policy":"Keep NCAA and ESPN providers separate; external IDs are not canonical identities. Recognized numeric metrics are a conservative subset. Counts are source rows and game IDs, not proof of complete games. No inferred stats; no sums across categories or duplicate keys. Reconcile FCS postseason classification against schedule.","productionPromotionAllowed":False,"assets":assets,"coverage":coverage,"gaps":gaps}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NCAAF_ESPN_BOX_HISTORY",json.dumps({"assets":len(assets),"rowsByDataset":{d:sum(a["rows"] for a in assets if a["dataset"]==d) for d in CONFIG},"numericRowsByDataset":{d:sum(a["numericRows"] for a in assets if a["dataset"]==d) for d in CONFIG},"uniqueExternalAthletes":len(athletes),"coverage":coverage,"gaps":gaps}),flush=True)
    assert not gaps,gaps
if __name__=="__main__":main()
