#!/usr/bin/env python3
"""Build a provenance-preserving NFL target candidate overlay and observed receiving rates."""
import collections,csv,gzip,json,pathlib
from decimal import Decimal,ROUND_HALF_UP
SRC=pathlib.Path("nfl-player-game-staging")
REC=pathlib.Path("nfl-pbp-target-recovery-staging")
OUT=pathlib.Path("nfl-reconciled-receiving-staging")
def read(p):
    with gzip.open(p,"rt",encoding="utf-8",newline="") as f:yield from csv.DictReader(f)
def number(v):
    try:d=Decimal(v)
    except Exception:return None
    return int(d) if d.is_finite() and d>=0 and d==d.to_integral_value() else None
def write(name,header,rows):
    with gzip.open(OUT/name,"wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(header);w.writerows(rows)
def main():
    OUT.mkdir(exist_ok=True)
    m=json.loads((SRC/"manifest.json").read_text());r=json.loads((REC/"manifest.json").read_text())
    assert m["counts"]["normalizedRows"]==475585 and r["sourcePlayerRun"]==48925787894
    assert r["comparisonCounts"]["recoverable_invalid_weekly_target"]==21530
    audit={}
    for z in read(REC/"target-comparison.csv.gz"):
        k=(z["gameId"],z["historicalTeam"],z["playerId"]);assert k not in audit;audit[k]=z
    totals=collections.defaultdict(lambda:[0]*10);counts=collections.Counter();years=collections.Counter();seen=set();overlays=[]
    def game_rows():
        for z in read(SRC/"player-game-facts.csv.gz"):
            g,t,p=z["gameId"],z["historicalTeam"],z["playerId"];y=int(z["season"]);st=z["seasonType"]
            k=(g,t,p);assert k not in seen;seen.add(k)
            rec,old=number(z["receptions"]),number(z["targets"]);a=audit.get(k);target=old
            audit_status=a["status"] if a else "not_compared"
            if a:
                assert (rec,old)==(number(a["weeklyReceptions"]),number(a["weeklyTargets"]))
            if audit_status=="recoverable_invalid_weekly_target":
                target=number(a["pbpTargets"])
                assert rec is not None and old is not None and rec>old and target>=rec
                assert rec==number(a["pbpReceptions"]) and Decimal(z["receiving_yards"])==Decimal(a["pbpReceivingYards"])
                status="reconstructed_observed_target"
                overlays.append((y,st,g,t,p,rec,old,target,audit_status))
            elif audit_status in ("reception_or_yard_discrepancy","target_difference_review","game_input_conflict"):
                status="conflicting_source_inputs"
            elif rec is None or target is None or rec>target:
                status="invalid_or_missing_inputs"
            elif 2003<=y<=2008 and not target:
                # A weekly 0 in the affected era cannot establish zero targets.
                status="era_target_coverage_unknown"
            elif not target:
                status="no_observed_receiving_activity"
            else:status="source_observed_target"
            counts[status]+=1;years[(y,status)]+=1
            for scope,sy,tm in (("career",0,""),("season",y,""),("team-career",0,t),("team-season",y,t)):
                v=totals[(st,scope,sy,tm,p)]
                v[0]+=1
                if status=="reconstructed_observed_target":v[1]+=1
                if status=="era_target_coverage_unknown":v[2]+=1
                if status in ("conflicting_source_inputs","invalid_or_missing_inputs"):v[3]+=1
                if rec is not None:v[4]+=rec
                if old is not None:v[5]+=old
                if status in ("reconstructed_observed_target","source_observed_target"):
                    v[6]+=rec;v[7]+=target;v[8]+=1
                if status=="reconstructed_observed_target":v[9]+=target
            if status!="no_observed_receiving_activity":
                yield (y,st,g,t,p,rec,old,target if status in ("reconstructed_observed_target","source_observed_target") else "",status,audit_status)
    write("receiving-game-coverage.csv.gz",["season","seasonType","gameId","historicalTeam","playerId","weeklyReceptions","weeklyTargets","candidateObservedTargets","coverageStatus","comparisonStatus"],game_rows())
    assert len(seen)==475585 and counts["reconstructed_observed_target"]==21530
    write("target-candidate-overlay.csv.gz",["season","seasonType","gameId","historicalTeam","playerId","receptions","originalWeeklyTargets","reconstructedObservedTargets","comparisonStatus"],overlays)
    ratecounts=collections.Counter()
    def rates():
        for key,(rows,reconstructed,unknown,invalid,recs,oldtargets,matchedrec,matchedtargets,matchedgames,reconstructedtargets) in sorted(totals.items()):
            if not matchedtargets and not recs and not invalid:continue
            status="unusable_denominator" if not matchedtargets else "partial_or_conflicting_coverage" if unknown or invalid else "reconstructed_observed_coverage" if reconstructed else "source_observed_coverage"
            ratecounts[status]+=1
            diagnostic=(Decimal(matchedrec)*100/matchedtargets).quantize(Decimal(".001"),rounding=ROUND_HALF_UP) if matchedtargets else ""
            # A reconstructed rate is still a candidate, not an official/full career rate.
            qualified=diagnostic if status in ("source_observed_coverage","reconstructed_observed_coverage") else ""
            yield (*key,qualified,diagnostic,recs,oldtargets,matchedrec,matchedtargets,matchedgames,reconstructed,reconstructedtargets,unknown,invalid,rows,status)
    write("observed-receiving-rates.csv.gz",["seasonType","scope","season","historicalTeam","playerId","coverageQualifiedCandidateCatchPct","matchedInputsCatchPctDiagnostic","weeklyReceptions","weeklyTargets","matchedReceptions","matchedObservedTargets","matchedGames","reconstructedGames","reconstructedTargets","unknownEraGames","conflictingOrInvalidGames","observedPlayerRows","coverageStatus"],rates())
    report={"sourcePlayerRun":48925787894,"sourceReconstructionRun":48931303653,"normalizedPlayerRows":len(seen),"candidateOverlayRows":len(overlays),"gameRowCoverage":dict(counts),"rateScopeCoverage":dict(ratecounts),"yearCoverage":{str(y):{s:n for (yy,s),n in years.items() if yy==y} for y in range(1999,2026)},"productionPromotionAllowed":False,"policy":"Do not overwrite original weekly targets. Candidate target counts are reconstructed from identified pass plays with exact reception and yard corroboration; unidentified receiver plays prevent a completeness claim. All unresolved source differences are flagged. Zero targets in affected 2003–2008 era are unknown rather than proven zero, including nonreceiving positions. Partial rates diagnostic only. Regular season and postseason separate. No additional game facts counted."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NFL_RECONCILED_RECEIVING",json.dumps({k:v for k,v in report.items() if k!="yearCoverage"}),flush=True)
if __name__=="__main__":main()
