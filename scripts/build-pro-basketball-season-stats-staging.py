#!/usr/bin/env python3
"""Normalize basketball game box scores and calculate observed season totals."""
import argparse,collections,csv,gzip,hashlib,json,math,pathlib
from decimal import Decimal,ROUND_HALF_UP
import pyarrow.parquet as pq
SRC=None
OUT=None
STATUS="observed-source-coverage-not-certified"
COMMON={
 "fgMade":("field_goals_made",),"fgAttempts":("field_goals_attempted",),
 "threeMade":("three_point_field_goals_made",),"threeAttempts":("three_point_field_goals_attempted",),
 "ftMade":("free_throws_made",),"ftAttempts":("free_throws_attempted",),
 "offRebounds":("offensive_rebounds",),"defRebounds":("defensive_rebounds",),
 "assists":("assists",),"steals":("steals",),"blocks":("blocks",),
 "turnovers":("turnovers",),"fouls":("fouls","personal_fouls")}
CONFIG={"player_box":{**COMMON,"points":("points",),"rebounds":("rebounds",)},
        "team_box":{**COMMON,"points":("team_score","points"),"rebounds":("total_rebounds","rebounds"),"turnovers":("total_turnovers","turnovers")}}
RATES={"fgPct":("fgMade","fgAttempts"),"threePct":("threeMade","threeAttempts"),"ftPct":("ftMade","ftAttempts")}
METRICS=sorted(set().union(*(set(v) for v in CONFIG.values())))
def ident(v):
    if v is None:return ""
    s=str(v).strip()
    if s.endswith(".0") and s[:-2].isdigit():s=s[:-2]
    return s if s.isdigit() and int(s)>0 else ""
def number(v):
    if v is None or isinstance(v,bool):return None
    try:
        x=float(v)
        return int(x) if math.isfinite(x) and x>=0 and x.is_integer() else None
    except (ValueError,TypeError,OverflowError):return None
def writer(name,header):
    f=gzip.open(OUT/name,"wt",encoding="utf-8",newline="")
    w=csv.writer(f);w.writerow(header);return f,w
def ratio(a,b):
    return (Decimal(a)*100/b).quantize(Decimal(".01"),rounding=ROUND_HALF_UP)
def main():
    global SRC,OUT
    parser=argparse.ArgumentParser();parser.add_argument("league",choices=["nba","wnba"]);args=parser.parse_args()
    league=args.league
    SRC=pathlib.Path(f"{league}-espn-box-history-staging")
    OUT=pathlib.Path(f"{league}-season-stats-staging")
    OUT.mkdir(exist_ok=True)
    manifest=json.loads((SRC/"manifest.json").read_text())
    assert manifest["league"]==league.upper() and not manifest["gaps"]
    assets={(a["season"],a["dataset"]):a for a in manifest["assets"]}
    years=sorted({y for y,_ in assets})
    assert len(assets)==len(manifest["assets"])
    typecounts=collections.Counter()
    audit=[];issues=collections.Counter();counts=collections.Counter();by_metric=collections.Counter();players=set();teams=set();all_games=set();both_games=set()
    gf,gw=writer("game-box-facts.csv.gz",["season","sourceSeasonType","dataset","gameId","teamId","athleteId",*METRICS])
    sf,sw=writer("season-metric-totals.csv.gz",["season","sourceSeasonType","scope","teamId","athleteId","metric","observedTotal","gamesWithMetric","coverageStatus"])
    rf,rw=writer("season-efficiency.csv.gz",["season","sourceSeasonType","scope","teamId","athleteId","metric","valuePct","gamesWithAllInputs","denominator","coverageStatus"])
    cf,cw=writer("quarantined-facts.csv.gz",["season","sourceSeasonType","dataset","gameId","teamId","athleteId","metric","reason"])
    try:
        for y in years:
            season=collections.defaultdict(lambda:[0,0]);rates=collections.defaultdict(lambda:[0,0,0]);gsets={};season_teams=collections.defaultdict(set)
            types=collections.defaultdict(set)
            # Audit shared game classifications before aggregating either dataset.
            for dataset in CONFIG:
                if (y,dataset) not in assets:continue
                pf=pq.ParquetFile(SRC/f"{dataset}_{y}.parquet")
                for batch in pf.iter_batches(columns=["game_id","season_type"]):
                    for r in batch.to_pylist():
                        g=ident(r["game_id"]);st=str(r["season_type"]).strip() if r["season_type"] is not None else ""
                        if g:types[g].add(st)
            def add(st,scope,t,p,stats):
                for k,v in stats.items():
                    a=season[(st,scope,t,p,k)];a[0]+=v;a[1]+=1
                for k,(num,den) in RATES.items():
                    if num not in stats or den not in stats:continue
                    a,b=stats[num],stats[den]
                    if not 0<=a<=b:issues["invalid_shooting_pair"]+=1;continue
                    r=rates[(st,scope,t,p,k)];r[0]+=a;r[1]+=b;r[2]+=1
                if {"fgMade","fgAttempts","threeMade"}<=stats.keys():
                    a,b,c=stats["fgMade"],stats["fgAttempts"],stats["threeMade"]
                    if 0<=c<=a<=b:
                        r=rates[(st,scope,t,p,"effectiveFgPct")];r[0]+=2*a+c;r[1]+=2*b;r[2]+=1
                    else:issues["invalid_efg_inputs"]+=1
            for dataset,metrics in CONFIG.items():
                if (y,dataset) not in assets:
                    assert dataset=="team_box" and y in manifest["documentedMissingTeamSeasons"]
                    continue
                asset=assets[(y,dataset)]
                path=SRC/f"{dataset}_{y}.parquet"
                h=hashlib.sha256()
                with path.open("rb") as f:
                    for chunk in iter(lambda:f.read(1024*1024),b""):h.update(chunk)
                assert h.hexdigest()==asset["sha256"]
                pf=pq.ParquetFile(path);cols=set(pf.schema_arrow.names)
                core={"season","game_id","team_id","season_type"}|({"athlete_id","did_not_play"} if dataset=="player_box" else set())
                assert core<=cols
                aliases={k:sorted(set(v)&cols) for k,v in metrics.items()}
                read=core|{v for vs in aliases.values() for v in vs}
                data={};bad=collections.defaultdict(set);player_teams=collections.defaultdict(set)
                for batch in pf.iter_batches(columns=sorted(read)):
                    for r in batch.to_pylist():
                        assert int(r["season"])==y
                        if dataset=="player_box" and r["did_not_play"] is not False:
                            issues["nonplaying_or_unknown_rows"]+=1;continue
                        g,t=ident(r["game_id"]),ident(r["team_id"]);p=ident(r.get("athlete_id")) if dataset=="player_box" else ""
                        if not g or not t or (dataset=="player_box" and not p):
                            issues["unresolved_identity_rows"]+=1;continue
                        st=str(r["season_type"]).strip() if r["season_type"] is not None else ""
                        if not st or st.lower() in ("unknown","none","nan") or types[g]!={st}:
                            issues["unresolved_or_conflicting_game_type_rows"]+=1
                            cw.writerow([y,st,dataset,g,t,p,"*","unresolved_or_conflicting_game_type"]);continue
                        key=(g,t,p);entry=data.setdefault(key,{})
                        if p:player_teams[(g,p)].add(t)
                        else:season_teams[g].add(t)
                        for metric,fields in aliases.items():
                            vals={number(r[f]) for f in fields if r[f] is not None}
                            if not vals:continue
                            if None in vals or len(vals)!=1:
                                bad[key].add(metric);continue
                            v=next(iter(vals))
                            if metric in entry:
                                if entry[metric]!=v:bad[key].add(metric)
                                else:issues["identical_duplicate_facts"]+=1
                            else:entry[metric]=v
                games=set();numeric_rows=0;metric_counts=collections.Counter()
                for key,fields in bad.items():
                    for metric in sorted(fields):
                        data[key].pop(metric,None);cw.writerow([y,next(iter(types[key[0]])),dataset,*key,metric,"conflicting_or_invalid_value"]);issues["quarantined_fields"]+=1
                for key,stats in sorted(data.items()):
                    g,t,p=key;st=next(iter(types[g]))
                    if p and len(player_teams[(g,p)])!=1:
                        cw.writerow([y,st,dataset,*key,"*","multiple_teams_for_athlete_game"]);issues["multi_team_rows"]+=1;continue
                    if not stats:continue
                    # Invalid paired counts cannot be used for rates; preserve original counting facts with explicit audit.
                    numeric_rows+=1;games.add(g);teams.add(t);typecounts[(dataset,st)]+=1
                    if p:players.add(p)
                    gw.writerow([y,st,dataset,g,t,p,*[stats.get(m,"") for m in METRICS]])
                    metric_counts.update(stats.keys());by_metric.update((dataset,m) for m in stats)
                    add(st,"player" if p else "team",t,p,stats)
                    if not p and len(season_teams[g])==2:
                        opp=next(x for x in season_teams[g] if x!=t)
                        if data.get((g,opp,"")):add(st,"opponent",opp,"",stats)
                assert games and len(metric_counts)>=5,(y,dataset,metric_counts)
                gsets[dataset]=games;counts[dataset+"_game_rows"]+=numeric_rows;counts[dataset+"_facts"]+=sum(metric_counts.values())
                audit.append({"season":y,"dataset":dataset,"rows":numeric_rows,"games":len(games),"metrics":dict(metric_counts),"sourceColumns":sorted(cols),"missingMetrics":sorted(set(metrics)-set(metric_counts))})
            all_games.update((y,g) for g in gsets.get("player_box",set())|gsets.get("team_box",set()))
            both_games.update((y,g) for g in gsets.get("player_box",set())&gsets.get("team_box",set()))
            for (st,scope,t,p,m),(v,n) in sorted(season.items()):
                sw.writerow([y,st,scope,t,p,m,v,n,STATUS]);counts[scope+"_season_totals"]+=1
            for (st,scope,t,p,m),(a,b,n) in sorted(rates.items()):
                if b>0:
                    rw.writerow([y,st,scope,t,p,m,ratio(a,b),n,b//2 if m=="effectiveFgPct" else b,STATUS]);counts[scope+"_efficiency_rows"]+=1
    finally:
        for f in (gf,sf,rf,cf):f.close()
    assert counts["player_box_facts"]>0 and counts["team_box_facts"]>0
    assert ratio(3,4)==Decimal("75.00")
    report={"league":league.upper(),"sourceRun":48923059872,"seasonConvention":manifest["seasonConvention"],"sourceSeasons":len(years),"seasonTypeRows":{d:{st:n for (ds,st),n in typecounts.items() if ds==d} for d in CONFIG},"counts":dict(counts),"playerIds":len(players),"teamIds":len(teams),"gamesWithAnyStats":len(all_games),"gamesWithBothSources":len(both_games),"metricCounts":{d:{m:n for (ds,m),n in by_metric.items() if ds==d} for d in CONFIG},"issues":dict(issues),"coverage":audit,"productionPromotionAllowed":False,"policy":"Observed statistics, not complete official seasons. Source season-type values preserved verbatim; no regular season, postseason or other type combined. Conflicting and missing classifications quarantined. No DNP/unknown participation, no missing-as-zero, no cross-provider identity merges. Shooting percentages use games with matched makes and attempts; effective field goal percentage uses all three necessary fields. Opponent stats require exactly two team IDs with numeric stats. Derived outputs are not additional collected source records."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("PRO_BASKETBALL_SEASON_STATS",json.dumps({k:v for k,v in report.items() if k not in ("coverage","policy")}),flush=True)
if __name__=="__main__":main()
