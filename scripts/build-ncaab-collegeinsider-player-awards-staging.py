#!/usr/bin/env python3
"""Stage three additional CollegeInsider men's awards from past-recipient lists."""
import hashlib,json,pathlib,re,importlib.util
from urllib.error import HTTPError
from urllib.parse import urlsplit
spec=importlib.util.spec_from_file_location("usbwa",pathlib.Path(__file__).with_name("build-ncaab-usbwa-awards-staging.py"))
u=importlib.util.module_from_spec(spec);spec.loader.exec_module(u)
OUT=pathlib.Path("ncaab-collegeinsider-player-awards-staging")
CONFIG=[
 ("lou-henson","Lou Henson Award","https://collegeinsider.com/henson/",2010,"Austin Benigni","Navy",{2010:"Keith Benson",2023:"Jordan Brown",2025:"Brian Moore, Jr."}),
 ("lefty-driesell","Lefty Driesell Award","https://www.collegeinsider.com/lefty/",2010,"Maliq Brown","Duke",{2010:"Jarvis Varnado",2017:"Jevon Carter",2018:"Jevon Carter",2024:"Boo Buie"}),
 ("kyle-macy","Kyle Macy Award","https://www.collegeinsider.com/macy/",2012,"Cameron Boozer","Duke",{2012:"Anthony Davis",2019:"Zion Williamson",2025:"Cooper Flagg"})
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
            assert re.search(re.escape(latest)+r" is the recipient of the 2026",before,re.I),(key,"2026 winner not confirmed in release")
            section=after.split("ABOUT COLLEGEINSIDER.COM",1)[0] if "ABOUT COLLEGEINSIDER.COM" in after else after
            # The separate chronological list corrects punctuation and missing school fields in the summary.
            pattern=r"(?<!\d)(20\d{2})\s*[:;]?\s+(.+?)(?=\s+20\d{2}\s*[:;]?\s+|$)"
            tail=after[after.find("2025:"):] if "2025:" in after else ""
            assert tail
            matches=list(re.finditer(pattern,tail));rows=[]
            for m in matches:
                year=int(m[1])
                if not first<=year<=2025:break
                value=m[2].strip()
                if year==first:
                    value=re.split(r"\s+The (?:Lou Henson|Lefty Driesell|Kyle Macy) award",value,1,flags=re.I)[0]
                if key=="lefty-driesell" and year==2021:value=value.replace("Mitchell:","Mitchell,")
                name,team=map(str.strip,value.rsplit(",",1))
                assert name and team and len(team)<90,(year,value)
                rows.append({"year":year,"recipient":name,"school":team})
                if year==first:break
            assert len(rows)==2026-first and {r["year"] for r in rows}==set(range(first,2026)),(key,[r["year"] for r in rows])
            by={r["year"]:r for r in rows}
            for y,n in bench.items():assert by[y]["recipient"]==n,(y,by[y])
            rows.append({"year":2026,"recipient":latest,"school":school})
            series.append({"id":key,"award":award,"source":url,"sourceSha256":hashlib.sha256(raw).hexdigest(),"firstYear":first,"lastYear":2026,"rows":sorted(rows,key=lambda r:r["year"]),"sourceNotes":"Use past-recipient list for earlier years and dated release for 2026; Lefty page headline incorrectly says 2025, body explicitly says 2026. Preserve name variants without merging."})
        except Exception as e:gaps.append({"id":key,"error":repr(e)})
    OUT.mkdir(parents=True,exist_ok=True)
    report={"league":"NCAAB","series":series,"gaps":gaps,"productionPromotionAllowed":False,"policy":"Source labels and verified factual award records only; publication review required."}
    (OUT/"awards.json").write_text(json.dumps(report,ensure_ascii=False,separators=(",",":"))+"\n")
    print("NCAAB_CI_PLAYER_STAGING",json.dumps({"series":[{"id":s["id"],"rows":len(s["rows"])} for s in series],"gaps":gaps,"productionPromotionAllowed":False}),flush=True)
    assert not gaps,gaps
if __name__=="__main__":main()
