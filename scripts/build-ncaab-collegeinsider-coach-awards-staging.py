#!/usr/bin/env python3
"""Stage CollegeInsider coaching honors using complete chronological winner lists."""
import hashlib,json,pathlib,re,importlib.util
from urllib.error import HTTPError
from urllib.parse import urlsplit
spec=importlib.util.spec_from_file_location("usbwa",pathlib.Path(__file__).with_name("build-ncaab-usbwa-awards-staging.py"))
u=importlib.util.module_from_spec(spec);spec.loader.exec_module(u)
OUT=pathlib.Path("ncaab-collegeinsider-coach-awards-staging")
CONFIG=[
 ("skip-prosser","Skip Prosser Award","https://www.collegeinsider.com/spa/",2008,"Chris Holtmann","DePaul",{2008:"Mike Brey",2025:"Mark Byington"}),
 ("joe-b-hall","Joe B. Hall Award","https://collegeinsider.com/joeb/",2012,"Jai Lucas","Miami",{2012:"Steve Prohm",2025:"Ben McCollum"}),
 ("ben-jobe","Ben Jobe Award","https://www.collegeinsider.com/jobe/",2010,"Antoine Pettway","Kennesaw State",{2010:"Ed Cooley",2011:"Cuonzo Martin",2012:"Sean Woods",2013:"Kevin Ollie",2014:"Willis Wilson",2015:"Bobby Collins",2016:"Dana Ford",2025:"Chris Crutchfield"})
]
def main():
    series=[];gaps=[]
    for key,award,url,first,latest,school,bench in CONFIG:
        try:
            p=urlsplit(url);robots=u.urllib.robotparser.RobotFileParser()
            try:robots.parse(u.get(f"{p.scheme}://{p.netloc}/robots.txt",500000).decode("utf-8").splitlines())
            except HTTPError as e:
                if e.code not in (404,410):raise
                robots.allow_all=True
            if not robots.can_fetch(u.UA,url):raise RuntimeError("Robots policy denies source")
            raw=u.get(url,4000000);p=u.Text();p.feed(raw.decode("utf-8"));body=" ".join("".join(p.parts).split())
            before,after=body.split("PREVIOUS AWARD WINNERS",1)
            assert re.search(re.escape(latest)+r" is the recipient of the 2026",before,re.I)
            start=after.index("2025:")
            end=after.index("The "+award.split(" Award")[0]+" award is presented",start) if "The "+award.split(" Award")[0]+" award is presented" in after[start:] else -1
            tail=after[start:end] if end!=-1 else after[start:]
            pattern=r"(?<!\d)(20\d{2}):\s*(.+?)(?=\s+20\d{2}:|$)"
            rows=[]
            for m in re.finditer(pattern,tail):
                year=int(m[1])
                if not first<=year<=2025:break
                value=m[2].strip()
                if year==first:value=re.split(r"\s+The .+? award",value,1,flags=re.I)[0].strip()
                name,team=map(str.strip,value.rsplit(",",1))
                assert name and team and len(team)<90,(year,value)
                rows.append({"year":year,"recipient":name,"school":team})
                if year==first:break
            assert len(rows)==2026-first and {r["year"] for r in rows}==set(range(first,2026))
            by={r["year"]:r for r in rows}
            for y,n in bench.items():assert by[y]["recipient"]==n,(y,by[y])
            rows.append({"year":2026,"recipient":latest,"school":school})
            entry={"id":key,"award":award,"source":url,"sourceSha256":hashlib.sha256(raw).hexdigest(),"firstYear":first,"lastYear":2026,"rows":sorted(rows,key=lambda r:r["year"])}
            if key=="ben-jobe":
                entry["sourceNotes"]="Chronological list takes precedence over conflicting summary years. 2010–2019 checked against NCAA coaching honors and dated award announcements."
                entry["corroboratingSources"]=["https://s3.amazonaws.com/fs.ncaa.org/Docs/stats/m_basketball_RB/Coaches.pdf","https://www.benjobeaward.com/awards/28/Willis-Wilson-Ben-Jobe-Award","https://www.benjobeaward.com/awards/10/Kevin-Ollie-2013-Ben-Jobe-Award","https://www.benjobeaward.com/2012.php"]
            series.append(entry)
        except Exception as e:gaps.append({"id":key,"error":repr(e)})
    OUT.mkdir(parents=True,exist_ok=True)
    report={"league":"NCAAB","series":series,"gaps":gaps,"productionPromotionAllowed":False,"policy":"Source labels retained; no inferred identity merges. Publication review required."}
    (OUT/"awards.json").write_text(json.dumps(report,ensure_ascii=False,separators=(",",":"))+"\n")
    print("NCAAB_CI_COACH_STAGING",json.dumps({"series":[{"id":s["id"],"rows":len(s["rows"])} for s in series],"gaps":gaps,"productionPromotionAllowed":False}),flush=True)
    assert not gaps,gaps
if __name__=="__main__":main()
