#!/usr/bin/env python3
"""Conservative identity crosswalk: repeated exact-name/team/game/stat evidence, no fuzzy autojoins."""
import collections,json,pathlib,unicodedata,re
ROOT=pathlib.Path("wnba-unified-staging")
SRC=pathlib.Path("wnba-early-gamebooks")
ESPN=pathlib.Path("historical-data/wnba-gamebook")
OUT=pathlib.Path("wnba-player-crosswalk")
PROFILE_REVIEW={
("4433634","1641695"):("Ashten Prechtel","https://www.wnba.com/player/1641695/ashten-prechtel/profile"),
("5106145","1643440"):("Darianna Littlepage-Buggs","https://www.wnba.com/player/1643440/darianna-littlepage-buggs/bio"),
("5345473","1643424"):("Costanza Verona","https://www.wnba.com/player/1643424/costanza-verona")}
# Explicit ID-scoped aliases, not global fuzzy name matching.
NAME_REVIEW={
("124","100796"):("Iziane Castro Marques",["Iziane Castro","Iziane Castro Marques"],["https://www.wnba.com/player/100796/iziane-castro-marques/profile","https://www.basketball-reference.com/wnba/players/c/castriz01w.html"]),
("416","100533"):("DeMya Walker",["DeMya Chakheia Walker","DeMya Walker"],["https://www.wnba.com/player/100533/demya-walker","https://www.basketball-reference.com/wnba/players/w/walkede01w.html","https://www.fiba.basketball/en/players/133920-demya-chakheia-walker"]),
("561","100933"):("Vanessa Hayden",["Vanessa Hayden-Johnson","Vanessa Hayden"],["https://www.wnba.com/player/100933/vanessa-hayden/profile","https://basketball.realgm.com/player/Vanessa-Hayden/Bio/3001220"]),
("729","201050"):("Tiffany Jackson",["Tiffany Jackson-Jones","Tiffany Jackson"],["https://www.wnba.com/player/201050/tiffany-jackson/profile","https://www.wnba.com/news/l-s-tiffany-jackson-jones-definition-role-model"])}
METRICS="pts reb ast stl blk tov fgm fga fg3m fg3a ftm fta".split()
def read(p):return json.loads(p.read_text())
def put(p,d):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(d,ensure_ascii=False,separators=(",",":"))+"\n")
def norm(v):
    return "".join(c for c in unicodedata.normalize("NFKD",str(v or "").casefold()) if c.isalnum())
def groups(rows,idkey,team):
    result=collections.defaultdict(list)
    for p in rows:
        if str(p["teamId"])!=str(team):continue
        n=norm(p.get("name"))
        for (eid,wid),(canonical,aliases,refs) in NAME_REVIEW.items():
            if str(p.get(idkey))==(eid if idkey=="id" else wid) and n in {norm(a) for a in aliases}:
                n=norm(canonical);break
        if n and p.get(idkey):result[n].append(p)
    return result
def agree(a,b):
    overlap=[k for k in METRICS if type(a.get(k)) is int and type(b.get(k)) is int]
    return len(overlap)>=6 and "pts" in overlap and all(a[k]==b[k] for k in overlap)
def main():
    evidence=collections.defaultdict(set);stats=collections.Counter();names=collections.defaultdict(set)
    selected=collections.Counter();all_selected=set();selected_rows=[]
    for y in range(1997,2027):
        source=SRC/("" if y<=2001 else "supplemental-2002-2008" if y<=2008 else "supplemental-2009-2026")/"seasons"/f"{y}.json"
        new={str(g["sourceGameId"]):g for g in read(source)["games"]} if source.exists() else {}
        old={}
        for p in sorted((ESPN/"seasons"/str(y)).glob("*.json")):
            if p.stem=="index":continue
            for g in read(p)["games"]:old[str(g["id"])]=g
        stage=read(ROOT/"seasons"/f"{y}.json")
        for g in stage["existingSpine"]:
            provider=g["playerProvider"]
            if provider:
                for p in g["players"]:
                    pid=str(p["playerId"] if provider=="wnba_stats" else p["id"])
                    selected[(provider,pid)]+=1
                    all_selected.add((provider,pid))
            if not g["wnbaStatsGameId"]:continue
            a=old[g["espnGameId"]];b=new[g["wnbaStatsGameId"]]
            if b["issues"] or len(b["teams"])!=2:continue
            for tname,tid in [(a["home"],a["homeId"]),(a["away"],a["awayId"])]:
                candidates=[sid for sid,t in b["teams"].items() if norm(t["name"])==norm(tname)]
                if len(candidates)!=1:continue
                left=groups(a.get("players",[]),"id",tid)
                right=groups(b["players"],"playerId",candidates[0])
                for n in left.keys()&right.keys():
                    if len(left[n])!=1 or len(right[n])!=1:
                        stats["ambiguousNameWithinTeam"]+=1;continue
                    p,q=left[n][0],right[n][0]
                    pair=(str(p["id"]),str(q["playerId"]))
                    # Record any name-based association for collision checks, even when metrics differ.
                    names[pair].update([p["name"],q["name"]])
                    if agree(p["stats"],q["stats"]):
                        evidence[pair].add(g["gameId"])
                    else:stats["statMismatchOrInsufficientOverlap"]+=1
    leftlinks=collections.defaultdict(set);rightlinks=collections.defaultdict(set)
    for e,w in names:leftlinks[e].add(w);rightlinks[w].add(e)
    rows=[];accepted={}
    for (e,w),aliases in sorted(names.items()):
        games=sorted(evidence[(e,w)])
        unique=len(leftlinks[e])==len(rightlinks[w])==1
        status="repeated_game_stat_match" if unique and len(games)>=2 else "identity_collision_review" if not unique else "insufficient_evidence"
        reviewed=PROFILE_REVIEW.get((e,w))
        if reviewed and unique and len(games)>=1 and {norm(n) for n in aliases}=={norm(reviewed[0])}:
            status="official_profile_game_match"
        alias_review=NAME_REVIEW.get((e,w))
        if alias_review and unique and len(games)>=1 and {norm(n) for n in aliases}<={norm(n) for n in alias_review[1]}:
            status="official_profile_game_match"
            reviewed=(alias_review[0],alias_review[2][0])
        if status in ("repeated_game_stat_match","official_profile_game_match"):accepted[e]=w
        rows.append({"espnPlayerId":e,"wnbaStatsPlayerId":w,"names":sorted(aliases),"evidenceGameCount":len(games),"evidenceGameIds":games,"status":status,"officialProfile":reviewed[1] if status=="official_profile_game_match" else None,"reviewedAliasReferences":alias_review[2] if alias_review else None})
        stats[status]+=1
    assert len(accepted)==len(set(accepted.values()))
    remaining=[{"provider":p,"id":i,"selectedRows":selected[(p,i)]} for p,i in sorted(all_selected) if p=="espn" and i not in accepted]
    report={"schema":1,"acceptedCrosswalkCandidates":len(accepted),"selectedProviderIdentities":len(all_selected),"selectedEspnIdentities":sum(p=="espn" for p,i in all_selected),"unmappedSelectedEspnIdentities":len(remaining),"unmappedSelectedEspnRows":sum(r["selectedRows"] for r in remaining),"diagnostics":dict(stats),"productionPromotionAllowed":False,"policy":"Candidate links require unique exact normalized name on matched team/game, agreement on at least six shared integer metrics including points, at least two different games, and no observed identity collision. Explicit reviewed profiles may use one exact game/stat match when the association is unique and all observed names match. Explicit ID-scoped historical name aliases require same-team/game statistical evidence and no collisions. No fuzzy autojoins or career total publication."}
    put(OUT/"player-crosswalk.json",rows)
    put(OUT/"unmapped-selected-espn.json",remaining)
    put(OUT/"manifest.json",report)
    print("WNBA_PLAYER_CROSSWALK",json.dumps(report,sort_keys=True),flush=True)
if __name__=="__main__":main()
