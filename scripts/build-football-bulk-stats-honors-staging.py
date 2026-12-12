#!/usr/bin/env python3
"""Import openly licensed source records; never treat ambiguous raw values as canonical statistics."""
import collections,csv,hashlib,io,json,pathlib,re,math,importlib.util
spec=importlib.util.spec_from_file_location("bulk",pathlib.Path(__file__).with_name("build-ncaaf-bulk-honors-staging.py"))
b=importlib.util.module_from_spec(spec);spec.loader.exec_module(b)
from urllib.error import HTTPError
import urllib.robotparser
OUT=pathlib.Path("football-bulk-stats-honors-staging")
CONFIG=[
 ("wiki-stats",18890,1934,2026,"player_id season team grp label ord value article",["player_id","season","team","grp","ord","article"]),
 ("nfl-honors",13904,1922,2025,"player_id season honor selector league",["player_id","season","honor","selector","league"]),
 ("awards",1169,1935,2026,"award award_name season player school team_id position player_id",["award","season","player","school"])
]
def main():
    OUT.mkdir(exist_ok=True)
    robot=urllib.robotparser.RobotFileParser()
    try:robot.parse(b.fetch(b.BASE+"/robots.txt",500000).decode().splitlines())
    except HTTPError as e:
        if e.code not in (404,410):raise
        robot.allow_all=True
    series=[];gaps=[]
    for slug,expected,first,last,cols,keys in CONFIG:
        url=b.BASE+"/data/"+slug+".csv"
        try:
            if not robot.can_fetch(b.UA,url):raise RuntimeError("robots disallows export")
            data=b.fetch(url,20000000);reader=csv.DictReader(io.StringIO(data.decode("utf-8-sig")))
            assert set(cols.split())<=set(reader.fieldnames or []),reader.fieldnames
            rows=list(reader)
            assert expected<=len(rows)<50000,(len(rows),expected)
            assert all(None not in r and all(v is not None for v in r.values()) for r in rows)
            assert min(int(r["season"]) for r in rows)==first and max(int(r["season"]) for r in rows)>=last
            kept=[r for r in rows if int(r["season"])<=2025]
            exact=collections.Counter(tuple(r[c] for c in reader.fieldnames) for r in kept)
            counts=collections.Counter(tuple(r[k] for k in keys) for r in kept)
            ambiguous=0
            if slug=="wiki-stats":
                for r in kept:
                    assert r["player_id"] and r["article"] and r["label"]
                    try: numeric=math.isfinite(float(r["value"]))
                    except ValueError:numeric=False
                    if not numeric or re.search(r"[-–—/]",r["label"]):ambiguous+=1
            if slug=="nfl-honors":
                assert all(r["player_id"] and r["selector"] and r["league"] in ("NFL","AFL","AAFC") and r["honor"] in ("pro_bowl","all_pro_first","all_pro_second") for r in kept)
            if slug=="awards":
                assert all(r["award"] and r["player"] for r in kept)
            with (OUT/(slug+".csv")).open("w",newline="",encoding="utf-8") as f:
                w=csv.DictWriter(f,fieldnames=reader.fieldnames);w.writeheader();w.writerows(kept)
            annual=collections.Counter(int(r["season"]) for r in kept)
            series.append({"id":slug,"source":b.BASE+"/data/"+slug,"download":url,"sha256":hashlib.sha256(data).hexdigest(),"sourceRows":len(rows),"retainedRows":len(kept),"exactDuplicateRows":sum(v-1 for v in exact.values()),"nonuniqueSourceKeys":sum(v>1 for v in counts.values()),"ambiguousStatRows":ambiguous,"uniqueExternalPlayerIds":len({r["player_id"] for r in kept if r["player_id"]}),"annualCounts":dict(sorted(annual.items())),"categoryCounts":dict(collections.Counter(r.get("award",r.get("honor",r.get("grp",""))) for r in kept)),"firstYear":min(annual),"lastYear":max(annual),"scope":"partial source data, not exhaustive","canonicalAggregationAllowed":False})
        except Exception as e:gaps.append({"id":slug,"error":repr(e)})
    report={"attribution":"CollegeFootballDigest, from Wikipedia contributors","license":"CC BY-SA 4.0","licenseUrl":"https://creativecommons.org/licenses/by-sa/4.0/","changes":"Retained original source rows through 2025. Audited duplicates and ambiguous values. No inferred statistics or identity matching.","policy":"Raw wiki statistics may contain concatenated values or ambiguous labels. Do not calculate totals from these raw records. NFL honors cover players with source pages, not all historical recipients. National awards overlap earlier batches. External IDs require identity mapping; no restricted player export accessed.","productionPromotionAllowed":False,"series":series,"gaps":gaps}
    (OUT/"manifest.json").write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n")
    print("FOOTBALL_BULK_STATS_HONORS",json.dumps({"series":[{k:s[k] for k in ("id","sourceRows","retainedRows","exactDuplicateRows","nonuniqueSourceKeys","ambiguousStatRows","uniqueExternalPlayerIds","firstYear","lastYear")} for s in series],"gaps":gaps,"productionPromotionAllowed":False}),flush=True)
    assert not gaps,gaps
if __name__=="__main__":main()
