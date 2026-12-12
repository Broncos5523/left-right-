#!/usr/bin/env python3
"""Stage national and FCS football award histories with explicit no-award seasons."""
import collections,hashlib,json,pathlib,re,importlib.util,io
import pandas as pd
spec=importlib.util.spec_from_file_location("national",pathlib.Path(__file__).with_name("build-ncaaf-national-awards-staging.py"))
n=importlib.util.module_from_spec(spec);spec.loader.exec_module(n)
OUT=pathlib.Path("ncaaf-special-coach-awards-staging")
CONFIG=[
 ("walter-camp","Walter Camp Player of the Year","Walter_Camp_Award",1967,3,{1967:"O. J. Simpson",2024:"Travis Hunter",2025:"Fernando Mendoza"},[],"National player"),
 ("lou-groza","Lou Groza Award","Lou_Groza_Award",1992,2,{1992:"Joe Allison",2025:"Tate Sandell"},[],"Placekicker"),
 ("ray-guy","Ray Guy Award","Ray_Guy_Award",2000,2,{2000:"Kevin Stemke",2025:"Brett Thorson"},[],"FBS punter"),
 ("fcs-punter","FCS Punter of the Year","Ray_Guy_Award",2019,2,{2019:"Alex Pechin",2025:"James Platte"},[],"FCS punter"),
 ("ted-hendricks","Ted Hendricks Award","Ted_Hendricks_Award",2002,2,{2002:"Terrell Suggs",2022:"Caleb Murphy",2025:"Rueben Bain Jr."},[2020],"Cross-division defensive end"),
 ("walter-camp-coach","Walter Camp Coach of the Year","Walter_Camp_Coach_of_the_Year_Award",1967,2,{1967:"John Pont",2000:"Bob Stoops",2025:"Curt Cignetti"},[],"National coach")
]
def clean(v):
    return re.sub(r"\s*\(\d+\)\s*$","",re.sub(r"\[[^\]]+\]","",str(v))).strip()
def canon(v):return re.sub(r"[\s.]","",v).casefold()
def main():
    series=[];gaps=[];cache={}
    for key,award,slug,first,schoolcol,bench,none,scope in CONFIG:
        url="https://en.wikipedia.org/wiki/"+slug
        try:
            if url not in cache:cache[url]=n.get(url)[0]
            raw=cache[url];candidates=[]
            for frame in pd.read_html(io.StringIO(raw.decode("utf-8")),displayed_only=False):
                if frame.shape[1]<=schoolcol:continue
                rows=[];noaward=[]
                for cells in frame.itertuples(index=False,name=None):
                    m=re.fullmatch(r"\d{4}",clean(cells[0]))
                    if not m:continue
                    y=int(m[0])
                    if not first<=y<=2025:continue
                    name=clean(cells[1])
                    if re.search(r"no award|not awarded",name,re.I):
                        noaward.append(y);continue
                    if pd.isna(cells[1]) or pd.isna(cells[schoolcol]):continue
                    r={"year":y,"recipient":name,"school":clean(cells[schoolcol])}
                    if schoolcol==3:r["position"]=clean(cells[2])
                    rows.append(r)
                counts=collections.Counter(r["year"] for r in rows)
                if counts!={y:1 for y in range(first,2026) if y not in none} or sorted(noaward)!=none:continue
                by={r["year"]:r for r in rows}
                if any(canon(by[y]["recipient"])!=canon(name) for y,name in bench.items()):continue
                candidates.append(rows)
            assert len(candidates)==1,(key,"matching complete tables",len(candidates))
            rows=sorted(candidates[0],key=lambda r:r["year"])
            assert all(r["recipient"] and r["school"] for r in rows)
            if key=="ted-hendricks":
                assert next(r for r in rows if r["year"]==2022)["school"].startswith("Ferris State")
                next(r for r in rows if r["year"]==2022)["competitionLevel"]="NCAA Division II"
            series.append({"id":key,"award":award,"scope":scope,"source":url,"sourceSha256":hashlib.sha256(raw).hexdigest(),"firstYear":first,"lastYear":2025,"noAwardYears":none,"rows":rows})
        except Exception as e:gaps.append({"id":key,"error":repr(e)})
    OUT.mkdir(parents=True,exist_ok=True)
    report={"league":"NCAAF","sourceAttribution":"Wikipedia contributors","license":"CC BY-SA 4.0","licenseUrl":"https://creativecommons.org/licenses/by-sa/4.0/","changes":"Extracted factual year, recipient, school and position when listed; removed numeric repeat counters; preserved no-award years and competition scope.","validation":"Completeness and selected benchmark checks, not independent verification of every row.","series":series,"gaps":gaps,"productionPromotionAllowed":False}
    (OUT/"awards.json").write_text(json.dumps(report,ensure_ascii=False,separators=(",",":"))+"\n")
    print("NCAAF_SPECIAL_COACH_AWARDS",json.dumps({"series":[{"id":s["id"],"rows":len(s["rows"]),"noAwardYears":s["noAwardYears"]} for s in series],"gaps":gaps,"productionPromotionAllowed":False}),flush=True)
    assert not gaps,gaps
if __name__=="__main__":main()
