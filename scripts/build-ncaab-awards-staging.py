#!/usr/bin/env python3
"""Stage men's college Naismith awards from the awarding organization's factual records."""
import collections,hashlib,json,pathlib,re,urllib.request,urllib.robotparser,importlib.util
spec=importlib.util.spec_from_file_location("tables",pathlib.Path(__file__).with_name("build-ncaab-championship-staging.py"))
mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
URL="https://naismithtrophy.com/winners/"
UA="ManCaveSportsBookHistoryAudit/1.0"
OUT=pathlib.Path("ncaab-awards-staging")
CONFIG=[
 ("naismith-player","Naismith Men's Player of the Year",1969,2026,{1969:"Lew Alcindor",1984:"Michael Jordan",2024:"Zach Edey",2026:"Cameron Boozer"}),
 ("naismith-coach","Naismith Men's Coach of the Year",1987,2026,{1987:"Bob Knight",1999:"Mike Krzyzewski",2024:"Dan Hurley",2026:"Tommy Lloyd"}),
 ("naismith-defense","Naismith Men's Defensive Player of the Year",2018,2026,{2018:"Jevon Carter",2024:"Jamal Shead",2026:"Rueben Chinyelu"})
]
def main():
    req=urllib.request.Request("https://naismithtrophy.com/robots.txt",headers={"User-Agent":UA})
    with urllib.request.urlopen(req,timeout=30) as r:robots_text=r.read(500001).decode("utf-8")
    assert len(robots_text)<=500000
    robots=urllib.robotparser.RobotFileParser();robots.parse(robots_text.splitlines())
    if not robots.can_fetch(UA,URL):raise RuntimeError("Source access not permitted by robots policy")
    with urllib.request.urlopen(urllib.request.Request(URL,headers={"User-Agent":UA}),timeout=45) as r:raw=r.read(4000001)
    assert len(raw)<=4000000
    parser=mod.Tables();parser.feed(raw.decode("utf-8"));series=[];gaps=[]
    for key,award,first,last,bench in CONFIG:
        candidates=[]
        for table in parser.tables:
            rows=[{"year":int(r[0]),"recipient":r[1],"school":r[2]} for r in table if len(r)==3 and re.fullmatch(r"\d{4}",r[0])]
            by_year={r["year"]:r for r in rows}
            if len(rows)!=len(by_year) or set(by_year)!=set(range(first,last+1)):continue
            if any(by_year[y]["recipient"]!=name for y,name in bench.items()):continue
            if any(not r["recipient"] or not r["school"] for r in rows):continue
            candidates.append(sorted(rows,key=lambda r:r["year"]))
        if len(candidates)!=1:
            gaps.append({"id":key,"reason":"Missing or ambiguous complete table","candidateTables":len(candidates)});continue
        rows=candidates[0]
        series.append({"id":key,"award":award,"firstYear":first,"lastYear":last,"source":URL,"rows":rows})
    report={"league":"NCAAB","source":URL,"sourceSha256":hashlib.sha256(raw).hexdigest(),"series":series,"gaps":gaps,"productionPromotionAllowed":False,"policy":"Factual award year, recipient and school from awarding organization. Source labels retained. No player or coach identity merge by name. Only complete series with benchmark verification accepted. Publication rights review required."}
    OUT.mkdir(parents=True,exist_ok=True);(OUT/"awards.json").write_text(json.dumps(report,ensure_ascii=False,separators=(",",":"))+"\n")
    print("NCAAB_AWARDS_STAGING",json.dumps({"series":[{"id":s["id"],"firstYear":s["firstYear"],"lastYear":s["lastYear"],"rows":len(s["rows"])} for s in series],"gaps":gaps,"productionPromotionAllowed":False},sort_keys=True),flush=True)
    assert len(series)==len(CONFIG),gaps
if __name__=="__main__":main()
