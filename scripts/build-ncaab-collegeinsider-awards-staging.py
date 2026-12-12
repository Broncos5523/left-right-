#!/usr/bin/env python3
"""Stage official CollegeInsider award histories with complete season checks."""
import hashlib,json,pathlib,re,importlib.util
from urllib.error import HTTPError
spec=importlib.util.spec_from_file_location("usbwa",pathlib.Path(__file__).with_name("build-ncaab-usbwa-awards-staging.py"))
u=importlib.util.module_from_spec(spec);spec.loader.exec_module(u)
OUT=pathlib.Path("ncaab-collegeinsider-awards-staging")
ROOT="https://collegeinsider.com"
CONFIG=[
 ("lute-olson","Lute Olson Award","/lute/",2010,"Cameron Boozer","Duke",{2010:"Sherron Collins",2012:"Doug McDermott",2025:"Cooper Flagg"}),
 ("jim-phelan","Jim Phelan Award","/phelanaward/",2003,"Johnny Dawkins","UCF",{2003:"Mark Slonaker",2009:"John Calipari",2025:"Chris Beard"})
]
def main():
    robots=u.urllib.robotparser.RobotFileParser()
    try:robots.parse(u.get(ROOT+"/robots.txt",500000).decode("utf-8").splitlines())
    except HTTPError as e:
        if e.code not in (404,410):raise
        robots.allow_all=True
    series=[];gaps=[]
    for key,award,path,first,latest,school,bench in CONFIG:
        url=ROOT+path
        try:
            if not robots.can_fetch(u.UA,url):raise RuntimeError("Robots policy denies source")
            raw=u.get(url,4000000);p=u.Text();p.feed(raw.decode("utf-8"));body=" ".join("".join(p.parts).split())
            before,after=body.split("PREVIOUS AWARD WINNERS",1)
            section=after.split("ABOUT COLLEGEINSIDER.COM",1)[0].strip().rstrip(".")
            assert re.search(r"\b"+re.escape(latest)+r"\b",before,re.I) and re.search(r"\b2026\b",before)
            rows=[]
            for s in section.split(";"):
                m=re.fullmatch(r"\s*(.+),\s*([^,]+?)\s*\((\d{4})\)\s*\.?\s*",s)
                assert m,s
                name,team,year=m.groups();rows.append({"year":int(year),"recipient":name.strip(),"school":team.strip()})
            rows.append({"year":2026,"recipient":latest,"school":school})
            assert len(rows)==2027-first and {r["year"] for r in rows}==set(range(first,2027))
            by={r["year"]:r for r in rows}
            for y,n in bench.items():assert by[y]["recipient"]==n,(y,by[y])
            series.append({"id":key,"award":award,"source":url,"sourceSha256":hashlib.sha256(raw).hexdigest(),"firstYear":first,"lastYear":2026,"rows":sorted(rows,key=lambda x:x["year"])})
        except Exception as e:gaps.append({"id":key,"error":str(e)})
    OUT.mkdir(parents=True,exist_ok=True)
    report={"league":"NCAAB","series":series,"gaps":gaps,"productionPromotionAllowed":False,"policy":"Factual award records, source labels retained; no identity merges. Publication review required. Source labels include historical award predecessors where listed by organizer."}
    (OUT/"awards.json").write_text(json.dumps(report,ensure_ascii=False,separators=(",",":"))+"\n")
    print("NCAAB_COLLEGEINSIDER_STAGING",json.dumps({"series":[{"id":s["id"],"rows":len(s["rows"]),"firstYear":s["firstYear"],"lastYear":s["lastYear"]} for s in series],"gaps":gaps,"productionPromotionAllowed":False}),flush=True)
    assert not gaps,gaps
if __name__=="__main__":main()
