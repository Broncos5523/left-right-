#!/usr/bin/env python3
"""Audit historical NBA coverage against the staged ESPN archive, without merging IDs."""
import collections,csv,gzip,hashlib,json,pathlib,unicodedata
import pyarrow.parquet as pq
OLD=pathlib.Path("historical-data/nba-all")
RAW=pathlib.Path("nba-espn-box-history-staging")
STATS=pathlib.Path("nba-season-stats-staging")
OUT=pathlib.Path("nba-cross-source-coverage-audit")
NAMES=("athlete_display_name","athlete_full_name","athlete_name")
METRICS={"points":"pts","assists":"ast","rebounds":"reb","offRebounds":"oreb","defRebounds":"dreb","steals":"stl","blocks":"blk","turnovers":"tov","fouls":"pf","fgMade":"fgm","fgAttempts":"fga","threeMade":"fg3m","threeAttempts":"fg3a","ftMade":"ftm","ftAttempts":"fta"}
def norm(x):return " ".join(unicodedata.normalize("NFC",str(x)).casefold().split())
def ident(x):
    s=str(x or "").strip()
    if s.endswith(".0"):s=s[:-2]
    return s if s.isdigit() and int(s)>0 else ""
def read(p):
    with gzip.open(p,"rt",encoding="utf-8",newline="") as f:yield from csv.DictReader(f)
def write(name,header,rows):
    with gzip.open(OUT/name,"wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(header);w.writerows(rows)
def main():
    OUT.mkdir(exist_ok=True)
    om=json.loads((OLD/"manifest.json").read_text());rm=json.loads((RAW/"manifest.json").read_text());sm=json.loads((STATS/"manifest.json").read_text())
    assert om["league"]=="NBA-ALL" and rm["league"]==sm["league"]=="NBA" and not rm["gaps"]
    assert sm["sourceRun"]==48923059872
    oldcov={a["endingYear"]:a for a in om["seasonGameCoverage"]}
    newcov={a["season"]:a for a in rm["coverage"]}
    coverage=[]
    for y in sorted(oldcov.keys()|newcov.keys()):
        a=oldcov.get(y,{});b=newcov.get(y,{})
        coverage.append({"endingYear":y,"oldScheduleGames":a.get("sourceGames"),"oldGamesWithPlayerRows":a.get("gamesWithPlayerRows"),"espnPlayerGames":b.get("playerGames"),"espnTeamGames":b.get("teamGames"),"espnGamesWithBoth":b.get("both"),"oldMissingWithinSourceSchedule":a["sourceGames"]-a["gamesWithPlayerRows"] if a else None,"crossSourceGameMatch":"not established"})
    people={};name_index=collections.defaultdict(set);old_seasons={}
    for path in sorted((OLD/"players").glob("*.json")):
        for pid,p in json.loads(path.read_text()).items():
            assert pid not in people
            people[pid]=p["name"];name_index[norm(p["name"])].add(pid)
            grouped=collections.defaultdict(list)
            for r in p["seasons"]:grouped[(int(r["year"]),r["type"])].append(r["stats"])
            for (y,st),rs in grouped.items():
                old_seasons[(pid,y,st)]={k:sum(s[k] for s in rs) for k in set(METRICS.values())|{"gp"} if all(isinstance(s.get(k),(int,float)) for s in rs)}
    assert len(people)==om["players"],(len(people),om["players"])
    names=collections.defaultdict(set);years=collections.defaultdict(set);issues=collections.Counter();schema=[]
    for a in rm["assets"]:
        if a["dataset"]!="player_box":continue
        y=a["season"];p=RAW/f"player_box_{y}.parquet";assert hashlib.sha256(p.read_bytes()).hexdigest()==a["sha256"]
        pf=pq.ParquetFile(p);cols=set(pf.schema_arrow.names);nc=[k for k in NAMES if k in cols]
        schema.append({"season":y,"nameColumns":nc,"availableAthleteColumns":sorted(k for k in cols if "athlete" in k)})
        if not nc:issues["seasons_missing_name_columns"]+=1;continue
        for b in pf.iter_batches(columns=["athlete_id","did_not_play",*nc]):
            for r in b.to_pylist():
                if r["did_not_play"] is not False:continue
                pid=ident(r["athlete_id"])
                if not pid:continue
                vals={norm(r[k]) for k in nc if r[k] and norm(r[k])}
                names[pid].update(vals);years[pid].add(y)
    candidates={};reverse=collections.defaultdict(set)
    for pid,ns in names.items():
        matches=set().union(*(name_index[n] for n in ns)) if ns else set()
        eligible={p for p in matches if any((p,y,"regularseason") in old_seasons or (p,y,"playoffs") in old_seasons for y in years[pid])}
        if len(eligible)==1:
            op=next(iter(eligible));candidates[pid]=op;reverse[op].add(pid)
        else:issues["ambiguous_or_unmatched_name_candidate"]+=1
    candidates={p:o for p,o in candidates.items() if len(reverse[o])==1}
    totals=collections.defaultdict(lambda:[0,0]);counts=collections.Counter()
    for r in read(STATS/"season-metric-totals.csv.gz"):
        if r["scope"]!="player" or r["sourceSeasonType"] not in ("2","3") or r["metric"] not in METRICS:continue
        p=r["athleteId"];y=int(r["season"]);st="regularseason" if r["sourceSeasonType"]=="2" else "playoffs"
        key=(p,y,st,r["metric"]);v=totals[key];v[0]+=int(r["observedTotal"]);v[1]+=int(r["gamesWithMetric"])
    evidence=collections.defaultdict(collections.Counter);by_year=collections.Counter()
    def comparisons():
        for (p,y,st,k),(v,gp) in sorted(totals.items()):
            o=candidates.get(p,"");old=old_seasons.get((o,y,st),{})
            expected=old.get(METRICS[k]);oldgp=old.get("gp")
            status="unresolved_name_candidate" if not o else "old_metric_unavailable" if expected is None else "different_game_counts" if gp!=oldgp else "equal" if v==expected else "different"
            counts[status]+=1;by_year[(y,status)]+=1
            if o:evidence[p][status]+=1
            yield (p,o,y,st,k,v,gp,expected if expected is not None else "",oldgp if oldgp is not None else "",status)
    write("season-comparisons.csv.gz",["espnAthleteId","nbaPersonIdCandidate","season","seasonType","metric","espnObserved","espnGamesWithMetric","olderSourceObserved","olderSourceGames","comparisonStatus"],comparisons())
    write("identity-candidates.csv.gz",["espnAthleteId","nbaPersonIdCandidate","nbaName","exactNameVariants","equalSameGameCountMetrics","differentSameGameCountMetrics","differentGameCountMetrics","status"],((p,o,people[o],"|".join(sorted(names[p])),evidence[p]["equal"],evidence[p]["different"],evidence[p]["different_game_counts"],"candidate-only-no-merge") for p,o in sorted(candidates.items())))
    assert totals and candidates and counts["equal"]>0,{"counts":dict(counts),"issues":dict(issues),"schema":schema}
    report={"oldManifestSHA256":hashlib.sha256((OLD/"manifest.json").read_bytes()).hexdigest(),"espnCollectionRun":48923059872,"espnCalculationRun":48923217393,"seasonCoverage":coverage,"olderArchivePlayers":len(people),"olderArchiveTeams":om["teams"],"olderArchiveGames":om["games"],"espnAthletesWithNames":len(names),"oneToOneNameSeasonCandidates":len(candidates),"comparisonCounts":dict(counts),"yearComparisons":{str(y):{s:n for (yy,s),n in by_year.items() if yy==y} for y in sorted({y for y,s in by_year})},"issues":dict(issues),"nameSchema":schema,"productionPromotionAllowed":False,"policy":"Candidate only: exact NFC/casefold/space-normalized full names and overlapping observed seasons, one-to-one across sources. Same game counts do not prove same games. Neither games nor athletes are canonically merged. Missing old data not filled by arithmetic differences. Older archive covers only 30 team identities and has explicit source gaps. Regular and postseason comparisons separate; type 5 not merged."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NBA_CROSS_SOURCE_AUDIT",json.dumps({k:v for k,v in report.items() if k not in ("seasonCoverage","nameSchema","yearComparisons")}),flush=True)
    print("NBA_GAP_PRIORITY",json.dumps([r for r in coverage if r["endingYear"] in (1947,1948,1949,2001,2022)]),flush=True)
if __name__=="__main__":main()
