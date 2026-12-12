#!/usr/bin/env python3
"""Build a verified capability catalog from the published encyclopedia archive manifests."""
import json,pathlib
ROOT=pathlib.Path("historical-data")
OUT=ROOT/"encyclopedia-catalog.json"
LEAGUES={"NFL":"nfl","NBA":"nba-unified","MLB":"mlb","NHL":"nhl-legacy","WNBA":"wnba","NCAAF":"ncaaf","NCAAB":"ncaab"}
def read(path):
    return json.loads(path.read_text(encoding="utf-8"))
def manifest(folder):
    p=ROOT/folder/"manifest.json"
    return (str(p),read(p)) if p.is_file() else (None,None)
def notes(m):return m.get("limitations") or m.get("coverageNote") or m.get("note") or m.get("policy")
def gamebook(folder,league):
    path,m=manifest(folder)
    if m is None:return {"status":"notPublished"}
    raw=m.get("coverage",{})
    rows=raw if isinstance(raw,list) else [{"year":int(y),**v} for y,v in raw.items()]
    rows=sorted(rows,key=lambda r:r["year"])
    if not rows:raise ValueError((folder,"no coverage"))
    count=m.get("games",sum(r.get("games",0) for r in rows))
    assert isinstance(count,int) and count>0,(folder,count)
    # NFL manifest lists detailed box-score coverage only, not early historical result counts.
    if league!="NFL":assert count==sum(r.get("games",0) for r in rows),(folder,count)
    years=m.get("gameYears") or m.get("years") or [rows[0]["year"],rows[-1]["year"]]
    detail=[]
    for r in rows:
        y=r["year"]
        n=r.get("gamesWithPlayerRows",r.get("boxscores",r.get("gamesWithBattingAndPitching",r.get("gamesWithSkaters"))))
        detail.append({"year":y,"games":r.get("games"),"gamesWithPlayerData":n,"gamesWithTeamHits":r.get("gamesWithTeamHits"),"gamesWithTeamStats":r.get("gamesWithTeamStats"),"scoreReconciled":r.get("bothTeamPointsReconciled"),"playerRows":r.get("playerRows",r.get("statRows",r.get("skaterRows"))),"goalieRows":r.get("goalieRows")})
    return {"status":"published","manifest":path,"games":count,"firstYear":years[0],"lastYear":years[-1],"seasonConvention":m.get("seasonConvention","calendar year" if league in ("MLB","WNBA") else "source season label"),"coverage":detail,"missing":m.get("missing",[]),"checks":m.get("checks",{}),"source":m.get("source",m.get("sourceUrls")),"license":m.get("license"),"attribution":m.get("attribution"),"limitations":notes(m)}
def main():
    rp,record=manifest("encyclopedia-recordbook")
    assert record and isinstance(record.get("sources"),list)
    result={}
    for league,archive in LEAGUES.items():
        ap,a=manifest(archive)
        assert a is not None,(league,"missing base archive")
        g=gamebook(league.lower()+"-gamebook",league)
        categories=[]
        for s in record["sources"]:
            if s.get("league")==league:
                categories.append({"archive":s.get("archive"),"files":s.get("files"),"metrics":s.get("metrics"),"years":s.get("years"),"coverageNote":s.get("coverageNote")})
        result[league]={"playerArchive":{"manifest":ap,"players":a.get("players"),"teams":a.get("teams",a.get("franchises",a.get("teamCodes"))),"license":a.get("license"),"attribution":a.get("attribution"),"limitations":notes(a)},"recordbook":{"manifest":rp,"sources":categories,"legacySeparate":league=="NHL"},"gamebook":g}
    result["MLB"]["individualGamebook"]=gamebook("mlb-player-gamebook","MLB")
    result["NHL"]["modernSeasonArchive"]={"manifest":manifest("nhl-modern")[0],"status":"published" if manifest("nhl-modern")[1] else "notPublished","mergedWithLegacy":False}
    count=sum(v["gamebook"].get("games",0) for v in result.values())
    assert count>=514318,count
    assert all(v["gamebook"]["status"]=="published" for v in result.values()),"missing one or more league gamebooks"
    out={"schema":1,"policy":"Catalog reflects published manifest coverage, not official completeness. Null is unknown; no automatic cross-provider ID mapping or season equivalence. Recordbook sources are coverage-bounded and require attribution.","totalPublishedGameResults":count,"leagues":result}
    out["supplementalGamebooks"]={"negroLeagues":gamebook("negro-leagues-gamebook","MLB")}
    OUT.write_text(json.dumps(out,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
    print("Catalog:",count,"games;",sum(v["gamebook"]["status"]=="published" for v in result.values()),"published league gamebooks")
if __name__=="__main__":main()
