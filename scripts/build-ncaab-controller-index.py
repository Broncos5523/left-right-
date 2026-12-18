#!/usr/bin/env python3
"""Create small searchable NCAA player and school profile shards from the audited recordbook."""
import collections,hashlib,json,pathlib,heapq
SRC=pathlib.Path("ncaab-recordbook-staging");OUT=pathlib.Path("ncaab-controller-staging")
def load(path):return json.loads(path.read_text())
def put(path,v):
    p=OUT/path;p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(v,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n")
def bucket(pid):return hashlib.sha256(pid.encode()).hexdigest()[:3]
def norm(s):return " ".join(str(s).casefold().split())
def append(index,key,row):index.setdefault(key,[]).append(row)
def statcheck(rows):
    for r in rows:
        for s in r["stats"].values():
            assert s["observedGames"]+s["missingGames"]==r["gamesWithSelectedRows"]
            assert (s["observedSum"] is None)==(s["observedGames"]==0)
def main():
    m=load(SRC/"manifest.json")
    assert m["productionPromotionAllowed"] is False and m["supplementalRecordsIncluded"] is False
    players={r["id"]:{"id":r["id"],"names":r["names"],"career":[],"seasons":[],"schools":[]} for r in load(SRC/"players.json")}
    schools={r["id"]:{"id":r["id"],"names":r["names"],"playerSums":[],"gameResults":[],"seasons":[],"playerRecords":[]} for r in load(SRC/"schools.json")}
    counts=collections.Counter()
    for r in load(SRC/"player-career.json"):
        pid,phase=r["key"];players[pid]["career"].append(r);counts["careerRows"]+=1
    for r in load(SRC/"school-player-career.json"):
        tid,pid,phase=r["key"];schools[tid]["playerRecords"].append(r);players[pid]["schools"].append(r);counts["schoolPlayerRows"]+=1
    for r in load(SRC/"school-player-sums.json"):
        schools[r["key"][0]]["playerSums"].append(r)
    for r in load(SRC/"school-game-results.json"):
        schools[r["key"][0]]["gameResults"].append(r)
    for c in m["coverage"]:
        y=c["year"];d=load(SRC/"seasons"/f"{y}.json")
        for r in d["playerStats"]:
            players[r["key"][0]]["seasons"].append({"year":y,**r});counts["playerSeasonRows"]+=1
        by_school={}
        for r in d["schoolGameResults"]:
            tid,phase=r["key"];by_school[(tid,phase)]={"year":y,"phase":phase,"gameResults":r,"playerSums":None,"playerRecords":[]}
        for r in d["schoolPlayerSums"]:
            tid,phase=r["key"];by_school[(tid,phase)]["playerSums"]=r
        for r in d["schoolPlayerStats"]:
            tid,pid,phase=r["key"];by_school[(tid,phase)]["playerRecords"].append(r);counts["schoolPlayerSeasonRows"]+=1
        for (tid,phase),record in by_school.items():
            schools[tid]["seasons"].append(record);counts["schoolSeasonPhaseRows"]+=1
        print("NCAAB_CONTROLLER_INDEX_YEAR",y,len(d["playerStats"]),len(by_school),flush=True)
    assert len(players)==m["playerIdentities"] and len(schools)==m["sourceTeamIdentities"]
    assert counts["careerRows"]==m["careerPhaseRows"] and counts["schoolPlayerRows"]==m["schoolPlayerPhaseRows"]
    assert sum(r["gamesWithSelectedRows"] for p in players.values() for r in p["career"])==m["totals"]["selectedRows"]
    assert sum(r["games"] for s in schools.values() for r in s["gameResults"])==2*m["totals"]["games"]
    player_index=collections.defaultdict(list);player_shards=collections.defaultdict(dict);school_index=[]
    for pid,p in players.items():
        assert p["career"] and p["seasons"]
        statcheck(p["career"]);statcheck(p["seasons"]);statcheck(p["schools"])
        tag=bucket(pid)
        p["seasons"].sort(key=lambda r:(r["year"],r["key"][-1]))
        p["schools"].sort(key=lambda r:(r["key"][0],r["key"][-1]))
        player_shards[tag][pid]=p
        entry={"id":pid,"names":p["names"],"firstYear":min(r["year"] for r in p["seasons"]),"lastYear":max(r["year"] for r in p["seasons"]),"path":f"players/{tag}.json"}
        for initial in {norm(n)[:1] or "_" for n in p["names"]}:
            key=initial if initial.isascii() and initial.isalnum() else "_"
            player_index[key].append(entry)
    for tag,rows in player_shards.items():put(pathlib.Path("players")/f"{tag}.json",rows)
    for tag,rows in player_index.items():put(pathlib.Path("player-index")/f"{tag}.json",sorted(rows,key=lambda r:(norm(r["names"][0]),r["id"])))
    def named_player_record(r):
        pid=r["key"][1]
        return {**r,"playerName":players[pid]["names"][0],"playerPath":f"players/{bucket(pid)}.json"}
    for tid,s in schools.items():
        assert tid.isdigit(),tid
        statcheck(s["playerSums"]);statcheck(s["playerRecords"])
        summary={"id":tid,"names":s["names"],"playerSums":s["playerSums"],"gameResults":s["gameResults"],"seasons":[]}
        for r in sorted(s["seasons"],key=lambda r:(r["year"],r["phase"])):
            y,phase=r["year"],r["phase"]
            path=f"schools/{tid}/{y}-{phase}.json";statcheck(r["playerRecords"])
            put(pathlib.Path(path),{**r,"playerRecords":[named_player_record(x) for x in r["playerRecords"]]})
            summary["seasons"].append({"year":y,"phase":phase,"gameResults":r["gameResults"],"path":path})
        summary["careerPlayerRecordsPath"]=f"schools/{tid}/career-players.json"
        put(pathlib.Path(summary["careerPlayerRecordsPath"]),[named_player_record(x) for x in s["playerRecords"]])
        path=f"schools/{tid}/index.json";put(pathlib.Path(path),summary)
        school_index.append({"id":tid,"names":s["names"],"path":path,"firstYear":min(r["year"] for r in s["seasons"]),"lastYear":max(r["year"] for r in s["seasons"])})
    put(pathlib.Path("schools.json"),sorted(school_index,key=lambda r:(norm(r["names"][0]),r["id"])))
    # Compact top-100 observed rankings by metric, season and phase. Full
    # player profiles remain available; these are not official NCAA rankings.
    pools=collections.defaultdict(list)
    for pid,p in players.items():
        for r in p["career"]:pools[("career",r["key"][-1])].append((pid,r))
        for r in p["seasons"]:pools[(str(r["year"]),r["key"][-1])].append((pid,r))
    leaderboard_files=0
    for (scope,phase),rows in sorted(pools.items()):
        metrics=rows[0][1]["stats"].keys()
        for metric in metrics:
            eligible=[(pid,r["stats"][metric]) for pid,r in rows if r["stats"][metric]["observedSum"] is not None]
            top=heapq.nsmallest(100,eligible,key=lambda x:(-x[1]["observedSum"],x[0]))
            ranked=[]
            last=None;rank=0
            for i,(pid,v) in enumerate(top,1):
                if v["observedSum"]!=last:rank=i;last=v["observedSum"]
                ranked.append({"rank":rank,"id":pid,"name":players[pid]["names"][0],"path":f"players/{bucket(pid)}.json",**v})
            assert all(ranked[i]["observedSum"]>=ranked[i+1]["observedSum"] for i in range(len(ranked)-1))
            put(pathlib.Path(f"leaders/{scope}/{phase}/{metric}.json"),{"scope":scope,"phase":phase,"metric":metric,"eligiblePlayers":len(eligible),"limit":100,"rows":ranked,"policy":"Observed totals only. Top 100 entries; ties at cutoff may be truncated. Source scope includes non-Division-I opponents."})
            leaderboard_files+=1
    counts["leagueLeaderboardFiles"]=leaderboard_files
    files=list(OUT.rglob("*.json"));report={"schema":1,"league":"NCAAB","status":"staged_not_deployed","productionPromotionAllowed":False,"supplementalRecordsIncluded":False,"playerProfiles":len(players),"schoolProfiles":len(schools),"playerIndexInitials":sorted(player_index),"playerShardCount":len(player_shards),"files":len(files),"bytes":sum(p.stat().st_size for p in files),"counts":dict(counts),"coverage":m["coverage"],"totals":m["totals"],"policy":m["policy"]}
    put(pathlib.Path("manifest.json"),report)
    print("NCAAB_CONTROLLER_INDEX",json.dumps({k:v for k,v in report.items() if k!="coverage"},sort_keys=True),flush=True)
if __name__=="__main__":main()
