#!/usr/bin/env python3
"""Audit NFL receiving targets and produce explicitly coverage-qualified catch rates."""
import collections,csv,gzip,hashlib,json,pathlib
from decimal import Decimal,ROUND_HALF_UP
SRC=pathlib.Path("nfl-player-game-staging")
OUT=pathlib.Path("nfl-receiving-rate-audit")
def read(p):
    with gzip.open(p,"rt",encoding="utf-8",newline="") as f:yield from csv.DictReader(f)
def num(v):
    try:d=Decimal(v)
    except Exception:return None
    return int(d) if d.is_finite() and d>=0 and d==d.to_integral_value() else None
def write(name,header,rows):
    with gzip.open(OUT/name,"wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(header);w.writerows(rows)
def main():
    OUT.mkdir(exist_ok=True)
    m=json.loads((SRC/"manifest.json").read_text());assert m["identityAuditRun"]==48924330527 and m["counts"]["normalizedRows"]==475585
    byyear=collections.Counter();counts=collections.Counter();totals=collections.defaultdict(lambda:[0]*7);bad=[];seen=set()
    for r in read(SRC/"player-game-facts.csv.gz"):
        y=int(r["season"]);st=r["seasonType"];g=r["gameId"];t=r["historicalTeam"];p=r["playerId"]
        key=(g,p);assert key not in seen;seen.add(key)
        rec,targets=num(r.get("receptions","")),num(r.get("targets",""))
        status="missing_input" if rec is None or targets is None else "zero_targets_with_receptions" if targets==0 and rec>0 else "receptions_exceed_targets" if rec>targets else "no_receiving_activity" if rec==targets==0 else "valid_targeted_game"
        counts[status]+=1;byyear[(y,status)]+=1
        if status in ("zero_targets_with_receptions","receptions_exceed_targets","missing_input"):
            bad.append((y,st,g,t,p,rec,targets,status))
        if status=="no_receiving_activity":continue
        for k in ((st,"player-career",0,"",p),(st,"player-season",y,"",p),(st,"player-team-career",0,t,p),(st,"player-team-season",y,t,p)):
            v=totals[k];v[0]+=1
            if rec is not None:v[1]+=rec
            if targets is not None:v[2]+=targets
            if status=="valid_targeted_game":v[3]+=rec;v[4]+=targets;v[5]+=1
            else:v[6]+=1
    assert len(seen)==m["counts"]["normalizedRows"]
    assert (counts["zero_targets_with_receptions"]+counts["receptions_exceed_targets"])*3==m["issues"]["invalid_catchPct"]
    result=collections.Counter()
    def rates():
        for k,(gp,rec,tgt,validrec,validtgt,validgp,badgp) in sorted(totals.items()):
            assert gp==validgp+badgp
            status="complete_observed_target_inputs" if not badgp and validtgt else "partial_invalid_or_missing_inputs" if validtgt else "no_usable_denominator"
            result[status]+=1
            # Do not publish a full-scope rate from a selectively filtered numerator/denominator.
            rate=(Decimal(validrec)*100/validtgt).quantize(Decimal(".001"),rounding=ROUND_HALF_UP) if status=="complete_observed_target_inputs" else ""
            diagnostic=(Decimal(validrec)*100/validtgt).quantize(Decimal(".001"),rounding=ROUND_HALF_UP) if validtgt else ""
            yield (*k,rate,diagnostic,rec,tgt,validrec,validtgt,gp,validgp,badgp,status)
    write("catch-rate-coverage.csv.gz",["seasonType","scope","season","historicalTeam","playerId","coverageQualifiedCatchPct","validSubsetCatchPctDiagnostic","observedReceptions","observedTargets","matchedReceptions","matchedTargets","receivingOrUnknownGames","validTargetGames","invalidOrMissingGames","coverageStatus"],rates())
    write("invalid-receiving-games.csv.gz",["season","seasonType","gameId","historicalTeam","playerId","receptions","targets","status"],bad)
    report={"sourceRun":48925787894,"normalizedPlayerRows":len(seen),"sourceRowClassifications":dict(counts),"rateScopeClassifications":dict(result),"yearCounts":{str(y):{s:n for (yy,s),n in byyear.items() if yy==y} for y in sorted({y for y,s in byyear})},"productionPromotionAllowed":False,"policy":"Receptions / targets per nflverse definitions. Missing or impossible target data not replaced with zero or inferred targets. No full-scope rate when any observed receiving/unknown game has invalid or missing inputs; valid-subset ratio diagnostic only. Counts are per original player-game, not repeated across career scopes. No claim of historical participation completeness. Next reconcile source play-by-play before replacing counting fields."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NFL_RECEIVING_RATE_AUDIT",json.dumps(report),flush=True)
if __name__=="__main__":main()
