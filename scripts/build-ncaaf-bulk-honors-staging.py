#!/usr/bin/env python3
"""Stage licensed published CSV exports; preserve gaps, source identifiers and scope."""
import collections,csv,hashlib,io,json,pathlib,urllib.request,urllib.robotparser
from urllib.error import HTTPError
BASE="https://collegefootballdigest.com"
UA="ManCaveSportsBookHistoryAudit/1.0"
OUT=pathlib.Path("ncaaf-bulk-honors-staging")
CONFIG=[
 ("all-americans",2473,1890,2025,"season player school team_id position ord player_id",["season","ord"]),
 ("all-america-picks",33614,1891,2025,"season ord player school team_id position selector selector_name label team official consensus player_id",["season","ord"]),
 ("all-conference",25363,1914,2026,"season conference player school team_id position team consensus selectors ord player_id",["season","conference","ord"])
]
def fetch(url,limit):
    with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":UA}),timeout=60) as r:
        data=r.read(limit+1)
    if len(data)>limit:raise ValueError("export exceeds size limit")
    return data
def main():
    OUT.mkdir(exist_ok=True)
    robot=urllib.robotparser.RobotFileParser()
    try:robot.parse(fetch(BASE+"/robots.txt",500000).decode().splitlines())
    except HTTPError as e:
        if e.code not in (404,410):raise
        robot.allow_all=True
    series=[];gaps=[]
    for slug,expected,first,last,cols,keys in CONFIG:
        url=BASE+"/data/"+slug+".csv"
        try:
            if not robot.can_fetch(UA,url):raise RuntimeError("robots disallows export")
            data=fetch(url,20000000)
            reader=csv.DictReader(io.StringIO(data.decode("utf-8-sig")))
            assert set(cols.split())<=set(reader.fieldnames or []),reader.fieldnames
            rows=list(reader)
            assert all(None not in r and all(v is not None for v in r.values()) for r in rows),"malformed CSV"
            assert expected<=len(rows)<50000,(len(rows),expected)
            assert min(int(r["season"]) for r in rows)==first
            assert max(int(r["season"]) for r in rows)>=last
            assert all(r["player"].strip() and r["school"].strip() and r["position"].strip() for r in rows),"missing core values"
            assert len({tuple(r[k] for k in keys) for r in rows})==len(rows),"duplicate source keys"
            retained=[r for r in rows if int(r["season"])<=2025]
            by=collections.Counter(int(r["season"]) for r in retained)
            if slug=="all-america-picks":
                assert any(r["season"]=="2025" and r["player"]=="Fernando Mendoza" and r["selector"]=="AP" and r["team"]=="1" for r in retained)
            with (OUT/(slug+".csv")).open("w",newline="",encoding="utf-8") as out:
                w=csv.DictWriter(out,fieldnames=reader.fieldnames);w.writeheader();w.writerows(retained)
            series.append({"id":slug,"source":BASE+"/data/"+slug,"download":url,"sourceSha256":hashlib.sha256(data).hexdigest(),"sourceRows":len(rows),"retainedRows":len(retained),"excludedAfter2025":len(rows)-len(retained),"annualCounts":dict(sorted(by.items())),"missingYearsInScope":sorted(set(range(1889 if slug=="all-americans" else first,2026))-set(by)),"coverage":"partial source extract; not verified complete against NCAA or each selector","identityPolicy":"external IDs only; no automatic merge into canonical identities"})
        except Exception as e:gaps.append({"id":slug,"error":repr(e)})
    report={"league":"NCAAF","attribution":"CollegeFootballDigest, from Wikipedia contributors","license":"CC BY-SA 4.0","licenseUrl":"https://creativecommons.org/licenses/by-sa/4.0/","changes":"Retained original columns and records through 2025; excluded later seasons. Separate tables; overlaps are not unique people or distinct awards.","knownLimitations":["Consensus export starts in 1890, not 1889; 2025 quarterback missing in consensus export but appears in selector-specific records.","Selection flags are source article annotations, not independent NCAA verification.","Source conference and selector coverage is incomplete."],"productionPromotionAllowed":False,"series":series,"gaps":gaps}
    (OUT/"manifest.json").write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n")
    print("NCAAF_BULK_HONORS",json.dumps({"series":[{k:s[k] for k in ("id","sourceRows","retainedRows","excludedAfter2025","missingYearsInScope")} for s in series],"gaps":gaps,"productionPromotionAllowed":False}),flush=True)
    assert not gaps,gaps
if __name__=="__main__":main()
