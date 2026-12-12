#!/usr/bin/env python3
"""Stage unanimous football All-America selections, including source caveats."""
import collections,hashlib,json,pathlib,re,importlib.util,io
import pandas as pd
spec=importlib.util.spec_from_file_location("national",pathlib.Path(__file__).with_name("build-ncaaf-national-awards-staging.py"))
n=importlib.util.module_from_spec(spec);spec.loader.exec_module(n)
URL="https://en.wikipedia.org/wiki/List_of_unanimous_All-Americans_in_college_football"
OUT=pathlib.Path("ncaaf-unanimous-allamerica-staging")
def clean(v):
    return re.sub(r"\s*\[[^\]]+\]","",str(v)).strip()
def main():
    raw,_=n.get(URL)
    frames=pd.read_html(io.StringIO(raw.decode("utf-8")),displayed_only=False,keep_default_na=False)
    candidates=[f for f in frames if list(map(str,f.columns))==["Season","Selectors","Player","Position","Team"]]
    assert len(candidates)==1,("matching tables",len(candidates),[list(map(str,f.columns)) for f in frames])
    rows=[];none=[];seen=set()
    for season,selectors,player,position,team in candidates[0].itertuples(index=False,name=None):
        y=clean(season)
        assert re.fullmatch(r"\d{4}",y),season
        y=int(y)
        if not 1924<=y<=2025:continue
        seen.add(y)
        # Some modern seasons have a header-only row containing season and selectors.
        # Skip only when all three player-specific fields are genuinely blank.
        if not any(clean(v) for v in (player,position,team)):
            assert clean(selectors),(y,"empty separator without selector list")
            continue
        if clean(player).casefold()=="none":
            none.append(y);continue
        assert clean(player) and clean(team) and clean(position) and clean(selectors),(y,player)
        row={"year":y,"recipient":clean(player),"school":clean(team),"position":clean(position),"selectors":[s.strip() for s in clean(selectors).split(",")],"honor":"Unanimous All-America selection","sourcePlayerLabel":str(player),"ncaaRecognitionStatus":"source reports not listed as unanimous in NCAA record book" if re.search(r"\[b\]",str(player)) else "not independently verified"}
        rows.append(row)
    assert seen==set(range(1924,2026)),sorted(set(range(1924,2026))-seen)
    assert 1934 in none and not set(none)&{r["year"] for r in rows}
    assert len({(r["year"],r["recipient"],r["school"]) for r in rows})==len(rows)
    by=collections.Counter(r["year"] for r in rows)
    assert by[1924]==1 and by[2025]==13
    for y,name in [(1924,"Red Grange"),(1980,"Herschel Walker"),(1981,"Herschel Walker"),(1982,"Herschel Walker"),(2024,"Caleb Downs"),(2025,"Caleb Downs")]:
        assert any(r["year"]==y and r["recipient"]==name for r in rows),(y,name)
    flagged=sum(r["ncaaRecognitionStatus"].startswith("source reports") for r in rows)
    assert flagged>0,"Historical source footnotes unexpectedly lost"
    report={"league":"NCAAF","id":"unanimous-all-america","scope":"Unanimous selections only; not complete consensus or selector-specific teams.","firstYear":1924,"lastYear":2025,"source":URL,"sourceSha256":hashlib.sha256(raw).hexdigest(),"sourceAttribution":"Wikipedia contributors","license":"CC BY-SA 4.0","licenseUrl":"https://creativecommons.org/licenses/by-sa/4.0/","changes":"Extracted factual fields, expanded merged cells, preserved footnote-qualified recognition, omitted seasons outside scope.","validation":"Coverage, uniqueness and benchmark checks; no independent full NCAA source reconciliation.","noUnanimousSelectionYears":sorted(none),"annualCounts":{str(y):by[y] for y in sorted(seen)},"rows":sorted(rows,key=lambda r:(r["year"],r["recipient"])),"productionPromotionAllowed":False}
    OUT.mkdir(parents=True,exist_ok=True);(OUT/"all-america.json").write_text(json.dumps(report,ensure_ascii=False,separators=(",",":"))+"\n")
    print("NCAAF_UNANIMOUS_ALLAMERICA",json.dumps({"rows":len(rows),"seasons":len(seen),"flagged":flagged,"noSelectionYears":none,"productionPromotionAllowed":False}),flush=True)
if __name__=="__main__":main()
