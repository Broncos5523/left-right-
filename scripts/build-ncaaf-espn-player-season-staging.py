#!/usr/bin/env python3
"""Normalize observed ESPN football player-game counting stats; never impute missing values."""
import collections,csv,hashlib,json,pathlib,math,re
import pyarrow.parquet as pq
SRC=pathlib.Path("ncaaf-espn-box-history-staging")
OUT=pathlib.Path("ncaaf-espn-player-season-staging")
# Only additive counting metrics; rates, longest plays and games played are not summed.
METRICS={
 "passing":{"passYards":("passing_yards","passingYards"),"passTD":("passing_touchdowns","passingTouchdowns"),"passINT":("interceptions","passing_interceptions","passingInterceptions"),"passAttempts":("passing_attempts","passingAttempts"),"passCompletions":("completions","passing_completions","passingCompletions")},
 "rushing":{"rushYards":("rushing_yards","rushingYards"),"rushTD":("rushing_touchdowns","rushingTouchdowns"),"rushAttempts":("rushing_attempts","rushingAttempts","carries")},
 "receiving":{"recYards":("receiving_yards","receivingYards"),"recTD":("receiving_touchdowns","receivingTouchdowns"),"receptions":("receptions",)},
}
def ident(v):
    if v is None:return ""
    s=str(v).strip()
    if s.endswith(".0") and s[:-2].isdigit():s=s[:-2]
    return s if s.isdigit() and int(s)>0 else ""
def value(v):
    if v is None or isinstance(v,bool):return None
    s=str(v).strip().replace(",","")
    if not re.fullmatch(r"[+-]?\d+(?:\.0+)?",s):return None
    try:return int(float(s))
    except (OverflowError,ValueError):return None
def write(name,fields,rows):
    with (OUT/name).open("w",newline="",encoding="utf-8") as f:
        w=csv.DictWriter(f,fieldnames=fields);w.writeheader();w.writerows(rows)
def main():
    OUT.mkdir(exist_ok=True)
    manifest=json.loads((SRC/"manifest.json").read_text())
    assert not manifest["gaps"]
    facts={};conflicts=set();issues=collections.Counter();names=collections.defaultdict(set);coverage=[];aliases={}
    for y in range(2004,2026):
        asset=next(a for a in manifest["assets"] if a["dataset"]=="player_box" and a["season"]==y)
        p=SRC/f"player_box_{y}.parquet"
        h=hashlib.sha256()
        with p.open("rb") as f:
            for chunk in iter(lambda:f.read(1024*1024),b""):h.update(chunk)
        assert h.hexdigest()==asset["sha256"]
        pf=pq.ParquetFile(p);cols=set(pf.schema_arrow.names)
        core={"game_id","team_id","athlete_id","athlete_name","category","season"}
        assert core<=cols
        present={cat:{metric:[a for a in al if a in cols] for metric,al in ms.items()} for cat,ms in METRICS.items()}
        aliases[str(y)]=present
        read=core|{a for ms in present.values() for al in ms.values() for a in al}
        rawcats=collections.Counter();before=len(facts)
        for batch in pf.iter_batches(columns=sorted(read)):
            for r in batch.to_pylist():
                assert int(r["season"])==y
                cat=str(r["category"]).strip().lower();rawcats[cat]+=1
                if cat not in METRICS:continue
                game,team,athlete=map(ident,(r["game_id"],r["team_id"],r["athlete_id"]))
                if not game or not team or not athlete:
                    issues["missing_identity_rows"]+=1;continue
                name=str(r["athlete_name"] or "").strip()
                if name:names[athlete].add(name)
                for metric,al in present[cat].items():
                    if not al:continue
                    vals={value(r[a]) for a in al if r[a] is not None}
                    if not vals or vals=={None}:continue
                    key=(y,game,team,athlete,metric)
                    if None in vals or len(vals)!=1:
                        conflicts.add(key);issues["alias_conflict_or_invalid_value"]+=1;continue
                    v=next(iter(vals))
                    if v<0 and metric not in ("passYards","rushYards","recYards"):
                        conflicts.add(key);issues["invalid_negative_count"]+=1;continue
                    if key in facts:
                        if facts[key]!=v:conflicts.add(key);issues["conflicting_duplicate_facts"]+=1
                        else:issues["identical_duplicate_facts"]+=1
                    else:facts[key]=v
        coverage.append({"season":y,"candidateFacts":len(facts)-before,"sourceCategories":dict(rawcats)})
    for k in conflicts:facts.pop(k,None)
    assert facts and len({k[0] for k in facts})==22
    # Cross-team rows for a player in one game are not merged; flag and exclude those games.
    game_teams=collections.defaultdict(set)
    for y,g,t,p,m in facts:game_teams[(y,g,p)].add(t)
    multi={k for k,v in game_teams.items() if len(v)>1}
    kept={k:v for k,v in facts.items() if (k[0],k[1],k[3]) not in multi}
    issues["multi_team_game_facts_excluded"]=len(facts)-len(kept)
    assert kept
    gamefields=["season","gameId","teamId","athleteId","metric","value"]
    write("player-game-facts.csv",gamefields,(dict(zip(gamefields,(*k,v))) for k,v in sorted(kept.items())))
    season=collections.defaultdict(lambda:[0,set()])
    for (y,g,t,p,m),v in kept.items():
        a=season[(y,t,p,m)];a[0]+=v;a[1].add(g)
    sf=["season","teamId","athleteId","metric","observedTotal","gamesWithMetric","coverageStatus"]
    write("player-season-observed-totals.csv",sf,(dict(zip(sf,(*k,v[0],len(v[1]),"partial-unverified"))) for k,v in sorted(season.items())))
    write("conflicting-fact-keys.csv",gamefields[:-1],(dict(zip(gamefields[:-1],k)) for k in sorted(conflicts)))
    write("external-player-names.csv",["athleteId","sourceName"],({"athleteId":p,"sourceName":n} for p,ns in sorted(names.items()) for n in sorted(ns)))
    by=collections.Counter(k[4] for k in kept)
    report={"league":"NCAAF","sourceRun":48918272574,"sourceArtifact":16592128889,"productionPromotionAllowed":False,"policy":"Observed totals only, not verified complete seasons. Exact ESPN IDs only, separate teams, category-specific additive metrics, no missing-as-zero, no inferred values, no career aggregation. Source identity and official season reconciliation still required; upstream publication rights pending.","gameFacts":len(kept),"seasonMetricTotals":len(season),"externalAthletes":len({k[3] for k in kept}),"distinctSourceGames":len({(k[0],k[1]) for k in kept}),"conflictKeys":len(conflicts),"multiTeamGameKeys":len(multi),"issues":dict(issues),"metricCounts":dict(by),"coverage":coverage,"sourceAliases":aliases}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NCAAF_PLAYER_SEASON_OBSERVED",json.dumps({k:v for k,v in report.items() if k not in ("coverage","sourceAliases","policy")}),flush=True)
if __name__=="__main__":main()
