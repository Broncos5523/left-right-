#!/usr/bin/env python3
"""Derive observed player career totals, school leaders and matched-input rates."""
import collections,csv,json,pathlib
from decimal import Decimal, ROUND_HALF_UP
SRC=pathlib.Path("ncaaf-espn-player-expanded-staging")
OUT=pathlib.Path("ncaaf-player-career-leaders-staging")
D=Decimal
RATES={
 "completionPct":(("passCompletions","passAttempts"),lambda v:100*v[0]/v[1],100),
 "passYardsPerAttempt":(("passYards","passAttempts"),lambda v:v[0]/v[1],None),
 "passEfficiency":(("passCompletions","passAttempts","passYards","passTD","passINT"),lambda v:(100*v[0]+D("8.4")*v[2]+330*v[3]-200*v[4])/v[1],None),
 "rushYardsPerAttempt":(("rushYards","rushAttempts"),lambda v:v[0]/v[1],None),
 "yardsPerReception":(("recYards","receptions"),lambda v:v[0]/v[1],None),
 "fieldGoalPct":(("fgMade","fgAttempts"),lambda v:100*v[0]/v[1],100),
 "extraPointPct":(("xpMade","xpAttempts"),lambda v:100*v[0]/v[1],100),
 "puntYardsPerPunt":(("puntYards","punts"),lambda v:v[0]/v[1],None),
 "kickReturnAverage":(("kickReturnYards","kickReturns"),lambda v:v[0]/v[1],None),
 "puntReturnAverage":(("puntReturnYards","puntReturns"),lambda v:v[0]/v[1],None),
}
STATUS="observed-2004-2025-not-verified-complete"
def write(name,fields,rows):
    with (OUT/name).open("w",newline="",encoding="utf-8") as f:
        w=csv.writer(f);w.writerow(fields);w.writerows(rows)
def rows(name):
    with (SRC/name).open(encoding="utf-8",newline="") as f:yield from csv.DictReader(f)
def fresh():return [D(0),0,set()]
def main():
    OUT.mkdir(exist_ok=True)
    m=json.loads((SRC/"manifest.json").read_text())
    assert m["gameFacts"]==3227257 and m["seasonMetricTotals"]==867832 and not m["missingMetrics"]
    names=collections.defaultdict(set)
    for r in rows("external-player-names.csv"):names[r["athleteId"]].add(r["sourceName"])
    career=collections.defaultdict(fresh);school=collections.defaultdict(fresh);ss=collections.defaultdict(fresh)
    last=None;seen=0
    rates=collections.defaultdict(lambda:[None,0,set()])
    issues=collections.Counter();game_count=0
    def rate_group(key,stats):
        nonlocal game_count
        if key is None:return
        game_count+=1
        y,g,t,p=key
        for metric,(required,formula,maxval) in RATES.items():
            if not all(k in stats for k in required):continue
            v=[stats[k] for k in required]
            if v[1]<0 or (maxval==100 and not D(0)<=v[0]<=v[1]):
                issues[metric+":invalid_pair"]+=1;continue
            if metric=="passEfficiency" and (v[0]<0 or v[0]>v[1] or v[3]<0 or v[4]<0 or v[3]>v[0] or v[4]>v[1]-v[0]):
                issues[metric+":invalid_passing_line"]+=1;continue
            for scope,group in [("season",(y,t,p)),("school-career",("",t,p)),("career",("","",p))]:
                k=(scope,*group,metric);a=rates[k]
                if a[0] is None:a[0]=[D(0)]*len(v)
                for i,x in enumerate(v):a[0][i]+=x
                a[1]+=1;a[2].add(y)
    current=None;stats={}
    for r in rows("player-game-facts.csv"):
        y=int(r["season"]);g=r["gameId"];t=r["teamId"];p=r["athleteId"];metric=r["metric"];v=D(r["value"])
        assert 2004<=y<=2025 and g and t and p and v.is_finite()
        key=(y,g,t,p,metric)
        assert last is None or last<key,"unsorted or duplicate facts"
        last=key;seen+=1
        if current!=key[:4]:
            rate_group(current,stats);current=key[:4];stats={}
        stats[metric]=v
        for target,k in [(career,(p,metric)),(school,(t,p,metric)),(ss,(y,t,p,metric))]:
            a=target[k];a[0]+=v;a[1]+=1;a[2].add(y)
    rate_group(current,stats)
    assert seen==m["gameFacts"]
    assert len(ss)==m["seasonMetricTotals"]
    assert all(a[1]>0 for a in career.values())
    write("player-career-observed.csv",["athleteId","metric","observedTotal","gamesWithMetric","seasonsObserved","coverageStatus"],((*k,a[0],a[1],len(a[2]),STATUS) for k,a in sorted(career.items())))
    write("school-career-observed.csv",["teamId","athleteId","metric","observedTotal","gamesWithMetric","seasonsObserved","coverageStatus"],((*k,a[0],a[1],len(a[2]),STATUS) for k,a in sorted(school.items())))
    # Competition ranking including ties, scoped exclusively to observed source coverage.
    groups=collections.defaultdict(list)
    for (t,p,m),a in school.items():groups[("school-career","",t,m)].append((p,a))
    for (y,t,p,m),a in ss.items():groups[("school-season",str(y),t,m)].append((p,a))
    def leaderrows():
        for key,entries in sorted(groups.items()):
            prev=None;rank=0
            for i,(p,a) in enumerate(sorted(entries,key=lambda x:(-x[1][0],x[0])),1):
                if a[0]!=prev:rank=i;prev=a[0]
                if rank>25:break
                yield (*key,rank,p,a[0],a[1],STATUS)
    write("school-observed-leaders.csv",["scope","season","teamId","metric","rank","athleteId","observedTotal","gamesWithMetric","coverageStatus"],leaderrows())
    count=0
    def rate_rows():
        nonlocal count
        for k,(v,n,ys) in sorted(rates.items()):
            if v[1]<=0:continue
            result=RATES[k[-1]][1](v)
            if not result.is_finite():continue
            count+=1
            yield (*k,result.quantize(D(".01"),rounding=ROUND_HALF_UP),n,v[1],len(ys),STATUS)
    write("observed-efficiency.csv",["scope","season","teamId","athleteId","metric","value","gamesWithAllInputs","denominator","seasonsObserved","coverageStatus"],rate_rows())
    write("source-player-names.csv",["athleteId","sourceName"],((p,n) for p,ns in sorted(names.items()) for n in sorted(ns)))
    assert RATES["passEfficiency"][1]([D(20),D(30),D(300),D(3),D(1)])==D(177)
    report={"league":"NCAAF","sourceRun":48919314984,"sourceArtifact":16592272626,"sourceFacts":seen,"playerCareerMetricTotals":len(career),"schoolCareerMetricTotals":len(school),"schoolSeasonMetricTotals":len(ss),"leaderboardGroups":len(groups),"efficiencyRows":count,"playerGameTeamGroups":game_count,"rateIssues":dict(issues),"athletes":len({p for p,_ in career}),"sourceTeamIds":len({t for t,p,m in school}),"productionPromotionAllowed":False,"policy":"All outputs observed partial totals through 2025, not official all-time or complete career records. No cross-provider identity joins. Efficiency calculated from matched games with all required inputs; no rate leaderboards until eligibility and season completeness verified. Counting-stat ranks are scoped to source only. Derived records are not additional acquired source facts."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NCAAF_CAREER_LEADERS",json.dumps(report),flush=True)
if __name__=="__main__":main()
