#!/usr/bin/env python3
"""Recompute observed NBA career/season/franchise totals from pinned box scores and approved supplements."""
import collections,csv,gzip,importlib.util,json,pathlib
from decimal import Decimal,ROUND_HALF_UP
spec=importlib.util.spec_from_file_location("prior",pathlib.Path(__file__).with_name("build-nba-priority-player-identity-staging.py"))
prior=importlib.util.module_from_spec(spec);spec.loader.exec_module(prior)
AUDIT=pathlib.Path("nba-priority-season-audit")
SUP=pathlib.Path("nba-unresolved-player-identity-staging")
OUT=pathlib.Path("nba-reconciled-career-staging")
FIELDS=prior.FIELDS
FIRST={"rebounds":1951,"offRebounds":1974,"defRebounds":1974,"steals":1974,"blocks":1974,"turnovers":1978,"threeMade":1980,"threeAttempts":1980}
METRICS=list(FIELDS)
RATES={"fgPct":("fgMade","fgAttempts"),"threePct":("threeMade","threeAttempts"),"ftPct":("ftMade","ftAttempts")}
def write(name,header,rows):
    with gzip.open(OUT/name,"wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(header);w.writerows(rows)
def main():
    OUT.mkdir(exist_ok=True)
    a=json.loads((AUDIT/"manifest.json").read_text());s=json.loads((SUP/"manifest.json").read_text());o=json.loads((prior.OLD/"manifest.json").read_text())
    assert a["sourceVersion"]==s["sourceVersion"]==o["sourceVersion"]==573 and s["counts"]["corroboratedRows"]==39407 and s["counts"]["unresolvedRows"]==645
    p=prior.OLD/"source-player-download";assert prior.sha(p)==o["sourcePlayerDownloadSHA256"]
    games={z["nbaGameId"]:z for z in prior.read(AUDIT/"game-coverage.csv.gz")}
    assert len(games)==a["scheduleGames"]
    totals={};rates={};counts=collections.Counter();issues=collections.Counter();year=collections.Counter();playerids=set();teamids=set();usedgames=set();seen=set();priority_points=collections.Counter();priority_supp_games=set()
    def add(key,stats):
        v=totals.setdefault(key,[0]*(1+2*len(METRICS)));v[0]+=1
        for i,k in enumerate(METRICS):
            if stats[k] is not None:v[1+2*i]+=stats[k];v[2+2*i]+=1
        for metric,(num,den) in RATES.items():
            n,d=stats[num],stats[den]
            if n is None or d is None:continue
            if n>d:issues["invalid_shooting_pair_scope"]+=1;continue
            rr=rates.setdefault((*key,metric),[0,0,0]);rr[0]+=n;rr[1]+=d;rr[2]+=1
    def accept(g,pid,t,stats,source):
        z=games[g];y=int(z["season"]);st=z["seasonType"]
        assert st in ("REG","POST") and t in (z["homeTeam"],z["awayTeam"]) and pid
        assert (g,pid) not in seen,(g,pid)
        seen.add((g,pid));playerids.add(pid);teamids.add(t);usedgames.add(g)
        for k,first in FIRST.items():
            if y<first:stats[k]=None
        assert stats["points"] is not None
        counts[source+"_rows"]+=1;counts[source+"_facts"]+=sum(v is not None for v in stats.values());year[(y,source)]+=1
        for key in [(st,"career",0,"",pid),(st,"season",y,"",pid),(st,"franchise-career",0,t,pid),(st,"franchise-season",y,t,pid)]:add(key,stats)
        if source=="supplement":
            priority_supp_games.add(g);priority_points[(g,t)]+=stats["points"]
    rawrows=0
    for z in prior.records(p):
        rawrows+=1;g=prior.ident(z.get("gameId"))
        if g not in games or games[g]["status"]!="player_points_match_team_scores":continue
        pid,t=prior.ident(z.get("personId")),prior.ident(z.get("playerteamId"))
        if not pid or t not in (games[g]["homeTeam"],games[g]["awayTeam"]):continue
        comment=str(z.get("comment") or "").lower()
        if any(k in comment for k in ("dnp","did not play","did not dress","inactive","not with team","suspended")):continue
        stats={k:prior.number(z.get(v)) for k,v in FIELDS.items()}
        if stats["points"] is None:continue
        accept(g,pid,t,stats,"base")
    assert rawrows==o["sourcePlayerRows"]
    unresolved=collections.Counter();unresolved_ids=set();unresolved_games=set()
    for z in prior.read(SUP/"identity-reconciled-supplements.csv.gz"):
        g=z["nbaGameId"];old=games[g];t=z["nbaTeamId"]
        assert old["status"]=="no_numeric_participation" and old["season"]==z["season"] and ("2" if old["seasonType"]=="REG" else "3")==z["sourceSeasonType"]
        stats={k:prior.number(z.get(k)) for k in METRICS}
        if z["identityStatus"]!="corroborated_candidate":
            unresolved_ids.add(z["espnAthleteId"]);unresolved_games.add(g);unresolved["rows"]+=1;unresolved["facts"]+=sum(v is not None for v in stats.values())
            continue
        accept(g,z["nbaPersonIdCandidate"],t,stats,"supplement")
    assert counts["supplement_rows"]==39407 and unresolved["rows"]==645 and len(unresolved_ids)==60
    assert len(priority_supp_games|unresolved_games)==1913
    # Confirm all recovered game scores when unresolved player points are included separately.
    for z in prior.read(SUP/"identity-reconciled-supplements.csv.gz"):
        if z["identityStatus"]=="unresolved_identity":priority_points[(z["nbaGameId"],z["nbaTeamId"])]+=int(z["points"])
    for g in priority_supp_games|unresolved_games:
        z=games[g];assert priority_points[(g,z["homeTeam"])]==int(z["homeScore"]) and priority_points[(g,z["awayTeam"])]==int(z["awayScore"])
    header=["seasonType","scope","season","sourceNbaTeamId","sourceNbaPersonId","metric"]
    def totalrows():
        for key,v in sorted(totals.items()):
            counts["aggregateRows"]+=1;yield (*key,"gamesPlayed",v[0],v[0],v[0],"observed-partial-archive")
            for i,k in enumerate(METRICS):
                n=v[2+2*i]
                if n:
                    counts["aggregateRows"]+=1;yield (*key,k,v[1+2*i],n,v[0],"observed-partial-archive")
    write("observed-totals.csv.gz",header+["observedTotal","gamesWithMetric","observedPlayerGames","coverageStatus"],totalrows())
    def raterows():
        for key,(n,d,gp) in sorted(rates.items()):
            if d:
                counts["rateRows"]+=1;yield (*key,(Decimal(n)*100/d).quantize(Decimal(".01"),rounding=ROUND_HALF_UP),n,d,gp,"observed-partial-archive")
    write("observed-rates.csv.gz",header+["valuePct","numerator","denominator","matchedGames","coverageStatus"],raterows())
    leader_metrics={"points","rebounds","assists","steals","blocks","threeMade"}
    leaders=collections.defaultdict(list)
    for (st,scope,y,t,pid),v in totals.items():
        if scope not in ("career","franchise-career","franchise-season"):continue
        for i,k in enumerate(METRICS):
            if k in leader_metrics and v[2+2*i] and v[1+2*i]>0:leaders[(st,scope,y,t,k)].append((pid,v[1+2*i],v[2+2*i]))
    def rankrows():
        for key,rs in sorted(leaders.items()):
            prev=None;rank=0
            for i,(pid,v,n) in enumerate(sorted(rs,key=lambda x:(-x[1],x[0])),1):
                if v!=prev:rank=i;prev=v
                if rank>25:break
                counts["leaderRows"]+=1;yield (*key,rank,pid,v,n,"observed-partial-archive")
    write("observed-leaders.csv.gz",["seasonType","scope","season","sourceNbaTeamId","metric","rank","sourceNbaPersonId","observedTotal","gamesWithMetric","coverageStatus"],rankrows())
    report={"sourceVersion":573,"sourceAuditRun":48929749729,"sourceIdentityRun":48930822776,"sourceScheduleGames":len(games),"gamesWithIncludedPlayerRows":len(usedgames),"sourceNbaPersonIds":len(playerids),"sourceNbaTeamIds":len(teamids),"recoveredGameScoreChecks":len(priority_supp_games|unresolved_games),"unresolvedSourcePlayerIds":len(unresolved_ids),"unresolvedGames":len(unresolved_games),"unresolved":dict(unresolved),"counts":dict(counts),"issues":dict(issues),"leaderboardGroups":len(leaders),"yearRows":{str(y):{s:n for (yy,s),n in year.items() if yy==y} for y in sorted({y for y,s in year})},"productionPromotionAllowed":False,"policy":"Rebuild from score-reconciled original games of pinned version 573 plus corroborated recovered source identities only. Exclude original games with missing or conflicting scoring; unresolved supplements retained separately. Era-unrecorded fields omitted; count observed games with each metric. Regular and postseason separate; source NBA team IDs used, not certified canonical franchise identities. Top 25 counting ranks with ties, not official all-time rankings. Derived overlapping facts are not additions to the global count."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NBA_RECONCILED_CAREER",json.dumps({k:v for k,v in report.items() if k!="yearRows"}),flush=True)
if __name__=="__main__":main()
