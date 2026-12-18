#!/usr/bin/env python3
"""Compare Retrosheet observed AL/NL batting totals with Lahman season records."""
import collections,csv,gzip,hashlib,io,json,pathlib,urllib.request,urllib.error,urllib.robotparser
SRC=pathlib.Path("mlb-batting-franchise-career-staging")
OUT=pathlib.Path("mlb-batting-reference-audit")
BASE="https://raw.githubusercontent.com/corbtastik/lahman-baseball-db/main/"
UA="ManCaveSportsBookHistoryAudit/1.0"
MAP={"b_ab":"AB","b_r":"R","b_h":"H","b_d":"2B","b_t":"3B","b_hr":"HR","b_rbi":"RBI","b_sb":"SB","b_cs":"CS","b_w":"BB","b_k":"SO","b_iw":"IBB","b_hbp":"HBP","b_sh":"SH","b_sf":"SF","b_gdp":"GIDP"}
def main():
    OUT.mkdir(exist_ok=True)
    m=json.loads((SRC/"manifest.json").read_text())
    assert m["dataset"]=="batting" and m["sourceCalculationRun"]==48925582657 and m["identityRun"]==48926581014
    robot=urllib.robotparser.RobotFileParser()
    try:
        with urllib.request.urlopen(urllib.request.Request("https://raw.githubusercontent.com/robots.txt",headers={"User-Agent":UA}),timeout=30) as r:robot.parse(r.read().decode().splitlines())
    except urllib.error.HTTPError as e:
        if e.code!=404:raise
        robot.parse([])
    assets={}
    def fetch(name):
        url=BASE+name+".csv";assert robot.can_fetch(UA,url)
        with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":UA}),timeout=90) as r:b=r.read(60_000_001)
        assert len(b)<=60_000_000
        (OUT/(name+".csv")).write_bytes(b)
        assets[name]={"url":url,"sha256":hashlib.sha256(b).hexdigest(),"bytes":len(b)}
        return csv.DictReader(io.StringIO(b.decode("utf-8-sig")))
    ids=collections.defaultdict(set);rev=collections.defaultdict(set)
    people=fetch("People")
    assert {"playerID","retroID"}<=set(people.fieldnames or [])
    for r in people:
        if r["playerID"] and r["retroID"]:
            ids[r["retroID"]].add(r["playerID"]);rev[r["playerID"]].add(r["retroID"])
    cross={r:next(iter(v)) for r,v in ids.items() if len(v)==1 and len(rev[next(iter(v))])==1}
    ref=collections.defaultdict(lambda:[0,0,0])
    seen=set();issues=collections.Counter()
    batting=fetch("Batting")
    assert {"playerID","yearID","lgID","teamID","stint",*MAP.values()}<=set(batting.fieldnames or [])
    for r in batting:
        y=int(r["yearID"]);p=r["playerID"]
        if not 1895<=y<=2025 or r["lgID"] not in ("AL","NL"):continue
        key=(p,y,r["lgID"],r["teamID"],r["stint"])
        assert key not in seen,key
        seen.add(key)
        for field in MAP.values():
            a=ref[(p,y,field)];a[2]+=1
            v=r.get(field,"").strip()
            if v.isdigit():a[0]+=int(v);a[1]+=1
    counts=collections.Counter();by_metric=collections.Counter();by_year=collections.Counter();examples=collections.defaultdict(list);seen_obs=set();matched_ref=set()
    def compare():
        with gzip.open(SRC/"observed-totals.csv.gz","rt",encoding="utf-8",newline="") as f:
            for r in csv.DictReader(f):
                if r["leagueGameScope"]!="AL-NL-regular-observed" or r["scope"]!="player-season" or r["metric"] not in MAP:continue
                retro=r["playerId"];y=int(r["season"]);metric=r["metric"];v=int(r["total"]);p=cross.get(retro,"")
                key=(retro,y,metric);assert key not in seen_obs;seen_obs.add(key)
                refkey=(p,y,MAP[metric]);expected=None
                if not p:status="unresolved_player_crosswalk"
                elif refkey not in ref:status="no_reference_player_season"
                elif ref[refkey][1]!=ref[refkey][2]:status="incomplete_reference_metric"
                else:
                    expected=ref[refkey][0];matched_ref.add(refkey)
                    status="equal" if expected==v else "different"
                counts[status]+=1;by_metric[(metric,status)]+=1;by_year[(y,status)]+=1
                if status=="different" and len(examples[metric])<10:examples[metric].append({"retroId":retro,"lahmanId":p,"year":y,"observed":v,"reference":expected})
                yield (retro,p,y,metric,v,expected if expected is not None else "",v-expected if expected is not None else "",status,r["sourceRowsWithMetric"])
    with gzip.open(OUT/"player-season-comparison.csv.gz","wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(["retrosheetId","lahmanId","season","metric","observedTotal","referenceTotal","difference","status","observedSourceRows"]);w.writerows(compare())
    assert counts["equal"]>0 and counts["equal"]+counts["different"]>1000
    for key,(v,n,total) in ref.items():
        if n==total and key not in matched_ref:issues["reference_metric_without_comparable_observed_total"]+=1
    report={"sourceRollupRun":48927033000,"referenceAssets":assets,"oneToOnePlayerCrosswalks":len(cross),"comparisonCounts":dict(counts),"metrics":{k:{s:n for (metric,s),n in by_metric.items() if metric==k} for k in MAP},"byYear":{str(y):{s:n for (year,s),n in by_year.items() if year==y} for y in sorted({y for y,s in by_year})},"differenceExamples":dict(examples),"issues":dict(issues),"productionPromotionAllowed":False,"policy":"Exact one-to-one Retrosheet ID to Lahman playerID; AL/NL regular-season only, 1895–2025 reference. Compare additive totals only when all reference stints have numeric values. Equal values mean source agreement, not independent proof or completeness; sources may share provenance. Differences preserved and not corrected automatically. No rate comparisons or zero-filled missing stats."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    (OUT/"SOURCE-NOTICES.txt").write_text("Retrosheet: The information used here was obtained free of charge from and is copyrighted by Retrosheet. Interested parties may contact Retrosheet at 20 Sunset Rd., Newark, DE 19711.\nLahman Baseball Database: SABR and contributors; CC BY-SA 3.0, https://creativecommons.org/licenses/by-sa/3.0/ ; https://sabr.org/lahman-database/ . Transformed for comparison.\n")
    print("MLB_BATTING_REFERENCE_AUDIT",json.dumps({k:v for k,v in report.items() if k not in ("byYear","differenceExamples")}),flush=True)
if __name__=="__main__":main()
