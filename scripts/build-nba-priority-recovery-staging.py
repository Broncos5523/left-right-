#!/usr/bin/env python3
"""Stage ESPN supplements for NBA games with no numeric historical participation."""
import collections,csv,gzip,json,pathlib
AUDIT=pathlib.Path("nba-priority-season-audit")
CROSS=pathlib.Path("nba-game-crosswalk-staging")
SRC=pathlib.Path("nba-season-stats-staging")
OUT=pathlib.Path("nba-priority-recovery-staging")
def read(p):
    with gzip.open(p,"rt",encoding="utf-8",newline="") as f:yield from csv.DictReader(f)
def write(name,header,rows):
    with gzip.open(OUT/name,"wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(header);w.writerows(rows)
def main():
    OUT.mkdir(exist_ok=True)
    a=json.loads((AUDIT/"manifest.json").read_text());c=json.loads((CROSS/"manifest.json").read_text());m=json.loads((SRC/"manifest.json").read_text())
    assert a["sourceVersion"]==c["sourceVersion"]==573 and a["sourceGameCrosswalkRun"]==48928392920 and m["league"]=="NBA" and m["sourceRun"]==48923059872
    missing={r["nbaGameId"]:r for r in read(AUDIT/"game-coverage.csv.gz") if int(r["season"]) in (2001,2022) and r["status"]=="no_numeric_participation"}
    assert len(missing)==1913
    candidates={};issues=collections.Counter()
    for r in read(CROSS/"game-crosswalk.csv.gz"):
        if r["status"]!="exact_one_to_one_candidate" or r["nbaGameId"] not in missing:continue
        old=missing[r["nbaGameId"]];e=r["espnGameId"]
        assert e not in candidates
        if (r["season"],r["sourceSeasonType"],r["nbaHomeTeam"],r["nbaAwayTeam"],r["homeScore"],r["awayScore"])!=(old["season"],"2" if old["seasonType"]=="REG" else "3",old["homeTeam"],old["awayTeam"],old["homeScore"],old["awayScore"]):
            issues["crosswalk_identity_conflict"]+=1;continue
        candidates[e]=r
    data=collections.defaultdict(list);seen=set();bad=set();pointsum=collections.Counter();teams=collections.defaultdict(set)
    metrics=sorted(m["metricCounts"]["player_box"])
    for r in read(SRC/"game-box-facts.csv.gz"):
        e=r["gameId"]
        if r["dataset"]!="player_box" or e not in candidates:continue
        x=candidates[e];t=r["teamId"];p=r["athleteId"]
        if r["season"]!=x["season"] or r["sourceSeasonType"]!=x["sourceSeasonType"] or t not in (x["espnHomeTeam"],x["espnAwayTeam"]) or not p:
            bad.add(e);issues["player_identity_conflict"]+=1;continue
        k=(e,p)
        if k in seen:
            bad.add(e);issues["duplicate_player_game"]+=1;continue
        seen.add(k)
        if not r.get("points","").isdigit():
            bad.add(e);issues["missing_player_points"]+=1;continue
        pointsum[(e,t)]+=int(r["points"]);teams[e].add(t)
        data[e].append(r)
    statuses=collections.Counter();year=collections.Counter();approved=set();counts=collections.Counter();players=set()
    def game_rows():
        for e,x in sorted(candidates.items()):
            h,v=x["espnHomeTeam"],x["espnAwayTeam"]
            status="identity_or_stat_conflict" if e in bad else "no_player_rows" if not data[e] else "missing_team" if teams[e]!={h,v} else "score_discrepancy" if (pointsum[(e,h)],pointsum[(e,v)])!=(int(x["homeScore"]),int(x["awayScore"])) else "score_reconciled_supplement"
            statuses[status]+=1;year[(x["season"],status)]+=1
            if status=="score_reconciled_supplement":approved.add(e)
            yield (x["season"],x["sourceSeasonType"],e,x["nbaGameId"],x["homeScore"],x["awayScore"],pointsum[(e,h)],pointsum[(e,v)],len(data[e]),status)
    write("supplement-game-audit.csv.gz",["season","sourceSeasonType","espnGameId","nbaGameId","homeScore","awayScore","homePlayerPoints","awayPlayerPoints","playerRows","status"],game_rows())
    def facts():
        for e in sorted(approved):
            x=candidates[e]
            for r in sorted(data[e],key=lambda r:(r["teamId"],r["athleteId"])):
                t=x["nbaHomeTeam"] if r["teamId"]==x["espnHomeTeam"] else x["nbaAwayTeam"]
                players.add(r["athleteId"]);counts["playerRows"]+=1
                counts["metricFacts"]+=sum(r.get(k,"")!="" for k in metrics)
                yield (x["season"],x["sourceSeasonType"],e,x["nbaGameId"],r["teamId"],t,r["athleteId"],*[r.get(k,"") for k in metrics],"ESPN-source-identity")
    write("score-reconciled-supplement.csv.gz",["season","sourceSeasonType","espnGameId","nbaGameId","espnTeamId","nbaTeamId","espnAthleteId",*metrics,"identityStatus"],facts())
    assert approved and counts["playerRows"]>0
    report={"sourcePriorityAuditRun":48929749729,"sourceCrosswalkRun":48928392920,"sourceESPNRun":48923217393,"targetGames":len(missing),"matchedCandidates":len(candidates),"unmatchedTargets":len(missing)-len(candidates),"approvedSupplementGames":len(approved),"remainingTargets":len(missing)-len(approved),"sourcePlayerIds":len(players),"counts":dict(counts),"statusCounts":dict(statuses),"yearCounts":{y:{s:n for (yy,s),n in year.items() if yy==y} for y in sorted({y for y,s in year})},"issues":dict(issues),"productionPromotionAllowed":False,"policy":"No numeric participation in older version 573 source; exact one-to-one crosswalk; both ESPN team player scoring totals must match recorded historical scores. No source-player ID merge. Supplements already included in ESPN normalized facts; do not add again. Score reconciliation is not proof of all other statistics, and no official completeness claim."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NBA_PRIORITY_RECOVERY",json.dumps(report),flush=True)
if __name__=="__main__":main()
