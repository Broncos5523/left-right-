#!/usr/bin/env python3
"""Validate official USBWA national coach history in staging."""
import hashlib,json,pathlib,re
import importlib.util
spec=importlib.util.spec_from_file_location("usbwa",pathlib.Path(__file__).with_name("build-ncaab-usbwa-awards-staging.py"))
mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
URL="https://www.usbwa.com/usbwa/news/2026/03/18/michigans-may-is-2025-26-henry-iba-award-winner"
OUT=pathlib.Path("ncaab-iba-awards-staging")
def main():
    robots=mod.urllib.robotparser.RobotFileParser()
    robots.parse(mod.get("https://www.usbwa.com/robots.txt",500000).decode("utf-8").splitlines())
    if not robots.can_fetch(mod.UA,URL):raise RuntimeError("Source access not permitted by robots policy")
    raw=mod.get(URL,4000000);parser=mod.Text();parser.feed(raw.decode("utf-8"));body="".join(parser.parts)
    body=re.sub(r"[ \t\u00a0]+"," ",body).split("ALL-TIME HENRY IBA AWARD WINNERS",1)[1]
    rows=[]
    for m in re.finditer(r"(?m)^\s*(\d{4})[-–](\d{2}|\d{4}):\s*([^\n]+)",body):
        y=int(m[1])+1
        assert int(m[2]) in (y,y%100)
        name,school_conference=(s.strip() for s in m[3].split(",",1))
        school,conference=re.fullmatch(r"(.+?)\s*\(([^()]+)\)",school_conference).groups()
        assert name and school and conference
        rows.append({"year":y,"recipient":name,"school":school,"conference":conference})
        if y==1959:break
    assert len(rows)==68 and {r["year"] for r in rows}==set(range(1959,2027))
    by_year={r["year"]:r for r in rows}
    for y,n in {1959:"Eddie Hickey",1960:"Pete Newell",1973:"John Wooden",1998:"Tom Izzo",2022:"Tommy Lloyd",2026:"Dusty May"}.items():
        assert by_year[y]["recipient"]==n,(y,by_year[y])
    rows.sort(key=lambda r:r["year"])
    report={"league":"NCAAB","source":URL,"sourceSha256":hashlib.sha256(raw).hexdigest(),"series":[{"id":"usbwa-coach","award":"Henry Iba Award","firstYear":1959,"lastYear":2026,"source":URL,"rows":rows}],"productionPromotionAllowed":False,"policy":"Source names and historical conference labels retained; no identity merging or spelling correction by guess. Publication rights review required."}
    OUT.mkdir(parents=True,exist_ok=True);(OUT/"awards.json").write_text(json.dumps(report,ensure_ascii=False,separators=(",",":"))+"\n")
    print("NCAAB_IBA_STAGING",json.dumps({"rows":len(rows),"firstYear":1959,"lastYear":2026,"gaps":[],"productionPromotionAllowed":False}),flush=True)
if __name__=="__main__":main()
