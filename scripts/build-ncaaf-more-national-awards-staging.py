#!/usr/bin/env python3
"""Stage six additional national football honors, expanding HTML rowspans."""
import collections,hashlib,json,pathlib,re,importlib.util,io
import pandas as pd
spec=importlib.util.spec_from_file_location("national",pathlib.Path(__file__).with_name("build-ncaaf-national-awards-staging.py"))
n=importlib.util.module_from_spec(spec);spec.loader.exec_module(n)
OUT=pathlib.Path("ncaaf-more-national-awards-staging")
CONFIG=[
 ("mackey","John Mackey Award","John_Mackey_Award",2000,26,2,{2000:["Tim Stratton"],2025:["Eli Stowers"]},{}),
 ("bednarik","Chuck Bednarik Award","Chuck_Bednarik_Award",1995,31,3,{1995:["Pat Fitzgerald"],1996:["Pat Fitzgerald"],2006:["Paul Posluszny"],2025:["Jacob Rodriguez"]},{}),
 ("butkus","Butkus Award (college)","Butkus_Award",1985,41,2,{1985:["Brian Bosworth"],2010:["Von Miller"],2025:["Jacob Rodriguez"]},{}),
 ("lombardi","Lombardi Award","Lombardi_Award",1970,56,3,{1970:["Jim Stillwagon"],2017:["Bryce Love"],2018:["Ugo Amadi"],2019:["Joe Burrow"],2025:["Jacob Rodriguez"]},{}),
 ("rimington","Rimington Trophy","Rimington_Trophy",2000,27,2,{2000:["Dominic Raiola"],2004:["David Baas","Ben Wilkerson"],2025:["Logan Jones"]},{2004:2}),
 ("thorpe","Jim Thorpe Award","Jim_Thorpe_Award",1986,41,3,{1986:["Thomas Everett"],1987:["Bennie Blades","Rickey Dixon"],2025:["Caleb Downs"]},{1987:2})
]
def clean(v):
    return re.sub(r"\s*\(\d+\)\s*$","",re.sub(r"\[[^\]]+\]","",str(v))).strip()
def main():
    series=[];gaps=[]
    for key,award,slug,first,count,schoolcol,bench,ties in CONFIG:
        url="https://en.wikipedia.org/wiki/"+slug
        try:
            raw,_=n.get(url)
            candidates=[]
            for frame in pd.read_html(io.StringIO(raw.decode("utf-8")),displayed_only=False):
                if frame.shape[1]<=schoolcol:continue
                rows=[]
                for cells in frame.itertuples(index=False,name=None):
                    match=re.fullmatch(r"(\d{4})(?:\s*\(tie\))?",clean(cells[0]),re.I)
                    if not match:continue
                    y=int(match[1])
                    if not first<=y<=2025:continue
                    if pd.isna(cells[1]) or pd.isna(cells[schoolcol]):continue
                    row={"year":y,"recipient":clean(cells[1]),"school":clean(cells[schoolcol])}
                    if schoolcol==3:row["position"]=clean(cells[2])
                    rows.append(row)
                counts=collections.Counter(r["year"] for r in rows)
                if len(rows)!=count or counts!={y:ties.get(y,1) for y in range(first,2026)}:continue
                if any({r["recipient"] for r in rows if r["year"]==y}!=set(names) for y,names in bench.items()):continue
                candidates.append(rows)
            assert len(candidates)==1,(key,"matching complete tables",len(candidates))
            rows=sorted(candidates[0],key=lambda r:(r["year"],r["recipient"]))
            assert len({(r["year"],r["recipient"]) for r in rows})==count
            assert all(r["recipient"] and r["school"] for r in rows)
            for r in rows:
                if r["year"] in ties:r["coWinner"]=True
            entry={"id":key,"award":award,"source":url,"sourceSha256":hashlib.sha256(raw).hexdigest(),"firstYear":first,"lastYear":2025,"coWinnerYears":list(ties),"rows":rows}
            if key=="lombardi":entry["scopeNotes"]="Eligibility expanded during 2017–2019; retain actual position of winner and do not classify every recipient as a lineman."
            series.append(entry)
        except Exception as e:gaps.append({"id":key,"error":repr(e)})
    OUT.mkdir(parents=True,exist_ok=True)
    report={"league":"NCAAF","sourceAttribution":"Wikipedia contributors","license":"CC BY-SA 4.0","licenseUrl":"https://creativecommons.org/licenses/by-sa/4.0/","changes":"Extracted award recipient, school and position when present; removed numerical repeat counters; expanded rowspans and retained shared awards; excluded 2026.","validation":"Completeness, uniqueness and selected benchmark checks; not independent verification of every row.","series":series,"gaps":gaps,"productionPromotionAllowed":False}
    (OUT/"awards.json").write_text(json.dumps(report,ensure_ascii=False,separators=(",",":"))+"\n")
    print("NCAAF_MORE_AWARDS_STAGING",json.dumps({"series":[{"id":s["id"],"rows":len(s["rows"])} for s in series],"gaps":gaps,"productionPromotionAllowed":False}),flush=True)
    assert not gaps,gaps
if __name__=="__main__":main()
