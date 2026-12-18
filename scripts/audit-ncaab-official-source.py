#!/usr/bin/env python3
"""Inspect alternate NCAA-origin datasets, without merging incompatible source IDs."""
import collections,csv,gzip,hashlib,io,json,pathlib,urllib.request
OUT=pathlib.Path("ncaab-official-source-audit")
BASE="https://github.com/sportsdataverse/sportsdataverse-data/releases/download/"
YEARS=(2010,2011,2013,2017,2022,2025,2026)
KINDS=("team_ids","schedule","player_box","team_box")
def put(p,v):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(v,ensure_ascii=False,separators=(",",":"))+"\n")
def inspect(y,kind):
    tag="ncaa_mbb_"+kind;url=BASE+tag+"/"+tag+"_"+str(y)+".csv.gz"
    with urllib.request.urlopen(url,timeout=120) as resp:raw=resp.read(20000001)
    assert len(raw)<=20000000
    stream=csv.DictReader(io.TextIOWrapper(gzip.GzipFile(fileobj=io.BytesIO(raw)),encoding="utf-8-sig"))
    columns=stream.fieldnames or []
    assert columns and len(columns)==len(set(columns))
    idcol="contest_id" if "contest_id" in columns else None
    n=0;nulls=collections.Counter();ids=collections.Counter();samples=[]
    for row in stream:
        assert None not in row,("unexpected columns",y,kind)
        n+=1
        if idcol and row[idcol]:ids[row[idcol]]+=1
        for k,v in row.items():
            if v is None or v.strip().lower() in ("","na","null","nan"):nulls[k]+=1
        if len(samples)<2:
            # Only non-personal identifiers and structural examples needed to design join.
            samples.append({k:v for k,v in row.items() if k in ("contest_id","season","team_id","home_team_id","away_team_id","home_score","away_score","game_date","date","espn_team_id","ncaa_team_id","school_id","team_name","home_team_name","away_team_name")})
    assert n>0,(y,kind)
    result={"year":y,"kind":kind,"source":url,"sha256":hashlib.sha256(raw).hexdigest(),"columns":columns,"rows":n,"contestIds":len(ids) if idcol else None,"missingContestIdRows":n-sum(ids.values()) if idcol else None,"missingByColumn":dict(nulls),"structuralExamples":samples}
    return result,set(ids)
def main():
    reports=[];coverage=[]
    for y in YEARS:
        ids={}
        for kind in KINDS:
            r,ids[kind]=inspect(y,kind);reports.append(r)
            print("NCAAB_OFFICIAL_SCHEMA",json.dumps({k:v for k,v in r.items() if k!="missingByColumn"},sort_keys=True),flush=True)
        c={"year":y,"scheduleContests":len(ids["schedule"]),"playerBoxContests":len(ids["player_box"]),"teamBoxContests":len(ids["team_box"]),"bothBoxes":len(ids["player_box"]&ids["team_box"]),"playerBoxWithoutSchedule":len(ids["player_box"]-ids["schedule"]),"teamBoxWithoutSchedule":len(ids["team_box"]-ids["schedule"])}
        coverage.append(c);print("NCAAB_OFFICIAL_COVERAGE",json.dumps(c,sort_keys=True),flush=True)
    put(OUT/"manifest.json",{"schema":1,"sourceAttribution":"SportsDataverse ncaa-mbb-hoops-data, sourced from stats.ncaa.org; producer repository CC BY 4.0","datasets":reports,"coverage":coverage,"productionPromotionAllowed":False,"policy":"Schema and source-native contest inventory only. NCAA contest and player IDs are not ESPN IDs. No player rows published, no cross-provider identity inferred, and no game counts added to existing archive. Sample years only; source rights require review before publishing."})
if __name__=="__main__":main()
