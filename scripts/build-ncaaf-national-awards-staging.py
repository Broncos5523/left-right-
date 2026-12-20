#!/usr/bin/env python3
"""Stage official college football awards through completed 2025 season."""
import hashlib,json,pathlib,re,importlib.util
from urllib.error import HTTPError
from urllib.parse import urlsplit
spec=importlib.util.spec_from_file_location("usbwa",pathlib.Path(__file__).with_name("build-ncaab-usbwa-awards-staging.py"))
u=importlib.util.module_from_spec(spec);spec.loader.exec_module(u)
OUT=pathlib.Path("ncaaf-national-awards-staging")
GATORS="https://floridagators.com/news/2009/3/7/15522"
FANO="https://usbwa.com/fwaa/news/2025/12/12/utah-offensive-tackle-spencer-fano-wins-2025-outland-trophy"
CONFIG=[
 ("maxwell","Maxwell Award","https://maxwellfootballclub.substack.com/p/maxwell-award",1937,2025,None,{1937:"Clint Frank",1984:"Doug Flutie",1997:"Peyton Manning",2025:"Fernando Mendoza"},[(1953,"Johnny Lattner","Notre Dame",GATORS),(2008,"Tim Tebow","Florida",GATORS)]),
 ("outland","Outland Trophy","https://usbwa.com/fwaa/awards/outland-trophy",1946,2023,"ALL-TIME OUTLAND TROPHY WINNERS",{1946:"George Connor",1982:"Dave Rimington",1993:"Rob Waldrop",2023:"T'Vondre Sweat"},[(2024,"Kelvin Banks Jr.","Texas",FANO),(2025,"Spencer Fano","Utah",FANO)]),
 ("nagurski","FWAA Defensive Player of the Year / Bronko Nagurski Trophy","https://www.usbwa.com/fwaa/awards/bronko-nagurski-trophy",1993,2023,"ALL-TIME BRONKO NAGURSKI TROPHY WINNERS",{1993:"Rob Waldrop",1996:"Pat Fitzgerald",2014:"Scooby Wright III",2023:"Xavier Watts"},[(2024,"Kyle Kennard","South Carolina","https://usbwa.com/fwaa/news/2024/12/09/south-carolinas-kennard-wins-2024-bronko-nagurski-trophy"),(2025,"Jacob Rodriguez","Texas Tech","https://www.fwaa.com/fwaa/news/2025/12/08/texas-techs-rodriguez-wins-2025-bronko-nagurski-trophy")])
]
def get(url):
    p=urlsplit(url);robots=u.urllib.robotparser.RobotFileParser()
    try:robots.parse(u.get(f"{p.scheme}://{p.netloc}/robots.txt",500000).decode("utf-8").splitlines())
    except HTTPError as e:
        if e.code not in (404,410):raise
        robots.allow_all=True
    if not robots.can_fetch(u.UA,url):raise RuntimeError("Source access not permitted by robots policy")
    raw=u.get(url,6000000);parser=u.Text();parser.feed(raw.decode("utf-8"))
    return raw,"\n".join(" ".join(s.split()) for s in "".join(parser.parts).splitlines())
def main():
    series=[];gaps=[]
    for key,award,url,first,listed_last,heading,bench,extra in CONFIG:
        try:
            raw,body=get(url)
            if heading:body=body.split(heading,1)[1]
            rows={}
            for m in re.finditer(r"(?m)^\s*(\d{4})\s*[:–—-]\s*([^\n]+)",body):
                year=int(m[1]);v=m[2].strip()
                if not first<=year<=listed_last:continue
                if key=="nagurski" and year==2022 and v=="Will Anderson Jr. Alabama":v="Will Anderson Jr., Alabama"
                name,school=map(str.strip,v.rsplit(",",1))
                assert name and school and year not in rows,(year,v)
                rows[year]={"year":year,"recipient":name,"school":school,"source":url}
            # Source pages omit selected years. Supplements come from dated official
            # announcements reviewed separately; do not overwrite conflicting records.
            for y,n,s,src in extra:
                if y in rows:
                    assert rows[y]["recipient"]==n,(y,rows[y])
                else:rows[y]={"year":y,"recipient":n,"school":s,"source":src,"verificationMethod":"Manually reviewed official announcement"}
            assert set(rows)==set(range(first,2026)),(key,sorted(set(range(first,2026))-set(rows)),sorted(set(rows)-set(range(first,2026))))
            for y,n in bench.items():assert rows[y]["recipient"].replace("’","'")==n.replace("’","'"),(y,rows[y])
            series.append({"id":key,"award":award,"firstYear":first,"lastYear":2025,"source":url,"sourceSha256":hashlib.sha256(raw).hexdigest(),"rows":[rows[y] for y in sorted(rows)]})
        except Exception as e:gaps.append({"id":key,"error":repr(e)})
    OUT.mkdir(parents=True,exist_ok=True)
    report={"league":"NCAAF","seasonConvention":"Football season start year; 2026 season excluded from this batch.","series":series,"gaps":gaps,"productionPromotionAllowed":False,"policy":"Factual records, no inferred IDs, source labels retained. Publication review required."}
    (OUT/"awards.json").write_text(json.dumps(report,ensure_ascii=False,separators=(",",":"))+"\n")
    print("NCAAF_NATIONAL_AWARDS_STAGING",json.dumps({"series":[{"id":s["id"],"rows":len(s["rows"])} for s in series],"gaps":gaps,"productionPromotionAllowed":False}),flush=True)
    assert not gaps,gaps
if __name__=="__main__":main()
