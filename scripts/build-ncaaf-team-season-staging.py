#!/usr/bin/env python3
"""Calculate observed team season stats from published ESPN team box scores."""
import collections,csv,hashlib,json,pathlib,re
from decimal import Decimal,ROUND_HALF_UP
import pyarrow.parquet as pq
SRC=pathlib.Path("ncaaf-espn-box-history-staging")
OUT=pathlib.Path("ncaaf-team-season-staging")
D=Decimal
METRICS={
 "totalYards":("totalYards","total_yards"),
 "passingYards":("netPassingYards","net_passing_yards"),
 "rushingYards":("rushingYards","rushing_yards"),
 "firstDowns":("firstDowns","first_downs"),
 "passingFirstDowns":("passingFirstDowns","passing_first_downs"),
 "rushingFirstDowns":("rushingFirstDowns","rushing_first_downs"),
 "penaltyFirstDowns":("firstDownsByPenalty","first_downs_by_penalty"),
 "rushingAttempts":("rushingAttempts","rushing_attempts"),
 "turnovers":("turnovers",),
 "fumblesLost":("fumblesLost","fumbles_lost"),
 "interceptionsThrown":("interceptions",),
 "totalPlays":("totalPlays","total_plays"),
}
PAIRS={
 "completionAttempts":("passCompletions","passAttempts"),
 "completionsAttempts":("passCompletions","passAttempts"),
 "completions_attempts":("passCompletions","passAttempts"),
 "thirdDownEff":("thirdDownConversions","thirdDownAttempts"),
 "third_down_eff":("thirdDownConversions","thirdDownAttempts"),
 "fourthDownEff":("fourthDownConversions","fourthDownAttempts"),
 "fourth_down_eff":("fourthDownConversions","fourthDownAttempts"),
 "totalPenaltiesYards":("penalties","penaltyYards"),
 "total_penalties_yards":("penalties","penaltyYards"),
}
RATES={"completionPct":("passCompletions","passAttempts",100),"thirdDownPct":("thirdDownConversions","thirdDownAttempts",100),"fourthDownPct":("fourthDownConversions","fourthDownAttempts",100),"yardsPerPlay":("totalYards","totalPlays",1),"rushYardsPerAttempt":("rushingYards","rushingAttempts",1),"netPassYardsPerAttempt":("passingYards","passAttempts",1)}
STATUS="observed-source-coverage-not-certified"
def id_(v):
    if v is None:return ""
    s=str(v).strip()
    if s.endswith(".0") and s[:-2].isdigit():s=s[:-2]
    return s if s.isdigit() and int(s)>0 else ""
def integer(v):
    if v is None or isinstance(v,bool):return None
    s=str(v).strip().replace(",","")
    if not re.fullmatch(r"[+-]?\d+(?:\.0+)?",s):return None
    return int(s.split(".")[0])
def write(name,fields,rows):
    with (OUT/name).open("w",newline="",encoding="utf-8") as f:
        w=csv.writer(f);w.writerow(fields);w.writerows(rows)
def main():
    OUT.mkdir(exist_ok=True)
    m=json.loads((SRC/"manifest.json").read_text())
    assert not m["gaps"]
    facts={};conflicts=set();issues=collections.Counter();audit={};game_teams=collections.defaultdict(set)
    for y in range(2004,2026):
        a=next(a for a in m["assets"] if a["dataset"]=="team_box" and a["season"]==y)
        p=SRC/f"team_box_{y}.parquet"
        h=hashlib.sha256(p.read_bytes()).hexdigest()
        assert h==a["sha256"],p
        pf=pq.ParquetFile(p);cols=set(pf.schema_arrow.names)
        core={"game_id","team_id","season"}
        assert core<=cols
        present={k:sorted(set(v)&cols) for k,v in METRICS.items()}
        pairs={k:v for k,v in PAIRS.items() if k in cols}
        audit[str(y)]={"columns":sorted(cols),"scalarAliases":present,"pairAliases":pairs}
        read=core|{v for vs in present.values() for v in vs}|set(pairs)|({"possessionTime"}&cols)
        for batch in pf.iter_batches(columns=sorted(read)):
            for r in batch.to_pylist():
                assert int(r["season"])==y
                g,t=id_(r["game_id"]),id_(r["team_id"])
                if not g or not t:issues["unresolved_team_game_rows"]+=1;continue
                game_teams[(y,g)].add(t)
                seen=collections.defaultdict(set)
                for k,aliases in present.items():
                    for alias in aliases:
                        if r[alias] is not None and str(r[alias]).strip() not in ("","--","-"):
                            seen[k].add(integer(r[alias]))
                if r.get("possessionTime") is not None and str(r["possessionTime"]).strip() not in ("","--","-"):
                    clock=re.fullmatch(r"\s*(\d+):([0-5]\d)\s*",str(r["possessionTime"]))
                    if clock and int(clock[1])<=120:
                        seen["possessionSeconds"].add(60*int(clock[1])+int(clock[2]))
                    else:
                        seen["possessionSeconds"].add(None)
                        issues["unrecognized_possession_time"]+=1
                for alias,(k1,k2) in pairs.items():
                    if r[alias] is None or str(r[alias]).strip() in ("","--","-"):continue
                    mat=re.fullmatch(r"\s*(\d+)\s*[-/]\s*(\d+)\s*",str(r[alias]))
                    if not mat:
                        seen[k1].add(None);seen[k2].add(None);continue
                    a,b=map(int,mat.groups())
                    if k1!="penalties" and a>b:
                        seen[k1].add(None);seen[k2].add(None);continue
                    seen[k1].add(a);seen[k2].add(b)
                for k,vals in seen.items():
                    key=(y,g,t,k)
                    if len(vals)!=1 or None in vals:
                        conflicts.add(key);issues["invalid_or_conflicting_aliases"]+=1;continue
                    v=next(iter(vals))
                    if v<0 and k not in ("totalYards","passingYards","rushingYards"):
                        conflicts.add(key);issues["invalid_negative_counts"]+=1;continue
                    if key in facts and facts[key]!=v:
                        conflicts.add(key);issues["conflicting_duplicates"]+=1
                    else:
                        if key in facts:issues["identical_duplicates"]+=1
                        facts[key]=v
    for key in conflicts:facts.pop(key,None)
    assert facts and len({k[0] for k in facts})==22
    expected=set(METRICS)|{m for pair in PAIRS.values() for m in pair}|{"possessionSeconds"}
    observed={k[-1] for k in facts}
    assert {"totalYards","firstDowns","rushingYards","passCompletions","passAttempts","possessionSeconds"}<=observed,sorted(observed)
    # Opponent facts are derived only from games with exactly two source team IDs.
    bygame=collections.defaultdict(dict)
    for (y,g,t,k),v in facts.items():bygame[(y,g,t)][k]=v
    season=collections.defaultdict(lambda:[0,0])
    rates=collections.defaultdict(lambda:[0,0,0])
    pair_game_count=0
    def add(y,t,side,stats):
        for k,v in stats.items():
            a=season[(y,t,side,k)];a[0]+=v;a[1]+=1
        for metric,(num,den,scale) in RATES.items():
            if num not in stats or den not in stats:continue
            a,b=stats[num],stats[den]
            if b<0 or (scale==100 and not 0<=a<=b):
                issues["invalid_rate_inputs"]+=1;continue
            r=rates[(y,t,side,metric)];r[0]+=a;r[1]+=b;r[2]+=1
    for (y,g,t),stats in bygame.items():
        add(y,t,"team",stats)
        teams=game_teams[(y,g)]
        if len(teams)!=2:continue
        opponent=next(x for x in teams if x!=t)
        if (y,g,opponent) in bygame:add(y,t,"opponent",bygame[(y,g,opponent)])
    pair_game_count=sum(len(ts)==2 and all((y,g,t) in bygame for t in ts) for (y,g),ts in game_teams.items())
    write("team-game-facts.csv",["season","gameId","teamId","metric","value"],((*k,v) for k,v in sorted(facts.items())))
    write("team-season-observed.csv",["season","teamId","side","metric","observedTotal","gamesWithMetric","observedPerGame","coverageStatus"],((*k,v[0],v[1],(D(v[0])/v[1]).quantize(D(".01"),rounding=ROUND_HALF_UP),STATUS) for k,v in sorted(season.items())))
    write("team-season-efficiency.csv",["season","teamId","side","metric","value","gamesWithAllInputs","denominator","coverageStatus"],((*k,(D(v[0])*RATES[k[-1]][2]/v[1]).quantize(D(".01"),rounding=ROUND_HALF_UP),v[2],v[1],STATUS) for k,v in sorted(rates.items()) if v[1]>0))
    write("conflicting-team-facts.csv",["season","gameId","teamId","metric"],sorted(conflicts))
    (OUT/"schema-audit.json").write_text(json.dumps(audit,indent=2)+"\n")
    report={"league":"NCAAF","sourceRun":48918272574,"sourceArtifact":16592128889,"gameFacts":len(facts),"sourceGames":len({(k[0],k[1]) for k in facts}),"twoTeamGames":pair_game_count,"sourceTeams":len({k[2] for k in facts}),"seasonMetricTotals":len(season),"efficiencyRows":sum(v[1]>0 for v in rates.values()),"observedMetrics":sorted(observed),"missingTargetedMetrics":sorted(expected-observed),"conflictKeys":len(conflicts),"issues":dict(issues),"sourceColumns":sorted({c for v in audit.values() for c in v["columns"]}),"productionPromotionAllowed":False,"policy":"Observed team and opponent box stats only; not certified full-season totals. No synthetic zeros, no summing player and team facts together, no inference of win/loss from incomplete stats. Rates use matched input games. Passing yardage is net source yardage, not gross individual passing yardage. Possession time stored as seconds. Total plays and first-down types are not inferred from incomplete fields. Derived output not additional acquired records."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NCAAF_TEAM_SEASON_OBSERVED",json.dumps(report),flush=True)
if __name__=="__main__":main()
