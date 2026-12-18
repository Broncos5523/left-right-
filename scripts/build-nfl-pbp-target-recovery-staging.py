#!/usr/bin/env python3
"""Reconstruct observed NFL receiving target counts from published play-by-play."""
import collections,csv,gzip,hashlib,json,pathlib,re,urllib.request,urllib.robotparser
import pyarrow.parquet as pq
SRC=pathlib.Path("nfl-player-game-staging")
AUD=pathlib.Path("nfl-team-identity-audit")
OUT=pathlib.Path("nfl-pbp-target-recovery-staging")
UA="ManCaveSportsBookHistoryAudit/1.0"
YEARS=range(2002,2010)
def read(p):
    with gzip.open(p,"rt",encoding="utf-8",newline="") as f:yield from csv.DictReader(f)
def write(name,header,rows):
    with gzip.open(OUT/name,"wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(header);w.writerows(rows)
def main():
    OUT.mkdir(exist_ok=True)
    m=json.loads((SRC/"manifest.json").read_text());assert m["identityAuditRun"]==48924330527
    aliases=collections.defaultdict(set)
    with (AUD/"matched-identity-rows.csv").open(newline="") as f:
        for r in csv.DictReader(f):
            aliases[(r["gameId"],r["sourceTeam"])].add(r["scheduleTeam"])
            aliases[(r["gameId"],r["scheduleTeam"])].add(r["scheduleTeam"])
    weekly={}
    for r in read(SRC/"player-game-facts.csv.gz"):
        if int(r["season"]) not in YEARS:continue
        key=(r["gameId"],r["historicalTeam"],r["playerId"]);assert key not in weekly
        weekly[key]=r
    robot=urllib.robotparser.RobotFileParser()
    with urllib.request.urlopen(urllib.request.Request("https://github.com/robots.txt",headers={"User-Agent":UA}),timeout=30) as f:robot.parse(f.read().decode().splitlines())
    assets=[];stats=collections.defaultdict(lambda:[0,0,0]);issues=collections.Counter();byyear=collections.Counter();seen=set();badgames=set()
    for y in YEARS:
        url=f"https://github.com/nflverse/nflverse-data/releases/download/pbp/play_by_play_{y}.parquet"
        assert robot.can_fetch(UA,url)
        p=OUT/f"play_by_play_{y}.parquet";h=hashlib.sha256();size=0
        with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":UA}),timeout=180) as f,p.open("wb") as out:
            while b:=f.read(1024*1024):
                size+=len(b);assert size<=200_000_000;h.update(b);out.write(b)
        pf=pq.ParquetFile(p);fields=["season","game_id","play_id","posteam","receiver_player_id","pass_attempt","complete_pass","two_point_attempt","play_type","sack","receiving_yards"]
        assert set(fields)<=set(pf.schema_arrow.names),sorted(set(fields)-set(pf.schema_arrow.names))
        for batch in pf.iter_batches(columns=fields):
            for r in batch.to_pylist():
                assert int(r["season"])==y
                if r["pass_attempt"]!=1 or r["play_type"]!="pass" or r["two_point_attempt"]==1 or r["sack"]==1:continue
                g=r["game_id"];pid=r["receiver_player_id"]
                if not pid:
                    issues["pass_without_receiver_id"]+=1;continue
                if not re.fullmatch(r"\d{2}-\d+",str(pid)):issues["invalid_receiver_id"]+=1;continue
                ts=aliases[(g,r["posteam"])]
                if len(ts)!=1:issues["unmapped_team"]+=1;badgames.add(g);continue
                k=(g,r["play_id"])
                if k in seen:issues["duplicate_target_play"]+=1;badgames.add(g);continue
                seen.add(k)
                a=stats[(g,next(iter(ts)),pid)];a[0]+=1
                if r["complete_pass"]==1:
                    a[1]+=1
                    if r["receiving_yards"] is None:badgames.add(g);issues["missing_completed_yards"]+=1
                    else:a[2]+=int(r["receiving_yards"])
        assets.append({"season":y,"url":url,"sha256":h.hexdigest(),"bytes":size,"rows":pf.metadata.num_rows})
    counts=collections.Counter()
    def audit():
        for k in sorted(set(weekly)|set(stats)):
            g,t,p=k;y=int(g[:4]);w=weekly.get(k);target,rec,yd=stats.get(k,(0,0,0))
            if not w:status="pbp_only_player_game";wr=wt=wy=None
            else:
                wr,wt,wy=(int(w[x]) if w[x]!="" else None for x in ("receptions","targets","receiving_yards"))
                if not target and not wr and not wt:continue
                status="game_input_conflict" if g in badgames else "reception_or_yard_discrepancy" if (rec,yd)!=(wr,wy) else "observed_target_agreement" if target==wt else "recoverable_invalid_weekly_target" if wr is not None and wt is not None and wr>wt and target>=wr else "target_difference_review"
            counts[status]+=1;byyear[(y,status)]+=1
            yield (y,g,t,p,wr,wt,wy,rec,target,yd,status)
    write("target-comparison.csv.gz",["season","gameId","historicalTeam","playerId","weeklyReceptions","weeklyTargets","weeklyReceivingYards","pbpReceptions","pbpTargets","pbpReceivingYards","status"],audit())
    assert counts["observed_target_agreement"]>0
    report={"sourcePlayerRun":48925787894,"sourceIdentityRun":48924330527,"assets":assets,"weeklyRows":len(weekly),"pbpPlayerGameTargetGroups":len(stats),"targetPlayKeys":len(seen),"comparisonCounts":dict(counts),"issues":dict(issues),"yearCounts":{str(y):{s:n for (yy,s),n in byyear.items() if yy==y} for y in YEARS},"productionPromotionAllowed":False,"policy":"Observed targets reconstructed from identified receiver on a valid pass play, excluding sacks and two-point attempts. Require exact game/team/player ID, matching weekly receptions and receiving yards before classifying impossible weekly targets as recoverable candidates. Unknown receiver plays may be throwaways or missing IDs; no claim of complete target coverage. Valid-target differences retained for review. Control seasons 2002 and 2009. Raw play-by-play source rows not added to normalized game-stat totals."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NFL_PBP_TARGET_RECOVERY",json.dumps({k:v for k,v in report.items() if k!="assets"}),flush=True)
if __name__=="__main__":main()
