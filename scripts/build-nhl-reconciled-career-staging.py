#!/usr/bin/env python3
"""Calculate observed NHL skater, goalie and team statistics from validated boxes."""
import collections,csv,gzip,hashlib,json,pathlib,re
from decimal import Decimal,ROUND_HALF_UP
import pyarrow.parquet as pq
SRC=pathlib.Path("nhl-box-history-staging")
OUT=pathlib.Path("nhl-reconciled-career-staging")
AUDIT=pathlib.Path("nhl-2020-schedule-audit")
STATUS="observed-source-coverage-not-certified"
SKATER=("goals","assists","points","plus_minus","pim","hits","power_play_goals","power_play_points","short_handed_goals","short_handed_points","shots_on_goal","blocked_shots","shifts","giveaways","takeaways","faceoff_wins","faceoff_losses")
GOALIE=("goals_against","shots_against","saves","even_strength_goals_against","even_strength_shots_against","power_play_goals_against","power_play_shots_against","shorthanded_goals_against","shorthanded_shots_against")
TEAM=("goals","shots_on_goal","pim","hits","blocked_shots","giveaways","takeaways","power_play_goals","power_play_opportunities","saves","goals_against","faceoff_wins","faceoff_losses")
CLOCKS=("toi","time_on_ice","time_on_ice_seconds","toi_seconds")
def integer(v):
    if v is None or isinstance(v,bool):return None
    s=str(v).strip()
    if not re.fullmatch(r"[+-]?\d+(?:\.0+)?",s):return None
    return int(s.split(".")[0])
def clock(v,k):
    if v is None:return None
    if k.endswith("_seconds"):
        n=integer(v);return n if n is not None and 0<=n<=7200 else None
    mat=re.fullmatch(r"(\d{1,3}):([0-5]\d)",str(v).strip())
    return int(mat[1])*60+int(mat[2]) if mat and int(mat[1])<=120 else None
def write(name,header,rows):
    with gzip.open(OUT/name,"wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(header);w.writerows(rows)
def main():
    OUT.mkdir(exist_ok=True)
    m=json.loads((SRC/"manifest.json").read_text());assert m["league"]=="NHL" and not m["gaps"] and len(m["assets"])==51
    a=json.loads((AUDIT/"manifest.json").read_text())
    assert a["sourceRun"]==48924407384 and a["fullRoundRobinPairSetConfirmed"] and not a["unresolved"]
    approved={r["gameId"]:{int(t["team_id"]) for t in r["teams"]} for r in a["candidates"]}
    assert len(approved)==12 and all(g.startswith("201903") and len(ts)==2 for g,ts in approved.items())
    assets={(a["season"],a["dataset"]):a for a in m["assets"]}
    issues=collections.Counter();counts=collections.Counter();metrics=collections.Counter();audit=[];players=set();teams=set()
    totals=collections.defaultdict(lambda:[0,0]);rates=collections.defaultdict(lambda:[0,0,0])
    def load(y,d):
        a=assets[(y,d)];p=SRC/f"{d}_{y}.parquet"
        assert hashlib.sha256(p.read_bytes()).hexdigest()==a["sha256"]
        return pq.ParquetFile(p)
    def add(keys,s):
        for key in keys:
            for k,v in s.items():
                a=totals[(*key,k)];a[0]+=v;a[1]+=1
            candidates=[]
            if {"goals","shots_on_goal"}<=s.keys() and 0<=s["goals"]<=s["shots_on_goal"]:
                candidates.append(("shootingPct",100*s["goals"],s["shots_on_goal"]))
            if {"saves","shots_against","goals_against"}<=s.keys() and s["saves"]+s["goals_against"]==s["shots_against"]:
                candidates.append(("savePct",100*s["saves"],s["shots_against"]))
            if {"goals_against","toi_seconds"}<=s.keys() and s["toi_seconds"]>0 and key[4]=="goalie":
                candidates.append(("goalsAgainstAverage",3600*s["goals_against"],s["toi_seconds"]))
            if {"power_play_goals","power_play_opportunities"}<=s.keys() and s["power_play_goals"]<=s["power_play_opportunities"]:
                candidates.append(("powerPlayPct",100*s["power_play_goals"],s["power_play_opportunities"]))
            for k,n,d in candidates:
                r=rates[(*key,k)];r[0]+=n;r[1]+=d;r[2]+=1
    def games():
        for y in range(2010,2027):
            schedule=load(y,"nhl_schedule");finals=set();gameinfo={}
            for b in schedule.iter_batches(columns=["game_id","game_type","game_state","home_score","away_score"]):
                for r in b.to_pylist():
                    g=str(integer(r["game_id"]) or "")
                    if len(g)!=10 or int(g[:4])!=y-1 or g[4:6] not in ("02","03"):continue
                    if str(r["game_state"]).upper() not in ("FINAL","OFF"):continue
                    if r["game_type"]!=("R" if g[4:6]=="02" else "P"):issues["schedule_type_conflict"]+=1;continue
                    if integer(r["home_score"]) is None or integer(r["away_score"]) is None:continue
                    finals.add(g)
            if y==2020:
                assert not (finals & approved.keys())
                finals.update(approved)
            for dataset in ("team_box","player_box"):
                pf=load(y,dataset);cols=set(pf.schema_arrow.names)
                core={"game_id","team_id"}|({"player_id","position"} if dataset=="player_box" else set())
                assert core<=cols
                observed=cols&set(TEAM if dataset=="team_box" else SKATER+GOALIE)
                clocks=cols&set(CLOCKS) if dataset=="player_box" else set()
                data={};bad=set();participants=collections.defaultdict(set)
                for b in pf.iter_batches(columns=sorted(core|observed|clocks)):
                    for r in b.to_pylist():
                        g=str(integer(r["game_id"]) or "");t=integer(r["team_id"]);p=integer(r.get("player_id"))
                        if g not in finals:issues[dataset+":not_matched_final"]+=1;continue
                        if g in approved and t not in approved[g]:
                            issues["round_robin_team_conflict"]+=1;continue
                        if not t or (dataset=="player_box" and not p):issues[dataset+":unresolved_identity"]+=1;continue
                        pos=str(r.get("position") or "").strip().upper()
                        goalie_evidence=all(integer(r.get(k)) is not None for k in ("saves","shots_against","goals_against"))
                        role="team" if dataset=="team_box" else "goalie" if pos=="G" or (not pos and goalie_evidence) else "skater" if pos in ("C","L","R","LW","RW","D","F") else ""
                        if role=="goalie" and not pos:issues["blank_position_with_goalie_fields"]+=1
                        if not role:issues["unrecognized_position"]+=1;continue
                        fields=TEAM if role=="team" else GOALIE if role=="goalie" else SKATER
                        stats={k:v for k in observed&set(fields) if (v:=integer(r[k])) is not None and (v>=0 or k=="plus_minus")}
                        if role!="team":
                            times={v for k in clocks if (v:=clock(r[k],k)) is not None}
                            if len(times)>1:issues["conflicting_ice_time"]+=1;continue
                            toi=next(iter(times)) if times else None
                            # Positive role-specific stats or verified positive TOI establish observed participation.
                            if toi==0:
                                issues["zero_ice_time_rows"]+=1;continue
                            if toi is None and not any(v!=0 for v in stats.values()):
                                issues["participation_unconfirmed"]+=1;continue
                            if toi is not None:stats["toi_seconds"]=toi
                            if not stats:continue
                            participants[(g,p)].add((t,role))
                        if not stats:continue
                        key=(g,t,p or 0,role)
                        if key in data:
                            if data[key]!=stats:bad.add(key);issues["conflicting_duplicate_rows"]+=1
                            else:issues["identical_duplicate_rows"]+=1
                        else:data[key]=stats
                for key in bad:data.pop(key,None)
                if dataset=="player_box":
                    for key in list(data):
                        if len(participants[(key[0],key[2])])!=1:
                            data.pop(key);issues["multi_team_or_role_player_game"]+=1
                bygame=collections.defaultdict(dict)
                for (g,t,p,role),s in sorted(data.items()):
                    st="REG" if g[4:6]=="02" else "POST"
                    teams.add(t);counts[role+"_game_rows"]+=1;metrics.update((role,k) for k in s)
                    if p:
                        players.add(p)
                        keys=[(st,"player-season",y,t,role,p),(st,"player-career",0,0,role,p),(st,"player-team-career",0,t,role,p)]
                    else:
                        keys=[(st,"team-season",y,t,role,0)]
                        bygame[g][t]=s
                    add(keys,s)
                    for k,v in sorted(s.items()):yield (y,st,g,t,p,role,k,v)
                for g,ts in bygame.items():
                    if len(ts)!=2:issues["team_game_not_paired"]+=1;continue
                    counts["paired_team_games"]+=1
                    st="REG" if g[4:6]=="02" else "POST"
                    for t in ts:
                        o=next(x for x in ts if x!=t)
                        add([(st,"opponent-season",y,t,"team",0)],ts[o])
                audit.append({"season":y,"dataset":dataset,"finalScheduleGames":len(finals),"normalizedRows":len(data),"sourceColumns":sorted(cols),"observedMetrics":sorted(observed),"clockColumns":sorted(clocks)})
    write("game-facts.csv.gz",["season","seasonType","gameId","teamId","playerId","role","metric","value"],games())
    print("NHL_SCHEMA_DIAGNOSTIC",json.dumps({"counts":dict(counts),"issues":dict(issues),"sampleAudits":audit[:4],"sourcePositions":{str(a["season"]):a.get("positions") for a in m["assets"] if a["dataset"]=="player_box"},"playerSchemas":{str(a["season"]):a["columns"] for a in m["assets"] if a["dataset"]=="player_box" and a["season"] in (2010,2026)}}),flush=True)
    assert counts["paired_team_games"]==21908,dict(counts)
    assert not issues["round_robin_team_conflict"]
    assert counts["skater_game_rows"]>0 and counts["goalie_game_rows"]>0 and counts["team_game_rows"]>0,dict(counts)
    fields=["seasonType","scope","season","teamId","role","playerId","metric"]
    write("observed-totals.csv.gz",fields+["total","gamesWithMetric","coverageStatus"],((*k,v[0],v[1],STATUS) for k,v in sorted(totals.items())))
    def rate_rows():
        for k,(n,d,g) in sorted(rates.items()):
            if d<=0:continue
            counts["rate_rows"]+=1
            yield (*k,(Decimal(n)/d).quantize(Decimal(".001"),rounding=ROUND_HALF_UP),g,n,d,STATUS)
    write("observed-rates.csv.gz",fields+["value","matchedGames","numerator","denominator","coverageStatus"],rate_rows())
    groups=collections.defaultdict(list)
    for (st,scope,y,t,role,p,k),(v,g) in totals.items():
        if scope in ("player-season","player-team-career") and k in ("goals","assists","points","saves","shots_on_goal","hits","blocked_shots"):groups[(st,scope,y,t,role,k)].append((p,v,g))
    def leaders():
        for key,rs in sorted(groups.items()):
            prev=None;rank=0
            for i,(p,v,g) in enumerate(sorted(rs,key=lambda x:(-x[1],x[0])),1):
                if v!=prev:rank=i;prev=v
                if rank>25:break
                counts["leaderboard_rows"]+=1;yield (*key,rank,p,v,g,STATUS)
    write("team-leaders.csv.gz",["seasonType","scope","season","teamId","role","metric","rank","playerId","total","gamesWithMetric","coverageStatus"],leaders())
    report={"league":"NHL","sourceRun":48924407384,"sourceArtifact":16593749799,"roundRobinAuditRun":48925931768,"reconciledRoundRobinGames":len(approved),"counts":dict(counts),"gameFacts":sum(metrics.values()),"playerIds":len(players),"teamIds":len(teams),"totalRows":len(totals),"leaderboardGroups":len(groups),"metricCounts":{role:{k:n for (r,k),n in metrics.items() if r==role} for role in ("skater","goalie","team")},"issues":dict(issues),"coverage":audit,"productionPromotionAllowed":False,"policy":"Final schedule match or audited 2020 postseason round-robin match required; regular season and playoffs separate. Blank position is classified as goalie only when saves, shots against and goals against are all present as numeric source fields. Player appearance requires positive time on ice or nonzero role-specific stat; zero or unknown unused goalie rows excluded. Numeric missing stays missing. No game-score assumptions or franchise merges. Save percentage is percent, calculated on matched saves/shots/goals against; GAA per 60 observed minutes. Source-period totals not certified all-time."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NHL_RECONCILED_CAREER_STATS",json.dumps({k:v for k,v in report.items() if k not in ("coverage","policy")}),flush=True)
if __name__=="__main__":main()
