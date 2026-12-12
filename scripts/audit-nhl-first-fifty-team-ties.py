#!/usr/bin/env python3
"""Audit reported team ties and stage deterministic regular-season candidates without overwriting source."""
import collections,csv,gzip,hashlib,json,pathlib,sqlite3
SRC=pathlib.Path("nhl-first-fifty-query-staging")
OUT=pathlib.Path("nhl-first-fifty-team-ties-staging")
def main():
    OUT.mkdir(exist_ok=True)
    m=json.loads((SRC/"manifest.json").read_text())
    db=SRC/"nhl-first-fifty.sqlite3"
    assert m["tables"]["games"]==9307 and m["gameScoringChecks"]==9305
    with db.open("rb") as f:assert hashlib.file_digest(f,"sha256").hexdigest()==m["sha256"]
    c=sqlite3.connect(db.resolve().as_uri()+"?mode=ro&immutable=1",uri=True)
    c.execute("PRAGMA query_only=ON")
    q="""WITH sides AS (
    SELECT game_id,season_start,game_type,home_team_id AS team_id,home_score AS gf,away_score AS ga FROM games WHERE coverage_status='reconciled_scoring'
    UNION ALL
    SELECT game_id,season_start,game_type,away_team_id,away_score,home_score FROM games WHERE coverage_status='reconciled_scoring'
    )
    SELECT s.game_id,s.season_start,s.game_type,s.team_id,s.gf,s.ga,t.value
    FROM sides s LEFT JOIN game_facts t ON t.game_id=s.game_id AND t.role='team' AND t.team_id=s.team_id AND t.entity_id=s.team_id AND t.metric='ties'
    ORDER BY s.season_start,s.game_type,s.game_id,s.team_id"""
    data=list(c.execute(q));assert len(data)==18610
    counts=collections.Counter();era=collections.Counter();candidate=[]
    observed=collections.defaultdict(lambda:[0,0])
    # First establish source convention separately by season and game type.
    for g,y,typ,t,gf,ga,v in data:
        assert isinstance(gf,int) and isinstance(ga,int)
        expected=int(gf==ga)
        if v is not None:
            z=observed[(y,typ)];z[0]+=1;z[1]+=int(v!=expected)
    for g,y,typ,t,gf,ga,v in data:
        expected=int(gf==ga)
        if v is not None:status="source_agrees" if v==expected else "source_conflict"
        elif typ!=2:status="postseason_missing_no_imputation"
        elif observed[(y,typ)][0]==0 or observed[(y,typ)][1]:status="regular_missing_convention_unconfirmed"
        else:
            status="regular_score_derived_candidate"
            candidate.append((g,y,typ,t,gf,ga,expected,status))
        counts[status]+=1;era[(y,typ,status)]+=1
    def write(name,head,rows):
        with gzip.open(OUT/name,"wt",encoding="utf-8",newline="") as f:
            w=csv.writer(f);w.writerow(head);w.writerows(rows)
    write("team-tie-candidates.csv.gz",["gameId","seasonStart","gameType","teamId","goalsFor","goalsAgainst","derivedTies","coverageStatus"],candidate)
    write("team-tie-coverage.csv.gz",["seasonStart","gameType","coverageStatus","teamGameRows"],((*k,v) for k,v in sorted(era.items())))
    totals=collections.defaultdict(lambda:[0,0,0])
    for g,y,typ,t,gf,ga,v in data:
        if typ!=2:continue
        a=totals[(y,t)]
        a[0]+=1
        if v is not None and v==int(gf==ga):a[1]+=int(v);a[2]+=1
    recovered=collections.defaultdict(lambda:[0,0])
    for g,y,typ,t,gf,ga,v,status in candidate:
        a=recovered[(y,t)];a[0]+=v;a[1]+=1
    write("team-season-tie-coverage.csv.gz",["seasonStart","teamId","eligibleGames","sourceAgreeingTies","sourceAgreeingGames","derivedCandidateTies","derivedCandidateGames","unresolvedGames"],((y,t,a[0],a[1],a[2],*recovered[(y,t)],a[0]-a[2]-recovered[(y,t)][1]) for (y,t),a in sorted(totals.items())))
    assert sum(counts.values())==18610 and counts["regular_score_derived_candidate"]==len(candidate)
    report={"sourceDatabaseRun":49006271308,"teamGameRowsAudited":len(data),"statusCounts":dict(counts),"derivedCandidateTies":sum(r[6] for r in candidate),"seasonTeamScopes":len(totals),"productionPromotionAllowed":False,"policy":"Only played scoring-reconciled regular-season games, with same-season source tie convention confirmed and no observed conflicts, receive separate score-derived candidates. Missing postseason fields are not filled. Original database and source facts unchanged; no claim of official full-season statistics."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NHL_FIRST_FIFTY_TEAM_TIES",json.dumps(report),flush=True)
if __name__=="__main__":main()
