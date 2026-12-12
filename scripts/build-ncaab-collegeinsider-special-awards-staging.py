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
        url="https://www.nolanrichardsonaward.com/" if key=="nolan-richardson" else ROOT+path
        try:
            policy=robots
            if key=="nolan-richardson":
                policy=u.urllib.robotparser.RobotFileParser()
                try:policy.parse(u.get("https://www.nolanrichardsonaward.com/robots.txt",500000).decode("utf-8").splitlines())
                except HTTPError as e:
                    if e.code not in (404,410):raise
                    policy.allow_all=True
            if not policy.can_fetch(u.UA,url):raise RuntimeError("Robots policy denies source")
            raw=u.get(url,4000000);p=u.Text();p.feed(raw.decode("utf-8"));body=" ".join("".join(p.parts).split())
            if key=="nolan-richardson":
                # Some page variants omit the previous-winners heading. Verify each
                # historical winner and school together with the year in either
                # the release summary or the linked chronological recipient list.
                assert re.search(re.escape(latest)+r" is the recipient of (?:the )?2026",body,re.I)
                assert re.search(re.escape(school)+r"[’']s "+re.escape(latest),body,re.I)
                expected=[(2024,"Jamal Shead","Houston",r"Jamal Shead"),(2025,"Henry Coleman III","Texas A&M",r"Henry Coleman,?\s+III")]
                rows=[]
                for year,name,team,pattern in expected:
                    pair=pattern+r"\s*,\s*"+re.escape(team)
                    assert re.search(pair+r"\s*\("+str(year)+r"\)",body,re.I) or re.search(str(year)+r":\s*"+pair,body,re.I),(year,name)
                    rows.append({"year":year,"recipient":name,"school":team})
                rows.append({"year":2026,"recipient":latest,"school":school})
                assert {r["year"] for r in rows}==set(range(first,2027)) and len(rows)==3
                series.append({"id":key,"award":award,"scope":scope,"source":url,"sourceSha256":hashlib.sha256(raw).hexdigest(),"firstYear":first,"lastYear":2026,"rows":rows,"sourceNotes":"Verify the chronological archive or dated winner summary, including punctuation variation in Henry Coleman III."})
                continue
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
