#!/usr/bin/env python3
"""Merge coverage-qualified historical core facts and ten expansion regular seasons."""
import collections,csv,gzip,hashlib,json,pathlib,decimal
BASE="nhl-fifty-plus-1967-1989-playoffs-career-staging"
REG=[(1967,444,64971,49014014741),(1968,456,66925,49021487318),(1969,456,66740,49025508620),(1970,546,85958,49027889621),(1971,546,83712,49034438299),(1972,624,95170,49035703006),(1973,624,96042,49036112053),(1974,720,110459,49039287089),(1975,720,110531,49039287089),(1976,720,110905,49039287089)]
TEAM=[("nhl-1967-game-staging",49002296668,{1967}),("nhl-1968-index-playoffs-game-staging",49008993377,{1968}),("nhl-1969-index-playoffs-game-staging",49021295125,{1969}),("nhl-1970-1974-index-goalie-playoffs-game-staging",49022356604,{1970,1971,1972,1973,1974}),("nhl-1975-1979-index-goalie-playoffs-game-staging",49026402949,{1975,1976})]
OUT=pathlib.Path("nhl-consolidated-through-1976-regular-1989-playoffs-staging")
HEAD=["seasonStart","gameType","gameId","role","sourceTeamId","sourceEntityId","metric","value","coverageStatus"]
def manifest(p):return json.loads((pathlib.Path(p)/"manifest.json").read_text())
def rows(p,name="game-facts.csv.gz"):
    with gzip.open(pathlib.Path(p)/name,"rt",encoding="utf-8",newline="") as f:
        reader=csv.DictReader(f);assert reader.fieldnames==HEAD
        for r in reader:yield tuple(r[k] for k in HEAD)
def main():
    OUT.mkdir(exist_ok=True)
    assert manifest(BASE)["gameFacts"]==2143014 and manifest(BASE)["reconciledGames"]==10621
    totals=collections.defaultdict(lambda:[decimal.Decimal(0),0]);coverage=collections.Counter();games=collections.defaultdict(set);ids=set();players=set();teams=set();reggoals=collections.defaultdict(int);regteam={};n=0;extras=0
    with gzip.open(OUT/"game-facts.csv.gz","wt",encoding="utf-8",newline="") as out,gzip.open(OUT/"expansion-goalie-shot-observations.csv.gz","wt",encoding="utf-8",newline="") as extra:
        w=csv.writer(out);w.writerow(HEAD);ew=csv.writer(extra);ew.writerow(HEAD)
        def add(row):
            nonlocal n
            y,typ,g,role,t,p,metric,v,status=row;y=int(y);typ=int(typ);val=decimal.Decimal(str(v))
            assert val.is_finite() and val>=0
            key=(g,role,t,p,metric);assert key not in ids,key;ids.add(key)
            n+=1;games[(y,typ)].add(g);teams.add(t)
            if role!="team":players.add(p)
            coverage[(y,typ,role,metric,status)]+=1
            scopes=[("season",y,""),("observed-period",0,"")]
            if role!="team":scopes.extend([("team-season",y,t),("team-observed-period",0,t)])
            for scope,sy,team in scopes:
                k=(typ,role,scope,sy,team,p,metric);q=totals[k];q[0]+=val;q[1]+=1
            w.writerow(row)
        for row in rows(BASE):add(row)
        assert n==2143014
        for y,expected,count,run in REG:
            folder=f"nhl-{y}-regular-normalization-staging";m=manifest(folder)
            assert m["games"]==expected and m["stagedFacts"]==count
            assert m["matchedGoalieListings"]==m["goalieReportRows"]
            assert m["coverage"]["report_confirmed_appearance"]==m["goalieReportRows"]
            seen=0
            for row in rows(folder):
                sy,typ,g,role,t,p,metric,v,status=row;assert (int(sy),int(typ))==(y,2);seen+=1
                if role=="goalie" and metric in ("saves","shotsAgainst"):
                    assert status=="goalie_report_boxscore_pair_agrees_era_review_pending"
                    ew.writerow(row);extras+=1;continue
                if role=="skater" and metric=="goals":reggoals[(g,t)]+=int(v)
                add(row)
            assert seen==count and len(games[(y,2)])==expected
        for folder,run,ys in TEAM:
            m=manifest(folder)
            for a in m["assets"]:
                if a["role"]!="team" or a["gameType"]!=2 or a["season"] not in ys:continue
                b=(pathlib.Path(folder)/a["file"]).read_bytes();assert hashlib.sha256(b).hexdigest()==a["sha256"]
                rs=json.loads(b)["data"];assert len(rs)==a["rows"]
                for r in rs:
                    y=a["season"];g=str(r["gameId"]);t=str(r["teamId"])
                    assert g in games[(y,2)] and (g,t) not in regteam
                    assert reggoals[(g,t)]==r["goalsFor"];regteam[(g,t)]=r
                    for metric in ("gamesPlayed","goalsFor","goalsAgainst","wins","losses","ties","points"):
                        v=r.get(metric);assert isinstance(v,int) and not isinstance(v,bool) and v>=0
                        add((str(y),"2",g,"team",t,t,metric,str(v),"team_report_scoring_reconciled"))
    assert len(regteam)==11712 and set(regteam)==set(reggoals)
    assert extras==25042 and n==2143014+891413-extras+11712*7
    assert sum(map(len,games.values()))==16477
    with gzip.open(OUT/"observed-totals.csv.gz","wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(["gameType","role","scope","seasonStart","sourceTeamId","sourceEntityId","metric","observedTotal","sourceGamesWithMetric","coverageStatus"])
        for k,v in sorted(totals.items()):w.writerow((*k,*v,"observed_partial_metric_coverage_not_complete_career"))
    with gzip.open(OUT/"metric-coverage.csv.gz","wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(["seasonStart","gameType","role","metric","coverageStatus","factRows"]);w.writerows((*k,v) for k,v in sorted(coverage.items()))
    report={"sourceRuns":[49041186565]+[r[-1] for r in REG]+[r[1] for r in TEAM],"playedGames":sum(map(len,games.values())),"seasonGameTypeCoverage":[{"seasonStart":y,"gameType":typ,"games":len(v)} for (y,typ),v in sorted(games.items())],"coreFacts":n,"aggregateRows":len(totals),"playerIds":len(players),"teamIds":len(teams),"regularTeamRows":len(regteam),"separateExpansionGoalieShotObservations":extras,"productionPromotionAllowed":False,"policy":"Regular seasons through 1976–77 and postseason through 1989–90; 36 unresolved skater and two unpaired goalie source observations excluded and retained separately in base artifact; two unplayed forfeits documented in base artifact. No inference of expansion skater appearances, missing GWG, TOI or era-unavailable data. Shot observations remain separate. Totals include observed metrics only and are not complete careers. Source status preserved; no production deployment."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NHL_CONSOLIDATED",json.dumps({k:v for k,v in report.items() if k!="seasonGameTypeCoverage"}),flush=True)
if __name__=="__main__":main()
