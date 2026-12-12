#!/usr/bin/env python3
"""Stage three national positional award histories, with attribution."""
import hashlib,json,pathlib,re,importlib.util
root=pathlib.Path(__file__).parent
def load(n,p):
    spec=importlib.util.spec_from_file_location(n,root/p);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
n=load("national","build-ncaaf-national-awards-staging.py")
t=load("tables","build-ncaab-championship-staging.py")
OUT=pathlib.Path("ncaaf-offensive-awards-staging")
CONFIG=[
 ("davey-obrien","Davey O'Brien National Quarterback Award","Davey_O%27Brien_Award",1981,{"1981":"Jim McMahon","1990":"Ty Detmer","1991":"Ty Detmer","2025":"Fernando Mendoza"},"https://www.daveyobrienaward.com/national-quarterback-award"),
 ("doak-walker","Doak Walker Award","Doak_Walker_Award",1990,{"1990":"Greg Lewis","1997":"Ricky Williams","1998":"Ricky Williams","2025":"Jeremiyah Love"},"https://www.smu.edu/doakwalkeraward/pastrecipients"),
 ("biletnikoff","Fred Biletnikoff Award","Fred_Biletnikoff_Award",1994,{"1994":"Bobby Engram","1997":"Randy Moss","2008":"Michael Crabtree","2025":"Makai Lemon"},"https://biletnikoffaward.com/ba-winners/")
]
def clean(s):
    return re.sub(r"\s*\(\d+\)\s*$","",re.sub(r"\[\d+\]","",s)).strip()
def main():
    series=[];gaps=[]
    for key,award,slug,first,bench,official in CONFIG:
        url="https://en.wikipedia.org/wiki/"+slug
        try:
            raw,_=n.get(url);parser=t.Tables();parser.feed(raw.decode("utf-8"))
            candidates=[]
            for table in parser.tables:
                rows=[]
                for r in table:
                    if len(r)<3 or not re.fullmatch(r"\d{4}",r[0]):continue
                    y=int(r[0])
                    if not first<=y<=2025:continue
                    rows.append({"year":y,"recipient":clean(r[1]),"school":clean(r[2])})
                if len(rows)==2026-first and {r["year"] for r in rows}==set(range(first,2026)):candidates.append(rows)
            assert len(candidates)==1,(key,len(candidates))
            rows=sorted(candidates[0],key=lambda r:r["year"]);by={r["year"]:r for r in rows}
            for y,name in bench.items():assert by[int(y)]["recipient"]==name,(key,y,by[int(y)])
            assert all(r["recipient"] and r["school"] for r in rows)
            series.append({"id":key,"award":award,"firstYear":first,"lastYear":2025,"source":url,"sourceSha256":hashlib.sha256(raw).hexdigest(),"officialReference":official,"rows":rows,"scope":"National award only; pre-1981 regional O'Brien trophy excluded." if key=="davey-obrien" else "National award"})
        except Exception as e:gaps.append({"id":key,"error":repr(e)})
    OUT.mkdir(parents=True,exist_ok=True)
    report={"league":"NCAAF","sourceAttribution":"Wikipedia contributors","license":"CC BY-SA 4.0","licenseUrl":"https://creativecommons.org/licenses/by-sa/4.0/","changes":"Extracted year, winner and school, removed repeat-win counters, excluded seasons after 2025. Official references for corroboration; not every row independently verified.","series":series,"gaps":gaps,"productionPromotionAllowed":False}
    (OUT/"awards.json").write_text(json.dumps(report,ensure_ascii=False,separators=(",",":"))+"\n")
    print("NCAAF_OFFENSIVE_AWARDS_STAGING",json.dumps({"series":[{"id":s["id"],"rows":len(s["rows"])} for s in series],"gaps":gaps,"productionPromotionAllowed":False}),flush=True)
    assert not gaps,gaps
if __name__=="__main__":main()
