#!/usr/bin/env python3
"""Reuse nflverse's released historical rosters. Preserve unmatched and missing coverage."""
import csv,io,json,pathlib,urllib.request,urllib.error,collections,re,concurrent.futures
ROOT=pathlib.Path("historical-data/legacy-football")
DB=json.loads((ROOT/"leagues.json").read_text())
BASE="https://github.com/nflverse/nflverse-data/releases/download/rosters/"
AFL={"BUF":"BUF","TEN":"TEN","HOU":"TEN","NE":"NE","NWE":"NE","BOS":"NE","NYJ":"NYJ","NYT":"NYJ","KC":"KC","KAN":"KC","TEX":"KC","CHR":"LAC","DEN":"DEN","OAK":"OAK","LV":"OAK","LAC":"LAC","SD":"LAC","SDG":"LAC","MIA":"MIA","CIN":"CIN"}
AAFC={"BBA":"BBA","BUF":"BBA","BCL":"BCL","BAL":"BCL","BDA":"BDA","BRK":"BDA","CRA":"CRA","CHR":"CRA","CHH":"CRA","LDA":"LDA","DON":"LDA","MSA":"MSA","MIA":"MSA","NAA":"NAA","NYY":"NAA","CLE":"CLE","SF":"SF","SFO":"SF"}
def clean(v):
    v=str(v or "").strip()
    return None if v.lower() in ("","na","nan","null","none","0","unknown") else v
def save(p,v):
    p=ROOT/p;p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,separators=(",",":"),ensure_ascii=False),encoding="utf-8")
def get(item):
    league,s=item;y=s["year"];expected={r["code"]:r["name"] for r in s["records"]};alias=AFL if league=="AFL" else AAFC
    try:
        with urllib.request.urlopen(BASE+f"roster_{y}.csv",timeout=90) as r:
            rows=list(csv.DictReader(io.StringIO(r.read().decode("utf-8-sig"))))
    except urllib.error.HTTPError as e:
        if e.code==404:return league,y,{},[]
        raise
    assert rows and all(k in rows[0] for k in ["season","team","full_name"]),list(rows[0])
    by=collections.defaultdict(dict);seen_codes=sorted(set(r.get("team","") for r in rows))
    for r in rows:
        if str(r["season"])!=str(y):continue
        code=alias.get(r["team"].strip().upper());name=clean(r.get("full_name"))
        if code not in expected or not name:continue
        # Dallas Cowboys and Dallas Texans cannot be matched on DAL alone.
        espn=clean(r.get("espn_id"));pfr=clean(r.get("pfr_id"));gsis=clean(r.get("gsis_id"));birth=clean(r.get("birth_date"))
        if gsis and gsis.startswith("XX-"):gsis=None
        if espn and not espn.isdigit():espn=None
        row={"name":name,"position":clean(r.get("position")),"number":clean(r.get("jersey_number")),"birthDate":birth,"college":clean(r.get("college")),"espnId":espn,"pfrId":pfr}
        key=gsis or pfr or espn or (name.lower(),birth,row["position"])
        if key in by[code] and by[code][key]!=row:
            # Never invent a conflicting value, preserve fields shared by duplicate rows.
            old=by[code][key];row={k:old.get(k) if old.get(k)==v else None for k,v in row.items()}
            row["name"]=name
        by[code][key]=row
    out={code:sorted(v.values(),key=lambda x:x["name"]) for code,v in by.items() if len(v)>=10}
    print("ROSTER",league,y,"source codes",seen_codes,"matched",{k:len(v) for k,v in out.items()},flush=True)
    return league,y,out,seen_codes
items=[(l,s) for l,d in DB["leagues"].items() for s in d["seasons"]]
coverage={}
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
    for l,y,teams,codes in ex.map(get,items):
        coverage.setdefault(l,{})[str(y)]={k:len(v) for k,v in teams.items()}
        if l=="AFL" and y==1960:
            for code,name in (("DEN","Tripucka"),("KC","Haynes"),("LAC","Kemp")):assert any(name in x["name"] for x in teams.get(code,[])),(l,y,code,name)
        if l=="AAFC" and y==1948:
            for code,name in (("CLE","Graham"),("BBA","Mutryn")):assert any(name in x["name"] for x in teams.get(code,[])),(l,y,code,name)
        if l=="AAFC" and y==1949:assert any("Buddy Young" in x["name"] for x in teams.get("NAA",[])),(l,y,"NAA")
        if teams:save(pathlib.Path("rosters")/l/(str(y)+".json"),{"league":l,"year":y,"teams":teams})
count=sum(len(t) for d in coverage.values() for t in d.values())
assert count==sum(len(s["records"]) for _,s in items),("Missing team seasons",count,coverage)
save(pathlib.Path("rosters")/"manifest.json",{"source":"nflverse historical rosters","sourceUrl":"https://github.com/nflverse/nflverse-data/releases/tag/rosters","license":"CC BY 4.0","coverage":coverage,"teamSeasons":count,"note":"Source team codes mapped only when unambiguous within historical league; source roster membership, not guaranteed complete. Missing or ambiguous teams withheld."})
print("LEGACY ROSTER VERIFIED",count,json.dumps(coverage),flush=True)
