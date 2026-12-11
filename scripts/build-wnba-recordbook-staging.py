#!/usr/bin/env python3
"""Compute provisional WNBA record-book totals, tracking coverage and provider IDs."""
import collections,json,pathlib
ROOT=pathlib.Path("wnba-unified-staging")
CROSS=pathlib.Path("wnba-player-crosswalk")
OUT=pathlib.Path("wnba-recordbook-staging")
METRICS="min pts reb oreb dreb ast stl blk tov pf fgm fga fg3m fg3a ftm fta plus_minus".split()
def read(p):return json.loads(p.read_text())
def put(p,d):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(d,ensure_ascii=False,separators=(",",":"))+"\n")
def bucket():
    return {"games":0,"totals":collections.Counter(),"observed":collections.Counter(),"providers":collections.Counter(),"names":collections.Counter()}
def add(b,p,provider):
    b["games"]+=1;b["providers"][provider]+=1
    if p.get("name"):b["names"][p["name"]]+=1
    for k in METRICS:
        v=p["stats"].get(k)
        if type(v) is int:
            b["totals"][k]+=v;b["observed"][k]+=1
def export(key,b):
    return {"key":list(key),"gamesWithSelectedRows":b["games"],"names":[n for n,c in b["names"].most_common()],"providers":dict(b["providers"]),"stats":{k:{"observedSum":b["totals"][k] if b["observed"][k] else None,"observedGames":b["observed"][k],"missingGames":b["games"]-b["observed"][k]} for k in METRICS}}
def write_buckets(path,values):
    put(path,[export(k,b) for k,b in sorted(values.items())])
def main():
    links={str(r["espnPlayerId"]):str(r["wnbaStatsPlayerId"]) for r in read(CROSS/"player-crosswalk.json") if r["status"]in ("repeated_game_stat_match","official_profile_game_match","reviewed_collision_primary")}
    assert len(links)==len(set(links.values()))
    career=collections.defaultdict(bucket);season=collections.defaultdict(bucket)
    source_career=collections.defaultdict(bucket);source_season=collections.defaultdict(bucket)
    unresolved=collections.defaultdict(bucket);unresolved_season=collections.defaultdict(bucket)
    team_season=collections.defaultdict(bucket);team_career=collections.defaultdict(bucket)
    totals=collections.Counter();coverage=[]
    seen=set();source_seen=set()
    for y in range(1997,2027):
        data=read(ROOT/"seasons"/f"{y}.json")
        counts=collections.Counter()
        source_games=[]
        for g in data["existingSpine"]:
            counts["existingGames"]+=1
            phase=g["phase"];provider=g["playerProvider"]
            if provider=="wnba_stats":
                source_games.append({"sourceGameId":g["wnbaStatsGameId"],"phase":phase,"players":g["players"]})
            if not provider:
                counts["gamesMissingSelectedPlayers"]+=1
            for p in g["players"]:
                raw=str(p["playerId"] if provider=="wnba_stats" else p["id"])
                pid=raw if provider=="wnba_stats" else links.get(raw)
                ident=("wnba_stats:"+pid) if pid else ("espn:"+raw)
                grain=(g["gameId"],ident)
                assert grain not in seen,grain
                seen.add(grain);counts["selectedRows"]+=1
                if pid:
                    add(career[(ident,phase)],p,provider)
                    add(season[(ident,str(y),phase)],p,provider)
                    counts["canonicalRows"]+=1
                else:
                    add(unresolved[(ident,phase)],p,provider)
                    add(unresolved_season[(ident,str(y),phase)],p,provider)
                    counts["unresolvedRows"]+=1
            # Only final-score and directly recorded ESPN team statistics here.
            for side in ("home","away"):
                t=g["espnTeams"];tid=str(t[side+"Id"])
                st=dict((g.get("espnTeamStats") or {}).get(tid) or {})
                st["pts"]=t[side+"Score"]
                row={"name":t[side],"stats":st}
                add(team_season[(tid,str(y),phase)],row,"espn")
                add(team_career[(tid,phase)],row,"espn")
                counts["teamGameRows"]+=1
        for c in data["unmatchedCandidates"]:
            g=c["sourceGame"]
            counts["unmatchedCandidates"]+=1
            if not g["issues"] and len(g["teams"])==2 and g["players"]:
                source_games.append(g)
                counts["unmatchedPassingCurrentChecks"]+=1
        # Separate exploratory source-only totals. Do not include these in canonical spine totals.
        for g in source_games:
            for p in g["players"]:
                pid=str(p["playerId"]);grain=(str(g["sourceGameId"]),pid)
                assert grain not in source_seen,grain
                source_seen.add(grain)
                add(source_career[("wnba_stats:"+pid,g["phase"])],p,"wnba_stats")
                add(source_season[("wnba_stats:"+pid,str(y),g["phase"])],p,"wnba_stats")
                counts["exploratorySourceRows"]+=1
        totals.update(counts);coverage.append({"year":y,**counts})
    assert totals["canonicalRows"]+totals["unresolvedRows"]==totals["selectedRows"]==len(seen)
    assert totals["exploratorySourceRows"]==len(source_seen)
    assert sum(b["games"] for b in career.values())==totals["canonicalRows"]
    assert sum(b["games"] for b in season.values())==totals["canonicalRows"]
    assert sum(b["games"] for b in unresolved.values())==totals["unresolvedRows"]
    assert totals["teamGameRows"]==2*totals["existingGames"]
    for name,values in [("player-career",career),("player-season",season),("unresolved-career",unresolved),("unresolved-season",unresolved_season),("team-season",team_season),("team-provider-id-history",team_career),("exploratory-player-career",source_career),("exploratory-player-season",source_season)]:
        write_buckets(OUT/(name+".json"),values)
    report={"schema":1,"totals":dict(totals),"coverage":coverage,"canonicalPlayerIds":len({k[0] for k in career}),"playerCareerPhaseRows":len(career),"playerSeasonPhaseRows":len(season),"unresolvedPlayerIds":len({k[0] for k in unresolved}),"teamSeasonPhaseRows":len(team_season),"productionPromotionAllowed":False,"policy":"All sums provisional and limited to observed selected rows, not official career totals. Regular and postseason kept separate. Unresolved ESPN players excluded from canonical aggregation and retained separately. Exploratory sums include only eligible WNBA Stats rows selected on the spine plus unmatched candidates passing current checks; not a complete or deduplicated cross-provider archive. Team history grouped by ESPN team ID, not verified franchise lineage. Team stats use ESPN only; missing metrics remain null."}
    put(OUT/"manifest.json",report)
    print("WNBA_RECORDBOOK_STAGE",json.dumps({k:v for k,v in report.items() if k!="coverage"},sort_keys=True),flush=True)
if __name__=="__main__":main()
