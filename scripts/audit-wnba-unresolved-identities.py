#!/usr/bin/env python3
"""Produce identity evidence across all historical seasons without auto-merging players."""
import collections,json,pathlib,unicodedata
SRC=pathlib.Path("wnba-early-gamebooks")
STAGE=pathlib.Path("wnba-unified-staging")
CROSS=pathlib.Path("wnba-player-crosswalk")
OUT=pathlib.Path("wnba-identity-review")
def read(p):return json.loads(p.read_text())
def put(p,v):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(v,ensure_ascii=False,separators=(",",":"))+"\n")
def norm(v):
    return "".join(c for c in unicodedata.normalize("NFKD",str(v or "").casefold()) if c.isalnum())
def main():
    unresolved={str(r["id"]):r for r in read(CROSS/"unmapped-selected-espn.json")}
    candidates=read(CROSS/"player-crosswalk.json")
    source_profiles=collections.defaultdict(lambda:{"names":set(),"teamSeasons":set(),"games":set()})
    selected=collections.defaultdict(list)
    source_name_index=collections.defaultdict(set)
    for y in range(1997,2027):
        sub="" if y<=2001 else "supplemental-2002-2008" if y<=2008 else "supplemental-2009-2026"
        p=SRC/sub/"seasons"/f"{y}.json"
        if p.exists():
            for g in read(p)["games"]:
                for r in g["players"]:
                    pid=str(r["playerId"]);n=norm(r.get("name"))
                    team=g["teams"].get(str(r["teamId"]),{}).get("name")
                    d=source_profiles[pid]
                    if n:
                        d["names"].add(r["name"]);source_name_index[n].add(pid)
                    if team:d["teamSeasons"].add((y,norm(team)))
                    d["games"].add(str(g["sourceGameId"]))
        for g in read(STAGE/"seasons"/f"{y}.json")["existingSpine"]:
            if g["playerProvider"]!="espn":continue
            t=g["espnTeams"]
            teams={str(t["homeId"]):t["home"],str(t["awayId"]):t["away"]}
            for r in g["players"]:
                pid=str(r["id"])
                if pid not in unresolved:continue
                selected[pid].append({"year":y,"date":g["date"],"gameId":g["gameId"],"name":r["name"],"team":teams.get(str(r["teamId"])),"stats":r["stats"]})
    output=[];counts=collections.Counter()
    for eid,old in sorted(unresolved.items()):
        rows=selected[eid];assert len(rows)==old["selectedRows"]
        aliases=sorted({r["name"] for r in rows});names={norm(n) for n in aliases}
        teams={(r["year"],norm(r["team"])) for r in rows if r["team"]}
        prior=[r for r in candidates if str(r["espnPlayerId"])==eid]
        ids=set().union(*(source_name_index[n] for n in names)) if names else set()
        ids.update(str(r["wnbaStatsPlayerId"]) for r in prior)
        matches=[]
        for wid in sorted(ids):
            p=source_profiles[wid];overlap=sorted(teams&p["teamSeasons"])
            other=[r for r in candidates if str(r["wnbaStatsPlayerId"])==wid and str(r["espnPlayerId"])!=eid]
            matches.append({"wnbaStatsPlayerId":wid,"sourceNames":sorted(p["names"]),"exactNormalizedName":bool(names&{norm(n) for n in p["names"]}),"matchingTeamSeasons":[{"year":y,"teamNormalized":t} for y,t in overlap],"sourceGameCount":len(p["games"]),"priorEvidence":[r for r in prior if str(r["wnbaStatsPlayerId"])==wid],"otherEspnIdentityClaims":[{"id":r["espnPlayerId"],"names":r["names"],"status":r["status"],"games":r["evidenceGameCount"]} for r in other]})
        plausible=[m for m in matches if m["exactNormalizedName"] and m["matchingTeamSeasons"]]
        status="unique_name_team_season_candidate" if len(plausible)==1 and not plausible[0]["otherEspnIdentityClaims"] else "collision_or_ambiguity_review" if matches else "no_source_candidate"
        counts[status]+=1
        counts[status+"Rows"]+=len(rows)
        output.append({"espnPlayerId":eid,"espnNames":aliases,"selectedRows":len(rows),"status":status,"candidates":matches,"games":rows,"accepted":False})
        print("WNBA_IDENTITY_REVIEW",json.dumps({k:v for k,v in output[-1].items() if k!="games"},sort_keys=True),flush=True)
    assert sum(r["selectedRows"] for r in output)==sum(r["selectedRows"] for r in unresolved.values())
    report={"schema":1,"unresolvedIdentities":len(output),"unresolvedRows":sum(r["selectedRows"] for r in output),"totals":dict(counts),"productionPromotionAllowed":False,"policy":"Exact-name and team-season matches are review candidates only. No identity auto-merge. Retain all competing provider claims and selected game evidence; verify against official profiles or other independent identity evidence before promotion."}
    put(OUT/"identities.json",output);put(OUT/"manifest.json",report)
    print("WNBA_IDENTITY_REVIEW_TOTAL",json.dumps(report,sort_keys=True),flush=True)
if __name__=="__main__":main()
