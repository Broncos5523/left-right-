#!/usr/bin/env python3
"""Stage Riley Wallace, Nolan Richardson and cross-division McLendon awards."""
import hashlib,json,pathlib,re,importlib.util
from urllib.error import HTTPError
spec=importlib.util.spec_from_file_location("usbwa",pathlib.Path(__file__).with_name("build-ncaab-usbwa-awards-staging.py"))
u=importlib.util.module_from_spec(spec);spec.loader.exec_module(u)
ROOT="https://collegeinsider.com"
OUT=pathlib.Path("ncaab-collegeinsider-special-awards-staging")
CONFIG=[
 ("riley-wallace","Riley Wallace Award","/rileywallace/",2015,"Yaxel Lendeborg","Michigan","NCAA Division I",{2015:"Mike Myers",2024:"Dalton Knecht",2025:"JT Toppin"}),
 ("nolan-richardson","Nolan Richardson Award","/nolanrichardson/",2024,"Bryce Harris","Howard","NCAA Division I",{2024:"Jamal Shead",2025:"Henry Coleman III"}),
 ("john-mclendon","John McLendon Award","/mclendon/",2012,"Travis Steele","Miami","All college levels: NCAA DI, DII, DIII, NAIA, NJCAA",{2012:"Horace Broadnax",2019:"Ben McCollum",2025:"Jon Scheyer"})
]
def main():
    robots=u.urllib.robotparser.RobotFileParser()
    try:robots.parse(u.get(ROOT+"/robots.txt",500000).decode("utf-8").splitlines())
    except HTTPError as e:
        if e.code not in (404,410):raise
        robots.allow_all=True
    series=[];gaps=[]
    for key,award,path,first,latest,school,scope,bench in CONFIG:
        url=ROOT+path
        try:
            if key=="nolan-richardson":
                # The award site currently returns HTTP 500. Use individually
                # reviewed university announcements, not another scraping retry.
                rows=[
                    {"year":2024,"recipient":"Jamal Shead","school":"Houston","source":"https://uhcougars.com/news/2024/4/3/mens-basketball-jamal-shead-receives-nolan-richardson-award"},
                    {"year":2025,"recipient":"Henry Coleman III","school":"Texas A&M","source":"https://12thman.com/news/2025/04/3/coleman-receives-2025-nolan-richardson-player-of-the-year-award"},
                    {"year":2026,"recipient":"Bryce Harris","school":"Howard","source":"https://hubison.com/news/2026/4/2/mens-basketball-harris-wins-nolan-richardson-award.aspx"}
                ]
                assert len(rows)==3 and {r["year"] for r in rows}==set(range(first,2027))
                assert all(r["source"].startswith("https://") for r in rows)
                series.append({"id":key,"award":award,"scope":scope,"source":"Official university athletics announcements; per-row citations","firstYear":first,"lastYear":2026,"rows":rows,"verificationMethod":"Manually reviewed dated university announcements; automated structural validation only","sourceNotes":"Award website returned HTTP 500; no automated fetch or bypass attempted here."})
                continue
            if not robots.can_fetch(u.UA,url):raise RuntimeError("Robots policy denies source")
            raw=u.get(url,4000000);p=u.Text();p.feed(raw.decode("utf-8"));body=" ".join("".join(p.parts).split())
            before,after=body.split("PREVIOUS AWARD WINNERS",1)
            assert re.search(re.escape(latest)+r" is the recipient of (?:the )?2026",before,re.I)
            assert re.search(re.escape(school)+r"[’']s "+re.escape(latest),before,re.I)
            section=after.split("ABOUT COLLEGEINSIDER.COM",1)[0]
            if key=="riley-wallace":section=re.split(r"\.\s+The Riley Wallace award",section,1,flags=re.I)[0]
            rows=[]
            for value in section.strip().rstrip(".").split(";"):
                m=re.fullmatch(r"\s*(.+),\s*([^,]+?)\s*\((\d{4})\)\s*",value)
                assert m,value
                name,team,year=m.groups()
                rows.append({"year":int(year),"recipient":name.strip(),"school":team.strip()})
            rows.append({"year":2026,"recipient":latest,"school":school})
            assert len(rows)==2027-first and {r["year"] for r in rows}==set(range(first,2027))
            by={r["year"]:r for r in rows}
            for y,n in bench.items():assert by[y]["recipient"]==n,(y,by[y])
            if key=="john-mclendon":
                by[2019]["competitionLevel"]="NCAA Division II"
            series.append({"id":key,"award":award,"scope":scope,"source":url,"sourceSha256":hashlib.sha256(raw).hexdigest(),"firstYear":first,"lastYear":2026,"rows":sorted(rows,key=lambda r:r["year"]),"sourceNotes":"Use dated 2026 announcement body rather than Riley Wallace headline's 2025 typo. Preserve historical school labels; cross-division awards must not be counted as exclusively DI."})
        except Exception as e:gaps.append({"id":key,"error":repr(e)})
    OUT.mkdir(parents=True,exist_ok=True)
    report={"league":"NCAAB","series":series,"gaps":gaps,"productionPromotionAllowed":False,"policy":"Factual award results; no inferred identities. Publication review required."}
    (OUT/"awards.json").write_text(json.dumps(report,ensure_ascii=False,separators=(",",":"))+"\n")
    print("NCAAB_CI_SPECIAL_STAGING",json.dumps({"series":[{"id":s["id"],"rows":len(s["rows"]),"scope":s["scope"]} for s in series],"gaps":gaps,"productionPromotionAllowed":False}),flush=True)
    assert not gaps,gaps
if __name__=="__main__":main()
