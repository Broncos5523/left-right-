#!/usr/bin/env python3
"""Generate actionable WNBA exception dossiers and conservative team alias candidates."""
import collections,datetime,json,pathlib,unicodedata
ROOT=pathlib.Path("wnba-expanded-staging")
AUDIT=pathlib.Path("wnba-schedule-audit")
CROSS=pathlib.Path("wnba-player-crosswalk")
OUT=pathlib.Path("wnba-exception-review")
def read(p):return json.loads(p.read_text())
def put(p,d):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(d,ensure_ascii=False,separators=(",",":"))+"\n")
def norm(s):return "".join(c for c in unicodedata.normalize("NFKD",str(s or "").casefold()) if c.isalnum())
def main():
    evidence=collections.defaultdict(set);reverse=collections.defaultdict(set)
    unresolved_team=collections.Counter();season_evidence=collections.defaultdict(set)
    deferred=[];missing=[];existing=[];counts=collections.Counter()
    for y in range(1997,2027):
        data=read(ROOT/"seasons"/f"{y}.json")
        audit={str(a["sourceGameId"]):a for a in read(AUDIT/"seasons"/f"{y}.json")["audit"]}
        for c in data["deferredCandidates"]:
            g=c["sourceGame"];sid=str(g["sourceGameId"]);a=audit[sid]
            deferred.append({"year":y,"sourceGameId":sid,"date":g["dateSource"],"phase":g["phase"],"teams":[{"id":tid,"name":t["name"],"points":t["stats"].get("pts")} for tid,t in g["teams"].items()],"sourceIssues":g["issues"],"auditReasons":a["reasons"],"nearbyEspnGameIds":a["nearbyEspnGameIds"],"schedule":a["schedule"]})
        for row in data["games"]:
            if row["kind"]!="existing_spine":continue
            g=row["game"];t=g["espnTeams"]
            if not g["playerProvider"]:
                missing.append({"year":y,"gameId":g["gameId"],"date":g["date"],"phase":g["phase"],"teams":t,"sourceGameId":g["wnbaStatsGameId"],"sourceIssues":g["sourceIssues"]})
            for side in ("home","away"):
                eid=str(t[side+"Id"]);name=t[side];key=(eid,norm(name))
                existing.append((y,key,name,g["gameId"]))
                if not g["wnbaStatsGameId"]:continue
                candidates=[str(sid) for sid,s in (g["wnbaStatsTeams"] or {}).items() if norm(s["name"])==key[1]]
                if len(candidates)!=1:continue
                wid=candidates[0]
                evidence[key].add((wid,y,g["gameId"]))
                reverse[(wid,key[1])].add(eid)
                season_evidence[(y,key)].add(wid)
    aliases=[]
    for key,items in sorted(evidence.items()):
        ids={w for w,y,g in items};years={y for w,y,g in items}
        wid=next(iter(ids)) if len(ids)==1 else None
        eligible=wid is not None and len(reverse[(wid,key[1])])==1 and len(items)>=2
        aliases.append({"espnTeamId":key[0],"normalizedTeamName":key[1],"sourceTeamIds":sorted(ids),"evidenceGames":len(items),"evidenceYears":sorted(years),"status":"repeated_exact_name_candidate" if eligible else "review_required"})
        counts["teamAliasCandidates" if eligible else "teamAliasReview"]+=1
    alias_index={(a["espnTeamId"],a["normalizedTeamName"]):a for a in aliases if a["status"]=="repeated_exact_name_candidate"}
    suggestions=collections.defaultdict(list)
    for y,key,name,gid in existing:
        if season_evidence[(y,key)]:continue
        a=alias_index.get(key)
        if a:
            suggestions[(y,key[0],name,a["sourceTeamIds"][0])].append(gid)
    suggested=[{"year":y,"espnTeamId":e,"teamName":name,"wnbaStatsTeamId":w,"gameIds":sorted(set(games))} for (y,e,name,w),games in sorted(suggestions.items())]
    cross=read(CROSS/"player-crosswalk.json")
    unresolved=read(CROSS/"unmapped-selected-espn.json")
    player_dossiers=[]
    for p in unresolved:
        pid=str(p["id"])
        player_dossiers.append({**p,"observedCandidates":[{"wnbaStatsPlayerId":r["wnbaStatsPlayerId"],"names":r["names"],"status":r["status"],"evidenceGameCount":r["evidenceGameCount"],"evidenceGameIds":r["evidenceGameIds"]} for r in cross if str(r["espnPlayerId"])==pid]})
    assert len(deferred)==len({d["sourceGameId"] for d in deferred})
    report={"deferredGames":len(deferred),"missingSelectedPlayerBoxes":len(missing),"unresolvedPlayerIdentities":len(player_dossiers),"unresolvedPlayerRows":sum(p["selectedRows"] for p in unresolved),"crossSeasonTeamAliasSuggestions":len(suggested),"crossSeasonTeamAliasSuggestedGameRows":sum(len(s["gameIds"]) for s in suggested),**counts,"productionPromotionAllowed":False,"policy":"Review evidence only, no automatic promotion or franchise lineage inference. Exact team names across seasons are candidate aliases only."}
    for name,obj in [("deferred-games",deferred),("missing-player-boxes",missing),("unresolved-players",player_dossiers),("team-alias-candidates",aliases),("cross-season-team-suggestions",suggested),("manifest",report)]:put(OUT/(name+".json"),obj)
    for d in deferred:print("WNBA_DEFERRED_GAME",json.dumps({k:v for k,v in d.items() if k!="schedule"},sort_keys=True),flush=True)
    for d in missing:print("WNBA_MISSING_BOX",json.dumps(d,sort_keys=True),flush=True)
    for d in player_dossiers:print("WNBA_UNRESOLVED_PLAYER",json.dumps({"id":d["id"],"rows":d["selectedRows"],"candidates":[{k:v for k,v in c.items() if k!="evidenceGameIds"} for c in d["observedCandidates"]]},sort_keys=True),flush=True)
    print("WNBA_EXCEPTION_REVIEW",json.dumps(report,sort_keys=True),flush=True)
if __name__=="__main__":main()
