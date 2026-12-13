#!/usr/bin/env python3
"""Reconcile expansion-era boxscore roster listings with separately reported goalie participation."""
import argparse,os,collections,csv,gzip,hashlib,json,pathlib
BOX=GO=TEAM=OUT=None
YEAR=GAMES=GOALIES=SOURCE_ROWS=SOURCE_RUN=None
def read(folder,a):
    b=(folder/a["file"]).read_bytes()
    assert hashlib.sha256(b).hexdigest()==a["sha256"]
    return json.loads(b)
def manifest(folder):return json.loads((folder/"manifest.json").read_text())
def valid(v):return isinstance(v,int) and not isinstance(v,bool) and v>=0
def write(name,head,rows):
    with gzip.open(OUT/name,"wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(head);w.writerows(rows)
def main():
    global BOX,GO,TEAM,OUT,YEAR,GAMES,GOALIES,SOURCE_ROWS,SOURCE_RUN
    configs=range(1985,1990)
    p=argparse.ArgumentParser();p.add_argument("season",type=int,choices=sorted(configs));p.add_argument("--box-run",type=int,default=None);args=p.parse_args()
    YEAR=args.season;GAMES=840
    first,last,SOURCE_RUN=1985,1989,49035903706
    GO=TEAM=pathlib.Path(f"nhl-{first}-{last}-index-goalie-playoffs-game-staging")
    BOX=pathlib.Path(f"nhl-{YEAR}-regular-boxscore-staging")
    OUT=pathlib.Path(f"nhl-{YEAR}-regular-normalization-staging")
    box_run=args.box_run or int(os.environ["GITHUB_RUN_ID"])
    OUT.mkdir(exist_ok=True)
    bm,gm,tm=map(manifest,(BOX,GO,TEAM))
    assert bm["acquiredGames"]==GAMES and bm["counts"]["score_reconciled_boxscore_candidate"]==GAMES and not bm["halted"]
    assert gm["requestedSeasons"]==[1985,1989] and not gm["halted"]
    regular=[a for a in gm["reportCoverage"] if a["gameType"]==2]
    assert len(gm["reportCoverage"])==25 and len(regular)==10
    assert all(a["status"]=="complete_report" and a["reportedRows"]==a["acquiredUniqueRows"] for a in regular)
    assert {(a["season"],a["role"]) for a in regular}=={(y,role) for y in range(1985,1990) for role in ("team","goalie")}
    bad=[a for a in gm["reportCoverage"] if a["status"]!="complete_report" or a["reportedRows"]!=a["acquiredUniqueRows"]]
    assert gm["issues"]=={"invalid_identity":36} and len(bad)==1
    assert (bad[0]["season"],bad[0]["gameType"],bad[0]["role"],bad[0]["reportedRows"]-bad[0]["acquiredUniqueRows"])==(1987,3,"skater",36)
    assert gm["teamSourceGames"]==gm["reciprocalScoreGames"]
    goalie_reports=[a for a in gm["reportCoverage"] if a["season"]==YEAR and a["gameType"]==2 and a["role"]=="goalie"]
    assert len(goalie_reports)==1
    GOALIES=goalie_reports[0]["reportedRows"]
    assert GOALIES>=GAMES*2
    assert bm["sourceTeamRun"]==SOURCE_RUN
    teams={};goalies={}
    for a in tm["assets"]:
        if a["role"]!="team" or a["gameType"]!=2 or a["season"]!=YEAR:continue
        for r in read(TEAM,a)["data"]:
            key=(str(r["gameId"]),r["homeRoad"]);assert key not in teams;teams[key]=r
    for a in gm["assets"]:
        if a["role"]!="goalie" or a["gameType"]!=2 or a["season"]!=YEAR:continue
        for r in read(GO,a)["data"]:
            key=(str(r["gameId"]),r["homeRoad"],str(r["playerId"]));assert key not in goalies;goalies[key]=r
    assert len(teams)==GAMES*2 and len(goalies)==GOALIES
    matched=set();coverage=collections.Counter();facts=[];audit=[];skater_ids=set();goalie_ids=set();totals=collections.defaultdict(lambda:[0,0]);game_checks=collections.Counter()
    def fact(g,t,role,p,metric,v,origin):
        assert valid(v)
        facts.append((YEAR,2,g,role,t,p,metric,v,origin))
        for scope,team in (("season",""),("team-season",t)):
            q=totals[(role,scope,team,p,metric)];q[0]+=v;q[1]+=1
    for a in bm["assets"]:
        d=read(BOX,a);g=a["gameId"];assert str(d["id"])==g
        for k,side in (("homeTeam","H"),("awayTeam","R")):
            t=teams[(g,side)];tid=str(t["teamId"]);assert str(d[k]["id"])==tid and d[k]["score"]==t["goalsFor"]
            p=d["playerByGameStats"][k]
            sk=(p.get("forwards") or [])+(p.get("defense") or [])
            go=p.get("goalies") or [];assert sum(r["goals"] for r in sk)==t["goalsFor"]
            game_checks["team_skater_goals_agree"]+=1
            for r in sk:
                pid=str(r["playerId"]);skater_ids.add(pid)
                assert all(valid(r.get(m)) for m in ("goals","assists","points")) and r["goals"]+r["assists"]==r["points"]
                for src,dst in (("goals","goals"),("assists","assists"),("points","points"),("pim","penaltyMinutes")):
                    v=r.get(src)
                    if valid(v):fact(g,tid,"skater",pid,dst,v,"boxscore_scoring_reconciled_roster_observation")
                    else:coverage["skater_field_unavailable"]+=1
                coverage["skater_roster_rows"]+=1
            for r in go:
                pid=str(r["playerId"]);key=(g,side,pid);src=goalies.get(key)
                if src is None:
                    status="listed_without_goalie_report"
                    if any(valid(r.get(m)) and r[m]>0 for m in ("saves","shotsAgainst","goalsAgainst")) or r.get("decision") or r.get("starter") is True:status="unmatched_active_signal_review"
                    coverage[status]+=1;audit.append((g,tid,pid,status,"",""));continue
                matched.add(key);goalie_ids.add(pid)
                status="report_confirmed_appearance" if src.get("gamesPlayed")==1 else "report_participation_uncertain"
                coverage[status]+=1
                for metric in ("goalsAgainst","saves","shotsAgainst"):
                    x,y=src.get(metric),r.get(metric)
                    relation="missing_or_invalid" if not(valid(x) and valid(y)) else "agrees" if x==y else "conflicts"
                    coverage[metric+"|"+relation]+=1
                    audit.append((g,tid,pid,status,metric,relation))
                if status!="report_confirmed_appearance":continue
                for metric in ("gamesPlayed","gamesStarted","wins","losses","ties","goalsAgainst","shutouts"):
                    v=src.get(metric)
                    if valid(v) and (metric!="goalsAgainst" or v==r.get(metric)):fact(g,tid,"goalie",pid,metric,v,"goalie_report_participation_confirmed")
                    else:coverage["goalie_core_field_unavailable_or_conflicting"]+=1
                sv,sa,ga=(src.get(m) for m in ("saves","shotsAgainst","goalsAgainst"))
                if all(valid(v) for v in (sv,sa,ga)) and sv+ga==sa and all(src.get(m)==r.get(m) for m in ("saves","shotsAgainst","goalsAgainst")):
                    coverage["goalie_shot_pairs_agree"]+=1
                    for metric in ("saves","shotsAgainst"):fact(g,tid,"goalie",pid,metric,src[metric],"goalie_report_boxscore_pair_agrees_era_review_pending")
                else:coverage["goalie_shot_pairs_excluded"]+=1
    for g,side,pid in sorted(set(goalies)-matched):
        coverage["goalie_report_without_boxscore_listing"]+=1
        audit.append((g,str(teams[(g,side)]["teamId"]),pid,"goalie_report_without_boxscore_listing","",""))
    assert game_checks["team_skater_goals_agree"]==GAMES*2
    assert coverage["skater_roster_rows"]==bm["counts"]["skater_roster_rows"]
    assert len(matched)+coverage["goalie_report_without_boxscore_listing"]==GOALIES
    assert len(matched)+coverage["listed_without_goalie_report"]+coverage["unmatched_active_signal_review"]==bm["counts"]["goalie_roster_rows"]
    assert len({r[:7] for r in facts})==len(facts)
    write("game-facts.csv.gz",["seasonStart","gameType","gameId","role","sourceTeamId","sourceEntityId","metric","value","coverageStatus"],facts)
    write("observed-totals.csv.gz",["role","scope","sourceTeamId","sourceEntityId","metric","observedTotal","sourceGamesWithMetric"],((*k,*v) for k,v in sorted(totals.items())))
    write("goalie-participation-audit.csv.gz",["gameId","teamId","playerId","participationStatus","metric","sourceComparison"],audit)
    report={"sourceRuns":[box_run,SOURCE_RUN],"games":GAMES,"teamScoringChecks":GAMES*2,"goalieReportRows":GOALIES,"matchedGoalieListings":len(matched),"skaterIds":len(skater_ids),"matchedGoalieIds":len(goalie_ids),"stagedFacts":len(facts),"aggregateRows":len(totals),"coverage":dict(coverage),"productionPromotionAllowed":False,"policy":"Skater scoring facts from reconciled boxscore roster observations, no inferred skater appearances or unavailable metrics. Goalie appearances require separate report GP=1; unmatched listings excluded. Shot pairs require both source reports and saves+GA=SA, pending era review. Totals are observed candidates, separate from prior archive, no production deployment."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print(f"NHL_{YEAR}_NORMALIZATION",json.dumps(report),flush=True)
if __name__=="__main__":main()
