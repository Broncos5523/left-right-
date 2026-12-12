#!/usr/bin/env python3
"""Stage licensed standings, titles, HBCU history and Heisman ballots through 2025."""
import collections,csv,hashlib,io,json,pathlib,importlib.util,urllib.robotparser
from urllib.error import HTTPError
spec=importlib.util.spec_from_file_location("bulk",pathlib.Path(__file__).with_name("build-ncaaf-bulk-honors-staging.py"))
b=importlib.util.module_from_spec(spec);spec.loader.exec_module(b)
OUT=pathlib.Path("ncaaf-conference-title-history-staging")
CONFIG=[
 ("standings","season","template ord season conference_id conference_text lineage division place tied team_id team_text conf_w conf_l conf_t w l t rank conf_champ co_champions div_champ champ_participant playoff natl_champ marked",["template","ord"],1869,2025,"Source-reported standings, all divisions including junior college and independents; not recomputed from games."),
 ("titles","season","team_id kind conference conference_article division season level",["team_id","kind","conference","division","season"],1888,2025,"Conference and division championships from program infoboxes; not necessarily complete."),
 ("national-titles","season","school team_id season",["school","season"],1869,2025,"School-claimed national titles, not a single official FBS champion list."),
 ("hbcu-titles","season","season ord team_id school record coach coach_id selectors note",["season","ord"],1920,2025,"Black college championship selections with multiple selectors and division distinctions."),
 ("heisman-voting","season","season ord player school team_id position first second third points player_id",["season","ord"],1935,2025,"Source-reported voting; missing ballots remain missing, not zero."),
 ("hbcu-hall-of-fame","class_year","class_year ord name kind position years article college_hof pro_hof player_id coach_id",["class_year","ord"],2010,2025,"Black College Football Hall of Fame players, coaches and contributors; distinct from other halls.")
]
def main():
    OUT.mkdir(exist_ok=True)
    robot=urllib.robotparser.RobotFileParser()
    try:robot.parse(b.fetch(b.BASE+"/robots.txt",500000).decode().splitlines())
    except HTTPError as e:
        if e.code not in (404,410):raise
        robot.allow_all=True
    series=[];gaps=[]
    for slug,ycol,cols,keys,first,last,scope in CONFIG:
        try:
            # Explicit season-range filters are advertised by the source. No unfiltered
            # truncated standings download and no attempts to access restricted datasets.
            parts=[(1869,1979),(1980,2009),(2010,2025)] if slug=="standings" else [None]
            rows=[];hashes=[];fields=None;excluded=0
            for bounds in parts:
                url=b.BASE+"/data/"+slug+".csv"+("?season=%d-%d"%bounds if bounds else "")
                if not robot.can_fetch(b.UA,url):raise RuntimeError("robots disallows export")
                data=b.fetch(url,20000000)
                reader=csv.DictReader(io.StringIO(data.decode("utf-8-sig")))
                assert set(cols.split())<=set(reader.fieldnames or []),reader.fieldnames
                if fields is None:fields=reader.fieldnames
                assert fields==reader.fieldnames
                chunk=list(reader)
                assert 0<len(chunk)<50000,("empty or capped export",url,len(chunk))
                assert all(None not in r and all(v is not None for v in r.values()) for r in chunk)
                if bounds:assert all(bounds[0]<=int(r[ycol])<=bounds[1] for r in chunk),("season filter not respected",url)
                hashes.append({"url":url,"sha256":hashlib.sha256(data).hexdigest(),"rows":len(chunk)})
                excluded+=sum(int(r[ycol])>last for r in chunk)
                rows.extend(r for r in chunk if first<=int(r[ycol])<=last)
            by=collections.Counter(int(r[ycol]) for r in rows)
            assert min(by)==first and max(by)==last,(min(by),max(by))
            exact=collections.Counter(tuple(r[c] for c in fields) for r in rows)
            keycounts=collections.Counter(tuple(r[k] for k in keys) for r in rows)
            assert not any(v>1 for v in exact.values()),"exact duplicate rows"
            if slug=="standings":
                assert len(rows)>65000
                assert all(r["template"] and r["team_text"] for r in rows)
                assert any(r["season"]=="2023" and r["team_text"]=="Michigan" and r["natl_champ"]=="1" for r in rows)
            if slug=="heisman-voting":
                for y,name in [(1935,"Jay Berwanger"),(2025,"Fernando Mendoza")]:
                    assert any(int(r[ycol])==y and r["ord"]=="1" and r["player"]==name for r in rows)
            if slug=="national-titles":
                assert any(r["season"]=="1997" and r["school"]=="Michigan" for r in rows) and any(r["season"]=="1997" and r["school"]=="Nebraska" for r in rows)
            with (OUT/(slug+".csv")).open("w",encoding="utf-8",newline="") as f:
                w=csv.DictWriter(f,fieldnames=fields);w.writeheader();w.writerows(rows)
            series.append({"id":slug,"source":b.BASE+"/data/"+slug,"downloads":hashes,"retainedRows":len(rows),"excludedAfter2025":excluded,"firstYear":min(by),"lastYear":max(by),"missingYearsInScope":sorted(set(range(first,last+1))-set(by)),"annualCounts":dict(sorted(by.items())),"nonuniqueCandidateKeys":sum(v>1 for v in keycounts.values()),"scope":scope,"canonicalAggregationAllowed":False})
        except Exception as e:gaps.append({"id":slug,"error":repr(e)})
    report={"league":"NCAAF","attribution":"CollegeFootballDigest, from Wikipedia contributors","license":"CC BY-SA 4.0","licenseUrl":"https://creativecommons.org/licenses/by-sa/4.0/","changes":"Retained published columns through 2025, audited source keys and annual coverage. Preserve vacatur notes and co-championship flags. No automatic identity resolution.","validation":"Structural and benchmark checks only; not independent reconciliation against official records.","series":series,"gaps":gaps,"productionPromotionAllowed":False}
    (OUT/"manifest.json").write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n")
    print("NCAAF_CONFERENCE_TITLE_HISTORY",json.dumps({"series":[{k:s[k] for k in ("id","retainedRows","excludedAfter2025","firstYear","lastYear","missingYearsInScope","nonuniqueCandidateKeys")} for s in series],"gaps":gaps,"productionPromotionAllowed":False}),flush=True)
    assert not gaps,gaps
if __name__=="__main__":main()
