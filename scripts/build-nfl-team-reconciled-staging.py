#!/usr/bin/env python3
"""Stage NFL weekly team box scores and derive observed team/opponent season totals."""
import collections,csv,gzip,hashlib,json,math,pathlib,re,urllib.request,urllib.robotparser
from decimal import Decimal
import pyarrow.parquet as pq
SRC=pathlib.Path("nfl-team-game-staging")
AUDIT=pathlib.Path("nfl-team-identity-audit")
OUT=pathlib.Path("nfl-team-reconciled-staging")
BASE="https://github.com/nflverse/nflverse-data/releases/download/stats_team/"
UA="ManCaveSportsBookHistoryAudit/1.0"
# Counting statistics only; no aggregating EPA, rates, averages or fantasy points.
FIELDS=("completions","attempts","passing_yards","passing_tds","passing_interceptions","interceptions","passing_first_downs","sacks_suffered","sack_yards_lost","carries","rushing_yards","rushing_tds","rushing_first_downs","receptions","targets","receiving_yards","receiving_tds","receiving_first_downs","sack_fumbles","sack_fumbles_lost","rushing_fumbles","rushing_fumbles_lost","receiving_fumbles","receiving_fumbles_lost","def_tackles_solo","def_tackles_with_assist","def_tackle_assists","def_sacks","def_interceptions","def_pass_defended","def_fumbles_forced","fg_made","fg_att","pat_made","pat_att","penalties","penalty_yards")
SIGNED={"passing_yards","rushing_yards","receiving_yards","sack_yards_lost"}
def val(v,k):
    if v is None or isinstance(v,bool):return None
    try:d=Decimal(str(v))
    except Exception:return None
    if not d.is_finite() or (d<0 and k not in SIGNED):return None
    if k=="def_sacks":
        if d*2!=(d*2).to_integral_value():return None
    elif d!=d.to_integral_value():return None
    return d
def main():
    OUT.mkdir(exist_ok=True)
    m=json.loads((SRC/"manifest.json").read_text());a=json.loads((AUDIT/"manifest.json").read_text())
    assert not m["gaps"] and a["sourceRun"]==48924072213
    assert hashlib.sha256((AUDIT/"schedule.csv").read_bytes()).hexdigest()==a["scheduleSHA256"]
    identities={}
    with (AUDIT/"matched-identity-rows.csv").open(newline="") as f:
        for r in csv.DictReader(f):
            key=(int(r["season"]),r["seasonType"],r["gameId"],r["sourceTeam"],r["sourceOpponent"])
            assert key not in identities
            assert r["matchMethod"] in ("exact_schedule_match","documented_alias_match")
            identities[key]=r["scheduleTeam"],r["scheduleOpponent"],r["matchMethod"]
    assert len(identities)==a["counts"]["exact_schedule_match"]+a["counts"]["documented_alias_match"]
    used=set();source_codes=set();mapping=collections.Counter()
    assets=[];gaps=[];issues=collections.Counter();facts={};bad=set();game_teams=collections.defaultdict(set);metadata=collections.defaultdict(set)
    for y in range(1999,2026):
        asset=next(a for a in m["assets"] if a["season"]==y)
        url=asset["source"];p=SRC/f"stats_team_week_{y}.parquet"
        try:
            digest=hashlib.sha256(p.read_bytes()).hexdigest();size=p.stat().st_size
            assert digest==asset["sha256"] and size==asset["bytes"]
            pf=pq.ParquetFile(p);cols=set(pf.schema_arrow.names)
            core={"season","season_type","week","team","opponent_team","game_id"}
            assert core<=cols,sorted(core-cols)
            metrics=sorted(cols&set(FIELDS))
            assert {"passing_yards","rushing_yards","attempts","carries"}<=set(metrics),metrics
            n=0;games=set();teams=set();cnt=collections.Counter()
            for batch in pf.iter_batches(columns=sorted(core|set(metrics))):
                for r in batch.to_pylist():
                    assert int(r["season"])==y
                    st=str(r["season_type"]);g=str(r["game_id"] or "");t=str(r["team"] or "");o=str(r["opponent_team"] or "")
                    ik=(y,st,g,t,o)
                    if ik not in identities:
                        issues["unmatched_source_rows"]+=1;continue
                    assert ik not in used
                    used.add(ik);source_codes.add(t)
                    ht,ho,method=identities[ik]
                    mapping[(y,t,ht,method)]+=1
                    t,o=ht,ho
                    assert t!=o and {t,o}==set(g.split("_")[2:])
                    n+=1;games.add(g);teams.add(t);game_teams[(y,g)].add(t);metadata[(y,g)].add(st)
                    for k in metrics:
                        if r[k] is None:continue
                        v=val(r[k],k);key=(y,st,g,t,k)
                        if v is None:bad.add(key);issues["invalid_value"]+=1;continue
                        if key in facts and facts[key]!=v:bad.add(key);issues["conflicting_duplicates"]+=1
                        elif key in facts:issues["identical_duplicates"]+=1
                        else:facts[key]=v;cnt[k]+=1
            assert n>0 and games
            assets.append({"season":y,"source":url,"sha256":digest,"bytes":size,"rows":pf.metadata.num_rows,"identifiedTeamRows":n,"sourceGames":len(games),"teams":len(teams),"columns":sorted(cols),"metricCountsBeforeQuarantine":dict(cnt)})
        except Exception as e:
            gaps.append({"season":y,"error":repr(e)})
    assert not gaps,gaps
    assert used==set(identities)
    assert len(used)+issues["unmatched_source_rows"]==m["rawRows"]
    for k in bad:facts.pop(k,None)
    facts={k:v for k,v in facts.items() if len(metadata[(k[0],k[2])])==1}
    bygame=collections.defaultdict(dict)
    for (y,st,g,t,k),v in facts.items():bygame[(y,st,g,t)][k]=v
    totals=collections.defaultdict(lambda:[Decimal(0),0])
    def add(y,st,t,side,stats):
        for k,v in stats.items():
            a=totals[(y,st,t,side,k)];a[0]+=v;a[1]+=1
    paired=set()
    for (y,st,g,t),stats in bygame.items():
        add(y,st,t,"team",stats)
        ts=game_teams[(y,g)]
        if len(ts)==2:
            opp=next(v for v in ts if v!=t)
            if (y,st,g,opp) in bygame:
                paired.add((y,g));add(y,st,t,"opponent",bygame[(y,st,g,opp)])
    def write(name,header,rows):
        with gzip.open(OUT/name,"wt",encoding="utf-8",newline="") as f:
            w=csv.writer(f);w.writerow(header);w.writerows(rows)
    write("team-game-facts.csv.gz",["season","seasonType","gameId","team","metric","value"],((*k,v) for k,v in sorted(facts.items())))
    write("team-season-observed.csv.gz",["season","seasonType","team","side","metric","observedTotal","gamesWithMetric","coverageStatus"],((*k,v[0],v[1],"observed-not-certified") for k,v in sorted(totals.items())))
    write("quarantined-team-facts.csv.gz",["season","seasonType","gameId","team","metric"],sorted(bad))
    write("source-team-crosswalk.csv.gz",["season","sourceTeam","scheduleTeam","matchMethod","rows"],((*k,v) for k,v in sorted(mapping.items())))
    by=collections.Counter(k[-1] for k in facts)
    report={"league":"NFL","source":"nflverse weekly team stats","sourceRun":48924072213,"identityAuditRun":48924330527,"matchedRows":len(used),"rawSourceTeamCodes":len(source_codes),"assets":assets,"gaps":gaps,"rawRows":sum(a["rows"] for a in assets),"gameFacts":len(facts),"seasonTotals":len(totals),"pairedGames":len(paired),"sourceGames":len({(k[0],k[2]) for k in facts}),"sourceTeamCodes":len({k[3] for k in facts}),"metricCounts":dict(by),"issues":dict(issues),"classificationConflicts":sum(len(v)>1 for v in metadata.values()),"productionPromotionAllowed":False,"policy":"Regular and postseason separate; explicit source game ID and schedule-confirmed historical team identity checked; source codes preserved in crosswalk; no historical franchise merge or missing-as-zero. Raw source retained. Matches use same-provider schedule, not independent official certification. Alternative interception fields kept separate, not added together. Derived totals are observed only; upstream rights review required."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NFL_TEAM_RECONCILED",json.dumps({k:v for k,v in report.items() if k not in ("assets","policy")}),flush=True)
    assert not gaps,gaps
if __name__=="__main__":main()
