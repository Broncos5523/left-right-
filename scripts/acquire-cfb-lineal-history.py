#!/usr/bin/env python3
"""Acquire explicitly reusable derived college football lineal championship history.
This is an unofficial analytic lineage, never an NCAA title or complete game archive.
"""
import collections,datetime,hashlib,json,pathlib,urllib.request
ROOT=pathlib.Path("cfb-lineal-history")
BASE="https://collegefootballbelt.com/api/"
NOTICE="The College Football Belt, https://collegefootballbelt.com, CC BY 4.0. Underlying scores/dates: CollegeFootballData.com."
def get(name):
    url=BASE+name+".json"
    with urllib.request.urlopen(url,timeout=45) as f:raw=f.read(8_000_001)
    assert len(raw)<=8_000_000
    obj=json.loads(raw)
    if isinstance(obj,dict):
        obj=obj.get(name,obj.get("belt_games" if name=="games" else "reigns"))
    assert isinstance(obj,list) and obj and all(isinstance(x,dict) for x in obj)
    return obj,{"url":url,"sha256":hashlib.sha256(raw).hexdigest(),"rows":len(obj),"columns":sorted(set().union(*(set(x) for x in obj)))}
def put(name,obj):
    p=ROOT/name;p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(obj,ensure_ascii=False,separators=(",",":"))+"\n")
def main():
    games,gmeta=get("games");reigns,rmeta=get("reigns")
    assert len(games)>=1648 and len(reigns)>=336
    seen=set();duplicates=0;datecounts=collections.Counter();columns=gmeta["columns"]
    for row in games:
        sig=json.dumps(row,sort_keys=True)
        duplicates+=sig in seen;seen.add(sig)
        d=row.get("date",row.get("game_date"))
        if d:
            dt=datetime.date.fromisoformat(str(d)[:10]);datecounts[dt.year]+=1
    assert not duplicates
    assert datecounts and min(datecounts)==1869,(columns,datecounts)
    # Source-derived lineage is retained intact, rather than reclassifying the
    # championship as an NCAA award or importing its results into primary games.
    put("games.json",{"rows":games,"source":gmeta,"attribution":NOTICE})
    put("reigns.json",{"rows":reigns,"source":rmeta,"attribution":NOTICE})
    report={"schema":1,"scope":"unofficial source-derived lineal championship history","license":"CC BY 4.0 for derived lineage","terms":"https://collegefootballbelt.com/data.html","attribution":NOTICE,"sources":[gmeta,rmeta],"gameRows":len(games),"reignRows":len(reigns),"byCalendarYear":dict(datecounts),"duplicates":duplicates,"newPublishedGameResults":0,"productionPromotionAllowed":False,"policy":"No official NCAA championship claims. Separate derived history, not individual box scores. No primary-game promotion or bulk CFBD API acquisition."}
    put("manifest.json",report)
    print("CFB_LINEAL",json.dumps({k:v for k,v in report.items() if k!="byCalendarYear"},sort_keys=True),flush=True)
if __name__=="__main__":main()
