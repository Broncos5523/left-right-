#!/usr/bin/env python3
"""Identify original NBA shooting discrepancies without changing historical facts."""
import collections,csv,gzip,importlib.util,json,pathlib
spec=importlib.util.spec_from_file_location("prior",pathlib.Path(__file__).with_name("build-nba-priority-player-identity-staging.py"))
prior=importlib.util.module_from_spec(spec);spec.loader.exec_module(prior)
AUDIT=pathlib.Path("nba-priority-season-audit")
SUP=pathlib.Path("nba-unresolved-player-identity-staging")
OUT=pathlib.Path("nba-shooting-input-audit")
PAIRS={"fieldGoals":("fgMade","fgAttempts"),"threePointers":("threeMade","threeAttempts"),"freeThrows":("ftMade","ftAttempts")}
def write(name,header,rows):
    with gzip.open(OUT/name,"wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(header);w.writerows(rows)
def main():
    OUT.mkdir(exist_ok=True)
    a=json.loads((AUDIT/"manifest.json").read_text());o=json.loads((prior.OLD/"manifest.json").read_text());s=json.loads((SUP/"manifest.json").read_text())
    assert a["sourceVersion"]==o["sourceVersion"]==s["sourceVersion"]==573
    p=prior.OLD/"source-player-download";assert prior.sha(p)==o["sourcePlayerDownloadSHA256"]
    games={z["nbaGameId"]:z for z in prior.read(AUDIT/"game-coverage.csv.gz")}
    byyear=collections.Counter();counts=collections.Counter();seen=set();affected=set();gameids=set();issues=[]
    def inspect(g,pid,t,values,source):
        z=games[g];y=int(z["season"]);st=z["seasonType"]
        assert (g,pid) not in seen;seen.add((g,pid))
        if y<1980:values["threeMade"]=values["threeAttempts"]=None
        for metric,(n,d) in PAIRS.items():
            made,attempts=values[n],values[d]
            status="unrecorded_or_missing" if made is None or attempts is None else "made_exceeds_attempts" if made>attempts else "valid_observed_pair"
            byyear[(y,source,metric,status)]+=1;counts[(source,metric,status)]+=1
            if status=="made_exceeds_attempts":
                affected.add((g,pid));gameids.add(g)
                issues.append((y,st,g,t,pid,source,metric,made,attempts,values["points"],status))
        fg,ft,three,pts=(values[k] for k in ("fgMade","ftMade","threeMade","points"))
        if fg is not None and ft is not None and pts is not None and (y<1980 or three is not None):
            expected=2*fg+ft+(three or 0)
            status="matches" if expected==pts else "different"
            byyear[(y,source,"pointsIdentity",status)]+=1;counts[(source,"pointsIdentity",status)]+=1
    rawrows=0
    for z in prior.records(p):
        rawrows+=1;g=prior.ident(z.get("gameId"))
        if g not in games or games[g]["status"]!="player_points_match_team_scores":continue
        pid,t=prior.ident(z.get("personId")),prior.ident(z.get("playerteamId"))
        if not pid or t not in (games[g]["homeTeam"],games[g]["awayTeam"]):continue
        comment=str(z.get("comment") or "").lower()
        if any(k in comment for k in ("dnp","did not play","did not dress","inactive","not with team","suspended")):continue
        values={k:prior.number(z.get(v)) for k,v in prior.FIELDS.items()}
        if values["points"] is None:continue
        inspect(g,pid,t,values,"base")
    assert rawrows==o["sourcePlayerRows"]
    for z in prior.read(SUP/"identity-reconciled-supplements.csv.gz"):
        if z["identityStatus"]!="corroborated_candidate":continue
        inspect(z["nbaGameId"],z["nbaPersonIdCandidate"],z["nbaTeamId"],{k:prior.number(z.get(k)) for k in prior.FIELDS},"supplement")
    assert len(seen)==1466245
    assert len(issues)*4==190728,(len(issues),counts)
    write("invalid-shooting-pairs.csv.gz",["season","seasonType","nbaGameId","nbaTeamId","nbaPersonId","source","metric","made","attempted","points","status"],issues)
    write("year-coverage.csv.gz",["season","source","metric","status","rows"],((*k,v) for k,v in sorted(byyear.items())))
    report={"sourceVersion":573,"sourceCareerRun":48930988110,"observedPlayerGames":len(seen),"invalidOriginalShootingPairs":len(issues),"affectedPlayerGames":len(affected),"affectedGames":len(gameids),"counts":{"|".join(k):v for k,v in sorted(counts.items())},"invalidPairsByYear":{str(y):sum(v for (yy,src,metric,status),v in byyear.items() if yy==y and status=="made_exceeds_attempts") for y in sorted({y for y,src,metric,status in byyear if status=="made_exceeds_attempts"})},"productionPromotionAllowed":False,"policy":"Count original invalid pairs once, not repeated across four aggregate scopes. Historical era masks preserved. Points identity is a diagnostic only; no inference of field goal attempts or other missing values. No alteration of original source facts."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NBA_SHOOTING_INPUT_AUDIT",json.dumps(report),flush=True)
if __name__=="__main__":main()
