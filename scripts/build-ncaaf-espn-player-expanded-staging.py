#!/usr/bin/env python3
"""Normalize observed ESPN football player-game counting stats; never impute missing values."""
import collections,csv,hashlib,json,pathlib,math,re
from decimal import Decimal
import pyarrow.parquet as pq
SRC=pathlib.Path("ncaaf-espn-box-history-staging")
OUT=pathlib.Path("ncaaf-espn-player-expanded-staging")
# Only additive counting metrics; rates, longest plays and games played are not summed.
METRICS={
 "passing":{"passYards":("passing_yards","passingYards"),"passTD":("passing_touchdowns","passingTouchdowns"),"passINT":("interceptions","passing_interceptions","passingInterceptions"),"passAttempts":("passing_attempts","passingAttempts"),"passCompletions":("completions","passing_completions","passingCompletions")},
 "rushing":{"rushYards":("rushing_yards","rushingYards"),"rushTD":("rushing_touchdowns","rushingTouchdowns"),"rushAttempts":("rushing_attempts","rushingAttempts","carries")},
 "receiving":{"recYards":("receiving_yards","receivingYards"),"recTD":("receiving_touchdowns","receivingTouchdowns"),"receptions":("receptions",)},
}
METRICS.update({
 "fumbles": {
  "fumbles": [
   "fumbles"
  ],
  "fumblesLost": [
   "fumblesLost"
  ],
  "fumblesRecovered": [
   "fumblesRecovered"
  ]
 },
 "defensive": {
  "tackles": [
   "totalTackles"
  ],
  "soloTackles": [
   "soloTackles"
  ],
  "sacks": [
   "sacks"
  ],
  "tacklesForLoss": [
   "tacklesForLoss"
  ],
  "passesDefended": [
   "passesDefended"
  ],
  "qbHurries": [
   "hurries"
  ],
  "defensiveTD": [
   "defensiveTouchdowns"
  ]
 },
 "interceptions": {
  "defINT": [
   "interceptions"
  ],
  "intReturnYards": [
   "interceptionYards"
  ],
  "intReturnTD": [
   "interceptionTouchdowns"
  ]
 },
 "kickreturns": {
  "kickReturns": [
   "kickReturns"
  ],
  "kickReturnYards": [
   "kickReturnYards"
  ],
  "kickReturnTD": [
   "kickReturnTouchdowns"
  ]
 },
 "puntreturns": {
  "puntReturns": [
   "puntReturns"
  ],
  "puntReturnYards": [
   "puntReturnYards"
  ],
  "puntReturnTD": [
   "puntReturnTouchdowns"
  ]
 },
 "kicking": {
  "kickingPoints": [
   "totalKickingPoints"
  ]
 },
 "punting": {
  "punts": [
   "punts"
  ],
  "puntYards": [
   "puntYards"
  ],
  "puntTouchbacks": [
   "touchbacks"
  ],
  "puntsInside20": [
   "puntsInside20"
  ]
 }
})
PAIRS={"passing":{"completions/passingAttempts":("passCompletions","passAttempts")},"kicking":{"fieldGoalsMade/fieldGoalAttempts":("fgMade","fgAttempts"),"extraPointsMade/extraPointAttempts":("xpMade","xpAttempts")}}
FRACTIONAL={"sacks","tacklesForLoss"}
SIGNED={"passYards","rushYards","recYards","intReturnYards","kickReturnYards","puntReturnYards","puntYards"}
def ident(v):
    if v is None:return ""
    s=str(v).strip()
    if s.endswith(".0") and s[:-2].isdigit():s=s[:-2]
    return s if s.isdigit() and int(s)>0 else ""
def value(v,metric):
    if v is None or isinstance(v,bool):return None
    s=str(v).strip().replace(",","")
    if not re.fullmatch(r"[+-]?\d+(?:\.\d+)?",s):return None
    d=Decimal(s)
    if metric in FRACTIONAL:
        return d if d*2==(d*2).to_integral_value() else None
    return int(d) if d==d.to_integral_value() else None
def write(name,fields,rows):
    with (OUT/name).open("w",newline="",encoding="utf-8") as f:
        w=csv.DictWriter(f,fieldnames=fields);w.writeheader();w.writerows(rows)
def main():
    OUT.mkdir(exist_ok=True)
    manifest=json.loads((SRC/"manifest.json").read_text())
    assert not manifest["gaps"]
    facts={};conflicts=set();issues=collections.Counter();names=collections.defaultdict(set);coverage=[];aliases={};schema_audit={};pair_audit=collections.Counter()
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
        read=core|{a for ms in present.values() for al in ms.values() for a in al}|{a for ms in PAIRS.values() for a in ms if a in cols}
        schema_audit[str(y)]={"columns":sorted(cols),"pairColumns":{cat:[a for a in ms if a in cols] for cat,ms in PAIRS.items()}}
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
                observed={metric:{value(r[a],metric) for a in al if r[a] is not None} for metric,al in present[cat].items() if al}
                for col,(made,attempts) in PAIRS.get(cat,{}).items():
                    if col not in r or r[col] is None or str(r[col]).strip() in ("","--","-"):continue
                    pair_audit[col]+=1
                    match=re.fullmatch(r"\s*(\d+)\s*[/\-]\s*(\d+)\s*",str(r[col]))
                    if not match or int(match[1])>int(match[2]):
                        issues["invalid_pair_values"]+=1
                        observed.setdefault(made,set()).add(None)
                        observed.setdefault(attempts,set()).add(None)
                        conflicts.update((y,game,team,athlete,m) for m in (made,attempts))
                        continue
                    for metric,v in [(made,int(match[1])),(attempts,int(match[2]))]:observed.setdefault(metric,set()).add(v)
                for metric,vals in observed.items():
                    if not vals or vals=={None}:continue
                    key=(y,game,team,athlete,metric)
                    if None in vals or len(vals)!=1:
                        conflicts.add(key);issues["alias_conflict_or_invalid_value"]+=1;continue
                    v=next(iter(vals))
                    if v<0 and metric not in SIGNED:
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
    baseline={"passYards","passTD","passINT","rushYards","rushTD","rushAttempts","recYards","recTD","receptions"}
    observed_metrics={k[4] for k in kept}
    assert baseline<=observed_metrics,"previously validated baseline metrics absent"
    expected={m for ms in METRICS.values() for m in ms}|{m for ms in PAIRS.values() for pair in ms.values() for m in pair}
    missing=sorted(expected-observed_metrics)
    assert len(observed_metrics)>=15,"expanded calculation regressed"
    by_season=collections.defaultdict(collections.Counter)
    for k in kept:by_season[k[0]][k[4]]+=1
    audit={"schema":schema_audit,"rawCategoryCounts":{str(r["season"]):r["sourceCategories"] for r in coverage},"pairNonemptyCounts":dict(pair_audit),"metricCountsBySeason":{str(y):dict(v) for y,v in sorted(by_season.items())},"missingMetrics":missing}
    (OUT/"metric-coverage-audit.json").write_text(json.dumps(audit,indent=2)+"\n")
    print("NCAAF_EXPANDED_SCHEMA_AUDIT",json.dumps({"columns":sorted({c for a in schema_audit.values() for c in a["columns"]}),"categories":sorted({c for r in coverage for c in r["sourceCategories"]}),"missingMetrics":missing,"pairCounts":dict(pair_audit)}),flush=True)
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
    report={"league":"NCAAF","sourceRun":48918272574,"sourceArtifact":16592128889,"productionPromotionAllowed":False,"policy":"Observed totals only, not verified complete seasons. Exact ESPN IDs only, separate teams, category-specific additive metrics, no missing-as-zero, no inferred values, no career aggregation. Source identity and official season reconciliation still required; upstream publication rights pending.","gameFacts":len(kept),"seasonMetricTotals":len(season),"externalAthletes":len({k[3] for k in kept}),"distinctSourceGames":len({(k[0],k[1]) for k in kept}),"conflictKeys":len(conflicts),"multiTeamGameKeys":len(multi),"issues":dict(issues),"metricCounts":dict(by),"missingMetrics":missing,"coverage":coverage,"sourceAliases":aliases}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NCAAF_PLAYER_EXPANDED_OBSERVED",json.dumps({k:v for k,v in report.items() if k not in ("coverage","sourceAliases","policy")}),flush=True)
if __name__=="__main__":main()
