#!/usr/bin/env python3
"""Stage permitted school history, record books, Hall of Fame and early draft exports."""
import collections,csv,hashlib,io,json,pathlib,importlib.util,urllib.robotparser
from urllib.error import HTTPError
spec=importlib.util.spec_from_file_location("bulk",pathlib.Path(__file__).with_name("build-ncaaf-bulk-honors-staging.py"))
b=importlib.util.module_from_spec(spec);spec.loader.exec_module(b)
OUT=pathlib.Path("football-school-history-staging")
CONFIG=[
 ("record-books",49867,"first_year","team_id category stat scope rank player value value_num first_year last_year detail ord season player_id",["team_id","ord"],"School leader lists, not full box scores or career ledgers."),
 ("school-seasons",15300,"season","team_id season coach wins losses ties conf_record standing bowl rank_coaches rank_ap championship",["team_id","season"],"Source-reported season records and championship labels; reconcile vacated wins and selectors."),
 ("hall-of-fame",1738,"inducted","kind hof_id name school team_id position inducted first_year last_year wins losses ties player_id",["hof_id"],"Inductee-school associations, not necessarily unique people."),
 ("draft-early",2694,"year","year league overall round pick name position team_id college nfl_team player_id",["year","league","overall"],"NFL, AFL and AAFC rounds 1–7 only, 1936–1966; missing later rounds and possible missing drafts.")
]
def year(v):
    try:return int(v)
    except (ValueError,TypeError):return None
def main():
    OUT.mkdir(exist_ok=True)
    robot=urllib.robotparser.RobotFileParser()
    try:robot.parse(b.fetch(b.BASE+"/robots.txt",500000).decode().splitlines())
    except HTTPError as e:
        if e.code not in (404,410):raise
        robot.allow_all=True
    series=[];gaps=[]
    for slug,expected,ycol,cols,keys,scope in CONFIG:
        try:
            url=b.BASE+"/data/"+slug+".csv"
            if not robot.can_fetch(b.UA,url):raise RuntimeError("robots disallows export")
            raw=b.fetch(url,20000000);reader=csv.DictReader(io.StringIO(raw.decode("utf-8-sig")))
            assert set(cols.split())<=set(reader.fieldnames or []),reader.fieldnames
            rows=list(reader)
            assert expected<=len(rows)<=50000,(len(rows),expected)
            assert all(None not in r and all(v is not None for v in r.values()) for r in rows)
            retained=[];quarantine=[];excluded=0
            for r in rows:
                y=year(r[ycol])
                last=year(r["last_year"]) if slug=="record-books" else y
                if y is not None and (y>2025 or (last is not None and last>2025)):
                    excluded+=1;continue
                if y is None or (slug=="record-books" and last is None):
                    quarantine.append(r);continue
                retained.append(r)
            if slug=="record-books":
                assert all(r["scope"] in ("career","season","game") and r["stat"] and r["player"] for r in retained)
                assert any(r["player"]=="Stan White" and r["stat"]=="Passing yards" and r["value_num"]=="8016" for r in retained)
            if slug=="school-seasons":
                assert all(r["team_id"] for r in retained)
            if slug=="hall-of-fame":
                assert all(r["kind"] in ("player","coach") and r["name"] for r in retained)
            if slug=="draft-early":
                assert all(r["league"] in ("NFL","AFL","AAFC") and 1<=int(r["round"])<=7 and 1936<=int(r["year"])<=1966 for r in retained)
                assert any(r["year"]=="1966" and r["league"]=="NFL" and r["overall"]=="1" and r["name"]=="Tommy Nobis" for r in retained)
            exact=collections.Counter(tuple(r[c] for c in reader.fieldnames) for r in retained)
            counts=collections.Counter(tuple(r[k] for k in keys) for r in retained)
            for suffix,records in [("",retained),("-unknown-year",quarantine)]:
                with (OUT/(slug+suffix+".csv")).open("w",encoding="utf-8",newline="") as f:
                    w=csv.DictWriter(f,fieldnames=reader.fieldnames);w.writeheader();w.writerows(records)
            annual=collections.Counter(int(r[ycol]) for r in retained)
            series.append({"id":slug,"source":b.BASE+"/data/"+slug,"download":url,"sha256":hashlib.sha256(raw).hexdigest(),"sourceRows":len(rows),"retainedRows":len(retained),"unknownYearRows":len(quarantine),"excludedAfter2025":excluded,"possibleExportTruncation":len(rows)==50000,"duplicateExactRows":sum(v-1 for v in exact.values()),"nonuniqueCandidateKeys":sum(v>1 for v in counts.values()),"firstYear":min(annual),"lastYear":max(annual),"annualCounts":dict(sorted(annual.items())),"scope":scope,"canonicalAggregationAllowed":False})
        except Exception as e:gaps.append({"id":slug,"error":repr(e)})
    report={"attribution":"CollegeFootballDigest, from Wikipedia contributors","license":"CC BY-SA 4.0","licenseUrl":"https://creativecommons.org/licenses/by-sa/4.0/","changes":"Preserved source columns through 2025, separated unknown-year records, excluded later years, audited duplicates and potential download cap.","validation":"Structural and selected benchmark checks, not source-by-source verification; raw rows not canonical totals.","series":series,"gaps":gaps,"productionPromotionAllowed":False}
    (OUT/"manifest.json").write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n")
    print("FOOTBALL_SCHOOL_HISTORY",json.dumps({"series":[{k:s[k] for k in ("id","sourceRows","retainedRows","unknownYearRows","excludedAfter2025","possibleExportTruncation","duplicateExactRows","nonuniqueCandidateKeys","firstYear","lastYear")} for s in series],"gaps":gaps,"productionPromotionAllowed":False}),flush=True)
    assert not gaps,gaps
if __name__=="__main__":main()
