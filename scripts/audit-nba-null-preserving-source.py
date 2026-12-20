#!/usr/bin/env python3
"""Evaluate a null-preserving historical NBA source without promoting or republishing its data."""
import collections,csv,gzip,hashlib,io,json,pathlib,unicodedata,urllib.request
ROOT=pathlib.Path("historical-data/nba-gamebook")
STAGE=pathlib.Path("nba-recovered-staging")
OUT=pathlib.Path("nba-alternate-source-audit")
PIN="77df095a8d083a18b8ab53747ab787fba3938928"
URL=f"https://raw.githubusercontent.com/DrewHoo/nba-comparator/{PIN}/data/history/player_games.csv.gz"
FIELDS={"pts":"pts","fgm":"fgm","fga":"fga","fg3m":"tpm","fg3a":"tpa","ftm":"ftm","fta":"fta","oreb":"oreb","dreb":"dreb","reb":"reb","ast":"ast","stl":"stl","blk":"blk","tov":"tov","pf":"pf"}
def read(p):return json.loads(p.read_text())
def norm(s):return "".join(c for c in unicodedata.normalize("NFKD",str(s or "").casefold()) if c.isalnum())
def number(v):
    if v in (None,""):return None
    n=float(v)
    if not n.is_integer():raise ValueError(("noninteger",v))
    return int(n)
def main():
    fields=read(STAGE/"withheld-player-fields.json")
    withheld=read(STAGE/"withheld-games.json")
    flagged=collections.defaultdict(dict)
    for r in fields:flagged[r["gameId"]][r["playerId"]]=r
    withheld_ids={r["game"][0] for r in withheld}
    target={};all_ids={};names=read(ROOT/"players-index.json")
    for p in sorted((ROOT/"seasons").glob("*/[0-9][0-9].json")):
        year=int(p.parent.name)
        if year>1996:continue
        d=read(p)
        for r in d["games"]:
            g=r["game"];gid=g[0];assert gid not in all_ids
            all_ids[gid]=year
            if gid in flagged or gid in withheld_ids:
                target[gid]={"year":year,"game":g,"players":{row[0]:dict(zip(d["playerColumns"],row)) for row in r["players"]}}
    with urllib.request.urlopen(URL,timeout=120) as resp:raw=resp.read(20_000_001)
    assert len(raw)<=20_000_000
    digest=hashlib.sha256(raw).hexdigest()
    data=csv.DictReader(io.TextIOWrapper(gzip.GzipFile(fileobj=io.BytesIO(raw)),encoding="utf-8-sig"))
    assert set(FIELDS.values())|{"season","post","pid","name","game","date","team","opp","home"}<=set(data.fieldnames)
    candidate=collections.defaultdict(list);source_ids={};source_rows=0;source_duplicates=collections.Counter();seen=set()
    for r in data:
        y=int(r["season"]);gid=str(int(r["game"]));pid=str(int(r["pid"]))
        assert 1947<=y<=1996
        source_rows+=1
        if gid in source_ids and source_ids[gid]!=y:raise ValueError(("source game season conflict",gid))
        source_ids[gid]=y
        grain=(gid,pid)
        if grain in seen:source_duplicates[gid]+=1
        seen.add(grain)
        if gid not in target:continue
        candidate[gid].append({"pid":pid,"name":r["name"],"year":y,"phase":"POST" if r["post"]=="1" else "REG","date":r["date"][:10],"home":r["home"],"team":r["team"],"opp":r["opp"],"stats":{k:number(r.get(v)) for k,v in FIELDS.items()}})
    by_year=collections.defaultdict(collections.Counter);totals=collections.Counter()
    for gid,t in target.items():
        c=by_year[t["year"]];c["targetGames"]+=1
        g=t["game"];_,date,phase,h,a,hs,away=g
        rows=candidate.get(gid,[])
        if not rows:c["noSourceGame"]+=1;continue
        if source_duplicates[gid] or any(r["year"]!=t["year"] or r["date"]!=date or r["phase"]!=phase or r["home"] not in ("0","1") for r in rows):
            c["scopeOrDuplicateConflict"]+=1;continue
        sides={s:[r for r in rows if r["home"]==s] for s in ("0","1")}
        if any(not v or len({r["team"] for r in v})!=1 or len({r["opp"] for r in v})!=1 for v in sides.values()):
            c["sourceTeamOrientationConflict"]+=1;continue
        if sides["0"][0]["team"]!=sides["1"][0]["opp"] or sides["1"][0]["team"]!=sides["0"][0]["opp"]:
            c["sourceTeamOrientationConflict"]+=1;continue
        if any(any(r["stats"]["pts"] is None for r in v) or sum(r["stats"]["pts"] for r in v)!=score for v,score in ((sides["1"],hs),(sides["0"],away))):
            c["sourceScoreConflict"]+=1;continue
        # Existing same-ID players must support side orientation; source-only boxes
        # without existing players are merely exact game/date/phase/score candidates.
        old=t["players"]
        shared=[r for r in rows if r["pid"] in old]
        if any(old[r["pid"]]["teamId"]!=(h if r["home"]=="1" else a) for r in shared):
            c["sharedPlayerTeamConflict"]+=1;continue
        c["scoreAndScopeMatchedGames"]+=1
        if gid in withheld_ids:
            c["withheldGameCandidate"]+=1
            if not old:c["previouslyEmptyGameCandidate"]+=1
        if old and len(shared)<6:
            c["insufficientSharedPlayers"]+=1;continue
        for r in rows:
            f=flagged.get(gid,{}).get(r["pid"])
            if not f:continue
            o=old.get(r["pid"]);s=r["stats"]
            if not o or o["pts"]!=s["pts"] or norm(names.get(r["pid"]))!=norm(r["name"]):
                c["fieldIdentityOrPointsMismatch"]+=1;continue
            c["exactPlayerRowMatches"]+=1
            v=f["sourceValues"]
            if "rebound_identity" in f["reasons"]:
                if s["reb"]==v["reb"] and s["reb"] is not None:
                    c["corroboratedReportedTotalRebounds"]+=1
                    if s["oreb"] is None and s["dreb"] is None:c["sourceComponentsBothMissing"]+=1
                if all(s[k] is not None for k in ("reb","oreb","dreb")) and min(s[k] for k in ("reb","oreb","dreb"))>=0 and s["reb"]==s["oreb"]+s["dreb"]:
                    c["consistentSupplementalReboundGroups"]+=1
            if "shooting_bounds" in f["reasons"]:
                if all(s[k] is not None and s[k]==v.get(k) for k in ("fgm","ftm")) and s["pts"]==2*s["fgm"]+(s["fg3m"] or 0)+s["ftm"]:
                    c["corroboratedMadeShotValues"]+=1
                if s["fga"] is None and v.get("fga")==0 and (v.get("fgm") or 0)>0:c["sourceFgaMissingNotZero"]+=1
                if s["fga"] is not None and s["fgm"] is not None and 0<=s["fgm"]<=s["fga"] and v.get("fga")!=s["fga"]:
                    c["consistentDifferentFgaCandidate"]+=1
    for c in by_year.values():totals.update(c)
    source_only=collections.Counter(y for gid,y in source_ids.items() if gid not in all_ids)
    report={"schema":1,"source":URL,"sourceCommit":PIN,"sha256":digest,"sourceRows":source_rows,"sourceGameIds":len(source_ids),"sourceDuplicateGrains":sum(source_duplicates.values()),"sourceOnlyGameIdsByYear":dict(sorted(source_only.items())),"totals":dict(totals),"coverage":[{"year":y,**c} for y,c in sorted(by_year.items())],"productionPromotionAllowed":False,"policy":"Diagnostic counts only; no external player rows copied into published artifacts. Shared NBA upstream and source-side heuristic corrections prevent independent verification. No license identified for supplemental repository. Matching game IDs are not proof of universe completeness. Do not adopt or republish source records without rights and provenance review. Reported totals and missing components remain distinct; no inferred values."}
    OUT.mkdir(exist_ok=True)
    (OUT/"manifest.json").write_text(json.dumps(report,ensure_ascii=False,separators=(",",":"))+"\n")
    print("NBA_ALTERNATE_SOURCE_AUDIT",json.dumps({k:v for k,v in report.items() if k!="coverage"},sort_keys=True),flush=True)
if __name__=="__main__":main()
