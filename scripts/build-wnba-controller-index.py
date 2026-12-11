#!/usr/bin/env python3
"""Create compact, sharded controller data from the audited WNBA staging archive."""
import collections,hashlib,json,pathlib,re,unicodedata
ROOT=pathlib.Path("wnba-expanded-staging")
CAT=pathlib.Path("wnba-game-identity-catalog")
FR=pathlib.Path("wnba-franchise-staging")
PO=pathlib.Path("wnba-provider-only-records")
CROSS=pathlib.Path("wnba-player-crosswalk")
OUT=pathlib.Path("wnba-controller-staging")
def read(p):return json.loads(p.read_text())
def norm(v):return "".join(c for c in unicodedata.normalize("NFKD",str(v or "").casefold()) if c.isalnum())
def slug(v):
    assert re.fullmatch(r"[A-Za-z0-9_:-]+",v),v
    return v.replace(":","_")
def group(rows,fn):
    d=collections.defaultdict(list)
    for r in rows:d[fn(r)].append(r)
    return d
def main():
    files={}
    def put(rel,v):
        p=OUT/rel;p.parent.mkdir(parents=True,exist_ok=True)
        raw=(json.dumps(v,ensure_ascii=False,separators=(",",":"))+"\n").encode()
        p.write_bytes(raw);files[str(rel)]={"bytes":len(raw),"sha256":hashlib.sha256(raw).hexdigest()}
        return str(rel)
    audit=read(pathlib.Path("wnba-full-archive-audit/manifest.json"))
    assert audit["rollupExceptions"]==audit["playerArithmeticExceptions"]==0
    expanded=read(ROOT/"manifest.json");catalog=read(CAT/"manifest.json");fr=read(FR/"manifest.json")
    links={str(r["espnPlayerId"]):str(r["wnbaStatsPlayerId"]) for r in read(CROSS/"player-crosswalk.json") if r["status"] in ("repeated_game_stat_match","official_profile_game_match","reviewed_collision_primary")}
    po={r["id"]:r for r in read(PO/"player-directory.json")}
    careers=group(read(ROOT/"player-career.json")+read(PO/"player-career.json"),lambda r:r["key"][0])
    seasons=group(read(ROOT/"player-season.json")+read(PO/"player-season.json"),lambda r:r["key"][0])
    eras=group(fr["eras"],lambda r:r["id"])
    teammap={(y,norm(e["name"])):e["id"] for e in fr["eras"] for y in range(e["first"],e["last"]+1)}
    player_fr=group(read(FR/"player-franchise-career.json"),lambda r:r["key"][1])
    franchise_career=group(read(FR/"franchise-career.json"),lambda r:r["key"][0])
    franchise_season=group(read(FR/"franchise-season.json"),lambda r:r["key"][0])
    franchise_players=group(read(FR/"player-franchise-career.json"),lambda r:r["key"][0])
    standings=group(read(FR/"standings.json"),lambda r:r["key"][0])
    logs=collections.defaultdict(list);team_games=collections.defaultdict(list);players_by_season=collections.defaultdict(set)
    counts=collections.Counter();game_ids=set();season_index=[];seen=set()
    for y in range(1997,2027):
        crows=read(CAT/"seasons"/f"{y}.json")["games"]
        staged={r["gameId"]:r for r in read(ROOT/"seasons"/f"{y}.json")["games"]}
        assert len(staged)==sum(r["countsInStatisticalArchive"] for r in crows)
        season_games=[]
        for c in crows:
            gid=c["gameId"];assert gid not in game_ids;game_ids.add(gid)
            phase=c["phase"];record=staged.get(gid)
            box=[];team_stats=None
            if record:
                g=record["game"];provider=g.get("playerProvider") if record["kind"]=="existing_spine" else "wnba_stats"
                if record["kind"]=="existing_spine":
                    t=g["espnTeams"];teams={str(t[s+"Id"]):t[s] for s in ("home","away")}
                    if provider=="wnba_stats" and g.get("wnbaStatsTeams"):
                        teams={str(k):v["name"] for k,v in g["wnbaStatsTeams"].items()}
                    team_stats={"espn":g.get("espnTeamStats"),"wnbaStats":g.get("wnbaStatsTeams")}
                else:
                    teams={str(k):v["name"] for k,v in g["teams"].items()}
                    team_stats={"wnbaStats":g["teams"]}
                for p in g["players"]:
                    raw=str(p["playerId"] if provider=="wnba_stats" else p["id"])
                    pid="wnba_stats:"+raw if provider=="wnba_stats" else "wnba_stats:"+links[raw] if raw in links else "espn:"+raw
                    assert pid in careers,(gid,pid)
                    assert (gid,pid) not in seen;seen.add((gid,pid))
                    team=teams.get(str(p["teamId"]))
                    if team is None:counts["unresolvedPlayerTeamNames"]+=1
                    entry={"playerId":pid,"name":p["name"],"team":team,"provider":provider,"providerPlayerId":raw,"providerTeamId":str(p["teamId"]),"stats":p["stats"]}
                    box.append(entry);logs[pid].append({"gameId":gid,"year":y,"date":c["date"],"phase":phase,**entry})
                    players_by_season[y].add(pid)
            detail=put("games/"+slug(gid)+".json",{"game":c,"players":box,"sourceTeamStatistics":team_stats,"provisional":True})
            summary={**c,"detail":detail,"playerRows":len(box)}
            season_games.append(summary)
            counts["catalogGames"]+=1;counts["playerRows"]+=len(box)
            counts["missingOrWithheldBoxScores"]+=c["boxScoreStatus"]!="selected"
            if phase!="SPECIAL":
                for side in ("home","away"):
                    fid=teammap.get((y,norm(c[side])))
                    if fid:team_games[fid].append(summary)
                    else:counts["unresolvedFranchiseGameSides"]+=1
        rel=put(f"seasons/{y}.json",{"year":y,"games":season_games,"playerIds":sorted(players_by_season[y]),"provisional":True})
        season_index.append({"year":y,"games":len(crows),"playerProfiles":len(players_by_season[y]),"path":rel})
    directory=[]
    for pid,rows in sorted(careers.items()):
        player_logs=logs[pid];assert len(player_logs)==sum(r["gamesWithSelectedRows"] for r in rows)
        names=sorted({n for r in rows for n in r["names"]})
        yrs=sorted({int(r["key"][1]) for r in seasons[pid]})
        rel=put("players/"+slug(pid)+".json",{"id":pid,"names":names,"career":rows,"seasons":seasons[pid],"franchiseCareer":player_fr.get(pid,[]),"games":player_logs,"identityStatus":"provider_only_observed" if pid in po else "canonical_staged","eligibleForCanonicalLeagueLeaders":pid not in po,"provisional":True})
        directory.append({"id":pid,"names":names,"searchNames":[norm(n) for n in names],"years":yrs,"gameRows":len(player_logs),"identityStatus":"provider_only_observed" if pid in po else "canonical_staged","path":rel})
    teams=[]
    for fid,e in sorted(eras.items()):
        rel=put("franchises/"+slug(fid)+".json",{"id":fid,"eras":e,"career":franchise_career.get(fid,[]),"seasons":franchise_season.get(fid,[]),"standings":standings.get(fid,[]),"playerFranchiseCareer":franchise_players.get(fid,[]),"gameHistory":team_games[fid],"provisional":True})
        teams.append({"id":fid,"eras":e,"games":len(team_games[fid]),"path":rel})
    put("players.json",directory);put("franchises.json",teams);put("seasons.json",season_index)
    partial=pathlib.Path("historical-data/wnba-review/2004-radio-city-evidence.json")
    if partial.exists():put("review/2004-radio-city-evidence.json",read(partial))
    assert counts["catalogGames"]==catalog["totals"]["catalogGames"]
    assert counts["playerRows"]==expanded["totals"]["playerRows"]==len(seen)
    assert len(directory)==expanded["canonicalPlayerIds"]+len(po)
    assert len(teams)==fr["franchiseKeys"]
    assert counts["missingOrWithheldBoxScores"]==expanded["totals"]["deferredCandidates"]+expanded["totals"]["gamesMissingPlayerBox"]
    report={"schema":1,"league":"WNBA","status":"staged_not_deployed","productionPromotionAllowed":False,"counts":dict(counts),"playerProfiles":len(directory),"franchises":len(teams),"seasons":len(season_index),"indexes":{"players":"players.json","franchises":"franchises.json","seasons":"seasons.json"},"files":files,"limitations":["Four disputed league-game box scores and one special-event box score remain withheld or missing at the verified baseline.","Observed sums are provisional, not official complete career totals. Missing metrics remain null or absent.","Provider-only profiles are excluded from canonical league leaders.","Game-count benchmark matching is not proof of complete historical coverage.","Source licensing and publication review required before deployment."],"audit":{"rollupExceptions":audit["rollupExceptions"],"playerArithmeticExceptions":audit["playerArithmeticExceptions"]}}
    # File integrity manifest excludes itself.
    raw=json.dumps(report,ensure_ascii=False,separators=(",",":"))+"\n";(OUT/"manifest.json").write_text(raw)
    print("WNBA_CONTROLLER_INDEX",json.dumps({k:v for k,v in report.items() if k not in ("files","limitations")}|{"shards":len(files),"bytes":sum(v["bytes"] for v in files.values())},sort_keys=True),flush=True)
if __name__=="__main__":main()
