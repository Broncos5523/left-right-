#!/usr/bin/env python3
"""Build an independently licensed, sharded historical baseball reference database."""
import csv, io, json, pathlib, urllib.request, collections, re
ROOT=pathlib.Path("historical-data/mlb")
SOURCE="https://raw.githubusercontent.com/corbtastik/lahman-baseball-db/main/"
ATTR={"source":"SABR Lahman Baseball Database, 1871–2025","copyright":"Copyright 1996–2025 SABR, via Sean Lahman; annual update Bryan Walko and SABR contributors","license":"CC BY-SA 3.0","licenseUrl":"https://creativecommons.org/licenses/by-sa/3.0/","sourceUrl":"https://sabr.org/lahman-database/","mirror":SOURCE,"through":2025,"note":"Transformed into player and franchise JSON; missing fields retained as null. Source includes historically incomplete leagues."}
def load(name):
    with urllib.request.urlopen(SOURCE+name+".csv",timeout=90) as r:
        data=r.read().decode("utf-8-sig")
    rows=list(csv.DictReader(io.StringIO(data)))
    assert rows, name
    return rows
def save(path,value):
    path=ROOT/path
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(value,separators=(",",":"),ensure_ascii=False),encoding="utf-8")
def n(v):
    try:return int(v)
    except (TypeError,ValueError):return None
def sum_known(values):
    return sum(values) if values and all(v is not None for v in values) else None
def safe_id(s): return isinstance(s,str) and bool(re.fullmatch(r"[A-Za-z0-9_-]+",s))
def totals(rows,fields):
    return {k:sum_known([r.get(k) for r in rows]) for k in fields}
def rate(num,den,mult=1):
    return round(num*mult/den,3) if num is not None and den is not None and den>0 else None
BAT="G AB R H 2B 3B HR RBI SB CS BB SO IBB HBP SH SF GIDP".split()
PIT="W L G GS CG SHO SV IPouts H ER HR BB SO BAOpp IBB WP HBP BK BFP GF R SH SF GIDP".split()
PIT.remove("BAOpp")
FIELD="G GS InnOuts PO A E DP PB WP SB CS ZR".split()
FIELD.remove("ZR")
people={r["playerID"]:r for r in load("People") if safe_id(r["playerID"])}
teams=load("Teams");franchises=load("TeamsFranchises");teammap={(r["yearID"],r["lgID"],r["teamID"]):r for r in teams}
byplayer=collections.defaultdict(lambda:collections.defaultdict(list))
byfranchise=collections.defaultdict(lambda:collections.defaultdict(list))
rosters=collections.defaultdict(lambda:collections.defaultdict(set))
def ingest(name,fields,kind,post=False):
    for r in load(name):
        pid=r.get("playerID");year=n(r.get("yearID"))
        if pid not in people or year is None:continue
        rec={"year":year,"team":r.get("teamID"),"league":r.get("lgID"),"stint":n(r.get("stint")),"round":r.get("round"),"position":r.get("POS"),**{k:n(r.get(k)) for k in fields}}
        byplayer[pid][kind].append(rec)
        team=teammap.get((r["yearID"],r.get("lgID"),r.get("teamID")))
        fid=team.get("franchID") if team else None
        if safe_id(fid):
            rosters[fid][year].add(pid)
            if not post and kind in ("batting","pitching"):byfranchise[fid][(pid,kind)].append(rec)
for name,fields,kind,post in [("Batting",BAT,"batting",False),("Pitching",PIT,"pitching",False),("Fielding",FIELD,"fielding",False),("BattingPost",BAT,"battingPost",True),("PitchingPost",PIT,"pitchingPost",True),("FieldingPost",FIELD,"fieldingPost",True)]:
    ingest(name,fields,kind,post)
awards=collections.defaultdict(list);hof=collections.defaultdict(list)
for r in load("AwardsPlayers"): awards[r["playerID"]].append({k:r.get(k) for k in ("awardID","yearID","lgID","tie")})
for r in load("HallOfFame"):
    if r.get("inducted")=="Y":hof[r["playerID"]].append({k:r.get(k) for k in ("yearid","yearID","category","votedBy")})
def display(pid):
    p=people[pid];return " ".join(filter(None,(p.get("nameFirst"),p.get("nameLast"))))
def batting_rates(row):
    row["AVG"]=rate(row.get("H"),row.get("AB"))
    h,d,tr,hr=(row.get(x) for x in ("H","2B","3B","HR"))
    row["SLG"]=rate(h+d+2*tr+3*hr,row.get("AB")) if all(x is not None for x in (h,d,tr,hr)) else None
    h,bb,hbp,ab,sf=(row.get(x) for x in ("H","BB","HBP","AB","SF"))
    row["OBP"]=rate(h+bb+hbp,ab+bb+hbp+sf) if all(x is not None for x in (h,bb,hbp,ab,sf)) else None
    row["OPS"]=round(row["OBP"]+row["SLG"],3) if row["OBP"] is not None and row["SLG"] is not None else None
    return row
def pitching_rates(row):
    row["ERA"]=rate(row.get("ER"),row.get("IPouts"),27)
    row["WHIP"]=rate(row["H"]+row["BB"],row.get("IPouts"),3) if row.get("H") is not None and row.get("BB") is not None else None
    return row
def aggregate(rows,fields,kind):
    if not rows:return None
    v=totals(rows,fields)
    if kind.startswith("batting"):return batting_rates(v)
    if kind.startswith("pitching"):return pitching_rates(v)
    return v
index=[];shards=collections.defaultdict(dict)
for pid,groups in sorted(byplayer.items()):
    p=people[pid]
    if not display(pid):continue
    identity={"id":pid,"name":display(pid),"debut":p.get("debut"),"finalGame":p.get("finalGame"),"birthYear":n(p.get("birthYear")),"bats":p.get("bats"),"throws":p.get("throws"),"referenceId":p.get("bbrefID")}
    index.append([pid,identity["name"],identity["debut"],identity["finalGame"]])
    sections={}
    for kind,rows in groups.items():
        fields=BAT if kind.startswith("batting") else PIT if kind.startswith("pitching") else FIELD
        byyear=collections.defaultdict(list)
        for r in rows:byyear[r["year"]].append(r)
        if kind.startswith("fielding"):
            sections[kind]={"rows":rows,"note":"Position-specific fielding records; games across positions must not be added as unique games."}
        else:
            sections[kind]={"career":aggregate(rows,fields,kind),"seasons":[{"year":y,"teams":sorted(set(r["team"] for r in rs if r["team"])) ,**aggregate(rs,fields,kind)} for y,rs in sorted(byyear.items())],"stints":rows}
    shards[pid[:2]][pid]={"identity":identity,"stats":sections,"awards":awards[pid],"hallOfFame":hof[pid]}
assert len(index)>20000, len(index)
for prefix,rows in shards.items():save(pathlib.Path("players")/(prefix+".json"),rows)
save(pathlib.Path("players-index.json"),index)
team_index=[]
for f in franchises:
    fid=f.get("franchID")
    if not safe_id(fid) or fid not in rosters:continue
    seasons=[]
    for r in teams:
        if r.get("franchID")!=fid:continue
        y=n(r["yearID"])
        seasons.append({"year":y,"name":r.get("name"),"team":r.get("teamID"),"league":r.get("lgID"),**{k:n(r.get(k)) for k in ("G","W","L","Rank","R","RA","HR","H","ERA") if k!="ERA"},"worldSeries":r.get("WSWin"),"pennant":r.get("LgWin"),"division":r.get("DivWin"),"park":r.get("park"),"roster":[[pid,display(pid)] for pid in sorted(rosters[fid][y])]})
    leaders=collections.defaultdict(list)
    for (pid,kind),rs in byfranchise[fid].items():
        t=aggregate(rs,BAT if kind=="batting" else PIT,kind)
        for k in (("HR","H","RBI","R","SB","BB") if kind=="batting" else ("W","SO","SV","SHO","IPouts")):
            if t.get(k) is not None:leaders[k if kind=="batting" else "P_"+k].append([pid,display(pid),t[k]])
    leaders={k:sorted(v,key=lambda x:(-x[2],x[1]))[:100] for k,v in leaders.items()}
    if not seasons:continue
    name=f.get("franchName") or fid
    save(pathlib.Path("franchises")/(fid+".json"),{"id":fid,"name":name,"seasons":sorted(seasons,key=lambda r:r["year"]),"leaders":leaders})
    team_index.append([fid,name,sorted(set(r["name"] for r in seasons if r["name"]))])
save(pathlib.Path("teams-index.json"),team_index)
# Known reference totals guard against double counting and mixed postseason/regular-season data.
assert shards["ru"]["ruthba01"]["stats"]["batting"]["career"]["HR"]==714
assert shards["or"]["ortizda01"]["stats"]["batting"]["career"]["HR"]==541
assert shards["aa"]["aaronha01"]["stats"]["batting"]["career"]["HR"]==755
assert len(team_index)>100
save(pathlib.Path("manifest.json"),{**ATTR,"players":len(index),"franchises":len(team_index),"tables":["batting","pitching","fielding","postseason","awards","hallOfFame","season rosters","franchise leaders"],"validated":["Babe Ruth 714 HR","David Ortiz 541 HR","Hank Aaron 755 HR"]})
(ROOT/"LICENSE.txt").write_text(ATTR["copyright"]+"\nDerived data licensed under CC BY-SA 3.0: "+ATTR["licenseUrl"]+"\nOriginal: "+ATTR["sourceUrl"]+"\nTransformation: JSON sharding, season/career aggregation, franchise indexes and ranks.\n",encoding="utf-8")
print(f"Validated {len(index)} player records and {len(team_index)} franchise records")
