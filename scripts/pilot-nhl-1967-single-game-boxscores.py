#!/usr/bin/env python3
"""Bounded pilot of NHL's separately documented single-game boxscore endpoint."""
import collections,hashlib,json,pathlib,time,urllib.request,urllib.robotparser,urllib.error
SRC=pathlib.Path("nhl-1967-game-staging")
OUT=pathlib.Path("nhl-1967-boxscore-pilot")
UA="ManCaveSportsBookHistoryAudit/1.0"
BASE="https://api-web.nhle.com"
def main():
    OUT.mkdir(exist_ok=True)
    m=json.loads((SRC/"manifest.json").read_text())
    assert m["teamSourceGames"]==444 and m["sourceRows"]==888
    games=collections.defaultdict(dict)
    for a in m["assets"]:
        if a["role"]!="team":continue
        b=(SRC/a["file"]).read_bytes();assert hashlib.sha256(b).hexdigest()==a["sha256"]
        for r in json.loads(b)["data"]:games[str(r["gameId"])][r["homeRoad"]]=r
    assert len(games)==444 and all(set(t)=={"H","R"} for t in games.values())
    robot=urllib.robotparser.RobotFileParser()
    try:
        with urllib.request.urlopen(urllib.request.Request(BASE+"/robots.txt",headers={"User-Agent":UA}),timeout=30) as f:robot.parse(f.read().decode().splitlines())
    except urllib.error.HTTPError as e:
        if e.code!=404:raise
        robot.parse([])
    ids=sorted(games);sample=[ids[i] for i in (0,111,222,333,443)]
    results=[];halted=False
    for g in sample:
        url=BASE+"/v1/gamecenter/"+g+"/boxscore"
        if not robot.can_fetch(UA,url):results.append({"gameId":g,"status":"robots_disallowed"});halted=True;break
        try:
            with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":UA,"Accept":"application/json"}),timeout=30) as f:b=f.read(8_000_001)
            assert len(b)<=8_000_000
            d=json.loads(b)
        except urllib.error.HTTPError as e:
            results.append({"gameId":g,"status":"http_"+str(e.code)});halted=True;break
        except Exception as e:
            results.append({"gameId":g,"status":type(e).__name__});halted=True;break
        name=g+".json";(OUT/name).write_bytes(b)
        a={"gameId":g,"file":name,"sha256":hashlib.sha256(b).hexdigest(),"url":url,"topLevelKeys":sorted(d)}
        expected=games[g];a["scoreMatches"]=str(d.get("id"))==g and all(str(d.get(k,{}).get("id"))==str(expected[side]["teamId"]) and d.get(k,{}).get("score")==expected[side]["goalsFor"] for k,side in (("homeTeam","H"),("awayTeam","R")))
        p=d.get("playerByGameStats") or {}
        sides={}
        for key,side in (("homeTeam","H"),("awayTeam","R")):
            t=p.get(key) or {};sk=(t.get("forwards") or [])+(t.get("defense") or []);go=t.get("goalies") or []
            scores=[r.get("goals") for r in sk+go if "goals" in r]
            sides[side]={"skaters":len(sk),"goalies":len(go),"identifiedPlayers":sum(bool(r.get("playerId")) for r in sk+go),"skatersWithGoals":sum(isinstance(r.get("goals"),int) for r in sk),"skaterGoals":sum(r["goals"] for r in sk if isinstance(r.get("goals"),int)),"expectedGoals":expected[side]["goalsFor"],"skaterFields":sorted({k for r in sk for k in r}),"goalieFields":sorted({k for r in go for k in r})}
        a["sides"]=sides
        a["status"]="score_reconciled_boxscore_candidate" if a["scoreMatches"] and all(v["skaters"] and v["goalies"] and v["identifiedPlayers"]==v["skaters"]+v["goalies"] and v["skatersWithGoals"]==v["skaters"] and v["skaterGoals"]==v["expectedGoals"] for v in sides.values()) else "incomplete_or_mismatched_boxscore"
        results.append(a);time.sleep(1.1)
    report={"sourceTeamRun":49002296668,"sampleGameIds":sample,"halted":halted,"results":results,"productionPromotionAllowed":False,"policy":"Five-request pilot of documented individual game endpoint; no bulk acquisition, no retry after access restriction, no inferred or fabricated stats. Source reuse review pending."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NHL_EXPANSION_BOXSCORE_PILOT",json.dumps(report),flush=True)
if __name__=="__main__":main()
