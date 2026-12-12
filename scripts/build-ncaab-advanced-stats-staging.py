#!/usr/bin/env python3
"""Observed advanced basketball metrics from matched box-score inputs."""
import collections,csv,gzip,json,pathlib
from decimal import Decimal,ROUND_HALF_UP
SRC=pathlib.Path("ncaab-season-stats-staging")
OUT=pathlib.Path("ncaab-advanced-stats-staging")
STATUS="observed-source-coverage-not-certified"
D=Decimal
FIELDS=("points","fgAttempts","fgMade","threeMade","ftAttempts","ftMade","turnovers","offRebounds","defRebounds","assists")
def read():
    with gzip.open(SRC/"game-box-facts.csv.gz","rt",encoding="utf-8",newline="") as f:yield from csv.DictReader(f)
def write(name,header,rows):
    with gzip.open(OUT/name,"wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(header)
        for r in rows:w.writerow(r)
def main():
    OUT.mkdir(exist_ok=True)
    m=json.loads((SRC/"manifest.json").read_text())
    assert m["league"]=="NCAAB" and m["counts"]["player_box_game_rows"]==2508299
    agg=collections.defaultdict(lambda:[0,0,0]);issues=collections.Counter();counts=collections.Counter();teamgames=collections.defaultdict(dict)
    # Ratios stored in integer-scaled numerator/denominator pairs to avoid floating-point drift.
    def common(keys,s):
        if {"points","fgAttempts","ftAttempts"}<=s.keys():
            add(keys,"trueShootingPct",5000*s["points"],100*s["fgAttempts"]+44*s["ftAttempts"])
        if {"turnovers","fgAttempts","ftAttempts"}<=s.keys():
            add(keys,"estimatedTurnoverPct",10000*s["turnovers"],100*s["fgAttempts"]+44*s["ftAttempts"]+100*s["turnovers"])
        if {"assists","turnovers"}<=s.keys():add(keys,"assistTurnoverRatio",s["assists"],s["turnovers"])
        if {"ftAttempts","fgAttempts"}<=s.keys():add(keys,"freeThrowAttemptRate",100*s["ftAttempts"],s["fgAttempts"])
        if {"fgMade","threeMade","fgAttempts"}<=s.keys() and 0<=s["threeMade"]<=s["fgMade"]<=s["fgAttempts"]:
            add(keys,"effectiveFgPct",100*(2*s["fgMade"]+s["threeMade"]),2*s["fgAttempts"])
    # Ratio of sums must include zero-turnover games, even when assists >0.
    # Permit zero denominators for ratios of sums; report no rate when aggregate denominator is zero.
    def add(keys,metric,num,den):
        if den<0 or num<0:issues["invalid_"+metric]+=1;return
        for key in keys:
            a=agg[(*key,metric)];a[0]+=num;a[1]+=den;a[2]+=1
    for r in read():
        y=int(r["season"]);g,t,p=r["gameId"],r["teamId"],r["athleteId"]
        s={k:int(r[k]) for k in FIELDS if r.get(k,"")!=""}
        assert all(v>=0 for v in s.values())
        counts[r["dataset"]]+=1
        if r["dataset"]=="player_box":
            common([("player-season",y,t,p),("player-career",0,"",p),("player-school-career",0,t,p)],s)
        elif r["dataset"]=="team_box":
            assert t not in teamgames[(y,g)],"duplicate team game"
            teamgames[(y,g)][t]=s
            common([("team-season",y,t,"")],s)
        else:raise ValueError(r["dataset"])
    assert counts["player_box"]==m["counts"]["player_box_game_rows"] and counts["team_box"]==m["counts"]["team_box_game_rows"]
    # College estimate per cited NCAA study: FGA - ORB + TOV + .4 FTA.
    # Average both team estimates for symmetric game possession denominator.
    def possessions10(s):
        required={"fgAttempts","offRebounds","turnovers","ftAttempts"}
        if not required<=s.keys():return None
        return 10*(s["fgAttempts"]-s["offRebounds"]+s["turnovers"])+4*s["ftAttempts"]
    paircount=0
    for (y,g),ts in teamgames.items():
        if len(ts)!=2:issues["not_two_team_game"]+=1;continue
        paircount+=1
        for t,s in ts.items():
            opp=next(x for x in ts if x!=t);o=ts[opp];keys=[("team-season",y,t,"")]
            common([("opponent-season",y,t,"")],o)
            if {"offRebounds"}<=s.keys() and {"defRebounds"}<=o.keys():
                add(keys,"offensiveReboundPct",100*s["offRebounds"],s["offRebounds"]+o["defRebounds"])
            if {"defRebounds"}<=s.keys() and {"offRebounds"}<=o.keys():
                add(keys,"defensiveReboundPct",100*s["defRebounds"],s["defRebounds"]+o["offRebounds"])
            a,b=possessions10(s),possessions10(o)
            if a is not None and b is not None and a>0 and b>0 and "points" in s and "points" in o:
                den=a+b
                add(keys,"estimatedOffRating",2000*s["points"],den)
                add(keys,"estimatedDefRating",2000*o["points"],den)
                add(keys,"estimatedPossessionsPerGame",den,20)
    # Net rating only where off/def ratings share precisely the same matched games.
    for k,a in list(agg.items()):
        if k[-1]!="estimatedOffRating":continue
        b=agg[(*k[:-1],"estimatedDefRating")]
        assert a[1:]==b[1:]
        agg[(*k[:-1],"estimatedNetRating")]=[a[0]-b[0],a[1],a[2]]
    by=collections.Counter();scope=collections.Counter()
    def output():
        for k,(n,d,g) in sorted(agg.items()):
            if d<=0:issues["undefined_aggregate_"+k[-1]]+=1;continue
            v=(D(n)/D(d)).quantize(D(".01"),rounding=ROUND_HALF_UP)
            by[k[-1]]+=1;scope[k[0]]+=1
            yield (*k,v,g,n,d,STATUS)
    write("advanced-observed.csv.gz",["scope","season","teamId","athleteId","metric","value","matchedGames","scaledNumerator","scaledDenominator","coverageStatus"],output())
    assert {"trueShootingPct","estimatedOffRating","estimatedDefRating","estimatedNetRating","offensiveReboundPct"}<=set(by)
    assert D(5000*20)/D(100*10)==100
    assert possessions10({"fgAttempts":60,"offRebounds":10,"turnovers":12,"ftAttempts":20})==700
    report={"league":"NCAAB","sourceRun":48921835552,"sourceArtifact":16593776609,"sourceRows":dict(counts),"pairedTeamGames":paircount,"advancedMetricRows":sum(by.values()),"metricRows":dict(by),"scopeRows":dict(scope),"issues":dict(issues),"productionPromotionAllowed":False,"methodology":{"trueShootingPct":"100*PTS/(2*(FGA+0.44*FTA))","estimatedTurnoverPct":"100*TOV/(FGA+0.44*FTA+TOV)","estimatedPossessions":"average of both teams' FGA-ORB+TOV+0.4*FTA","estimatedRatings":"100*points / estimated possessions; net = offense-defense","sources":["https://www.nba.com/stats/help/glossary","https://www.basketball-reference.com/about/glossary.html","https://pmc.ncbi.nlm.nih.gov/articles/PMC6234313/"]},"policy":"Matched-input ratio of sums; observed coverage only; possession estimates not actual play-by-play possessions. No player on-court ratings, pace per 40 minutes, usage or official rate rankings without required minutes and eligibility data. Derived rows are not new acquired records."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NCAAB_ADVANCED_STATS",json.dumps(report),flush=True)
if __name__=="__main__":main()
