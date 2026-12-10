#!/usr/bin/env python3
"""Create a compact historical NBA archive from Eoin Moore's CC0 dataset.
No source files committed; publish only validated derived aggregates and indexes."""
import csv,io,json,pathlib,urllib.request,zipfile,tempfile,collections,re,math,hashlib,datetime,os
SLUG="eoinamoore/historical-nba-data-and-player-box-scores"
ROOT=pathlib.Path(os.environ.get("NBA_ARCHIVE_ROOT","historical-data/nba-all"))
SOURCE_FILES={}
issues=[]
API="https://www.kaggle.com/api/v1/datasets/"
def fetch(url):
    return urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"MCSB historical data import"}),timeout=180)
with fetch(API+"view/"+SLUG) as r:meta=json.load(r)
license=meta.get("licenseName") or meta.get("license")
if not license:
    license="; ".join(str(x.get("name","")) for x in meta.get("licenses",[]) if isinstance(x,dict))
print("DATASET_LICENSE",license,flush=True)
assert "cc0" in str(license).lower().replace(" ","") or "public domain" in str(license).lower(), "Dataset license not confirmed"
def n(v):
    try:
        a=float(v)
        return int(a) if a.is_integer() else a if math.isfinite(a) else None
    except (ValueError,TypeError):return None
def idstr(v):
    a=n(v);return str(a) if isinstance(a,int) and a>0 else None
def save(path,value):
    p=ROOT/path;p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(value,separators=(",",":"),allow_nan=False,ensure_ascii=False),encoding="utf-8")
def records(name):
    # Retrieve individual files when publicly available. No login or challenge bypass.
    with tempfile.TemporaryDirectory() as tmp:
        p=pathlib.Path(tmp)/"download"
        with fetch(API+"download/"+SLUG+"/"+name) as r,open(p,"wb") as f:
            while chunk:=r.read(1024*1024):f.write(chunk)
        if zipfile.is_zipfile(p):
            with zipfile.ZipFile(p) as z:
                SOURCE_FILES[name]={"sha256":hashlib.sha256(p.read_bytes()).hexdigest(),"downloadBytes":p.stat().st_size}
                matches=[v for v in z.namelist() if pathlib.Path(v).name==name]
                assert len(matches)==1,(name,z.namelist()[:10])
                with z.open(matches[0]) as f:
                    yield from csv.DictReader(io.TextIOWrapper(f,encoding="utf-8-sig"))
        else:
            SOURCE_FILES[name]={"sha256":hashlib.sha256(p.read_bytes()).hexdigest(),"downloadBytes":p.stat().st_size}
            with open(p,encoding="utf-8-sig",newline="") as f:
                reader=csv.DictReader(f);assert reader.fieldnames and len(reader.fieldnames)>5,(name,"Unexpected response")
                yield from reader
def game_info(r):
    gid=idstr(r.get("gameId"));date=r.get("gameDate","");kind=str(r.get("gameType","")).strip().lower()
    if not gid or not re.match(r"\d{4}-\d{2}-\d{2}",date) or kind not in ("regular season","playoffs"):return None
    g=gid.zfill(10);y=int(date[:4]);code=int(g[3:5])
    # NBA game identifiers encode starting season; derive century from the actual date.
    candidates=[s for s in (y-1,y) if s%100==code]
    if len(candidates)!=1 or not g.startswith(("002","004")):return None
    return gid,candidates[0]+1,"regularseason" if kind=="regular season" else "playoffs"
games={};teams={};people={};history=collections.defaultdict(list)
def team(tid,name):
    t=teams.setdefault(tid,{"id":tid,"name":name or tid,"aliases":set(),"seasons":{},"rosters":collections.defaultdict(dict),"leaderRows":collections.defaultdict(list)})
    if name:t["aliases"].add(name)
    return t
for r in records("TeamHistories.csv"):
    tid=idstr(r.get("teamId"));name=" ".join(filter(None,(r.get("teamCity"),r.get("teamName")))).strip()
    if tid and name:
        t=team(tid,name);history[tid].append({"name":name,"from":n(r.get("seasonFounded")),"through":n(r.get("seasonActiveTill")),"league":r.get("league")})
for r in records("Players.csv"):
    pid=idstr(r.get("personId"));name=" ".join(filter(None,(r.get("firstName"),r.get("lastName")))).strip()
    if pid and name:people[pid]={"name":name,"position":"".join(p for p,k in (("G","guard"),("F","forward"),("C","center")) if n(r.get(k))==1),"birthDate":r.get("birthDate"),"draftYear":n(r.get("draftYear")),"draftRound":n(r.get("draftRound")),"draftNumber":n(r.get("draftNumber"))}
for r in records("Games.csv"):
    x=game_info(r)
    if not x:continue
    gid,y,k=x;h=idstr(r.get("hometeamId"));a=idstr(r.get("awayteamId"));hs=n(r.get("homeScore"));as_=n(r.get("awayScore"))
    if not h or not a or hs is None or as_ is None or hs==as_:continue
    if gid in games:assert games[gid]==(y,k,h,a);continue
    games[gid]=(y,k,h,a)
    for tid,own,opp in ((h,hs,as_),(a,as_,hs)):
        t=team(tid,"");v=t["seasons"].setdefault((y,k),{"gp":0,"w":0,"l":0,"pts":0,"oppPts":0})
        v["gp"]+=1;v["w"]+=own>opp;v["l"]+=own<opp;v["pts"]+=own;v["oppPts"]+=opp
assert min(g[0] for g in games.values())==1947 and len(games)>60000,len(games)
FIELDS={"pts":"points","ast":"assists","reb":"reboundsTotal","oreb":"reboundsOffensive","dreb":"reboundsDefensive","stl":"steals","blk":"blocks","tov":"turnovers","pf":"foulsPersonal","fgm":"fieldGoalsMade","fga":"fieldGoalsAttempted","fg3m":"threePointersMade","fg3a":"threePointersAttempted","ftm":"freeThrowsMade","fta":"freeThrowsAttempted"}
FIRST={"reb":1951,"oreb":1974,"dreb":1974,"stl":1974,"blk":1974,"tov":1978,"fg3m":1980,"fg3a":1980}
def values(r,y):
    return {k:n(r.get(col)) if y>=FIRST.get(k,1947) else None for k,col in FIELDS.items()}
def add(acc,r):
    if not acc:acc.update(r);return
    for k,v in r.items():
        acc[k]=acc[k]+v if acc.get(k) is not None and v is not None else None
def name_at(tid,y):
    eras=history[tid]
    matches=[r for r in eras if r["from"] is not None and r["through"] is not None and r["from"]<=y-1<=r["through"]]
    return matches[-1]["name"] if matches else teams[tid]["name"]
playerseasons=collections.defaultdict(dict);seen=set();accepted_games=collections.defaultdict(set);diagnostics=collections.defaultdict(collections.Counter);sample2022=[]
for r in records("PlayerStatistics.csv"):
    gid=idstr(r.get("gameId"));pid=idstr(r.get("personId"));tid=idstr(r.get("playerteamId"))
    if gid not in games or not pid or not tid:continue
    y,k,h,a=games[gid];diagnostics[y]["sourceRows"]+=1
    if y==2022 and len(sample2022)<3:sample2022.append(r)
    if tid not in (h,a):diagnostics[y]["teamIdentityRejected"]+=1;continue
    stats=values(r,y)
    if stats["pts"] is None:diagnostics[y]["missingPoints"]+=1;continue
    comment=str(r.get("comment") or "").lower().strip()
    if comment and any(x in comment for x in ("dnp","did not play","did not dress","inactive","not with team","suspended")):continue
    key=(gid,pid)
    if key in seen:continue
    seen.add(key);accepted_games[y].add(gid);diagnostics[y]["acceptedPlayerGames"]+=1
    if pid not in people:
        name=" ".join(filter(None,(r.get("firstName"),r.get("lastName")))).strip()
        if not name:continue
        people[pid]={"name":name,"position":""}
    t=team(tid,"");t["rosters"][y][pid]=people[pid]["name"]
    acc=playerseasons[pid].setdefault((y,k,tid),{})
    add(acc,{"gp":1,**stats})
assert len(seen)>1000000,len(seen)
season_coverage=[]
for year in sorted(set(g[0] for g in games.values())):
    total=sum(g[0]==year for g in games.values());covered=len(accepted_games[year]);season_coverage.append({"endingYear":year,"sourceGames":total,"gamesWithPlayerRows":covered,"share":round(covered/total,4),"diagnostics":dict(diagnostics[year])})
print("SEASON COVERAGE",json.dumps(season_coverage),flush=True)
print("2022 SOURCE SAMPLES",json.dumps(sample2022),flush=True)
shards=collections.defaultdict(dict);index=[];coverage=collections.Counter()
for pid,rows in playerseasons.items():
    p={"id":pid,**people[pid],"seasons":[],"totals":{}}
    for (y,k,tid),stats in sorted(rows.items()):
        coverage[y]+=1;p["seasons"].append({"year":y,"type":k,"team":name_at(tid,y),"teamId":tid,"stats":stats})
        add(p["totals"].setdefault(k,{}),stats)
        if k=="regularseason":teams[tid]["leaderRows"][pid].append(stats)
    ys=[r["year"] for r in p["seasons"]];index.append([pid,p["name"],p.get("position",""),min(ys),max(ys)]);shards[pid[-2:].zfill(2)][pid]=p
byname=collections.defaultdict(list)
for sh in shards.values():
    for p in sh.values():byname[p["name"]].append(p)
for name,expected in [("Michael Jordan",32292),("Bill Russell",14522),("Wilt Chamberlain",31419)]:
    assert len(byname[name])==1,("Ambiguous validation identity",name)
    p=byname[name][0];actual=p["totals"]["regularseason"]["pts"]
    if actual!=expected:
        # Accept only the documented source discrepancy; never silently correct it.
        assert (p["id"],name,actual,expected)==("76375","Wilt Chamberlain",31417,31419),(name,actual,expected)
        issue={"playerId":p["id"],"player":name,"type":"regularseason","stat":"pts","sourceValue":actual,"referenceValue":expected,"referenceUrl":"https://www.nba.com/stats/alltime-leaders","status":"unresolved-source-discrepancy","note":"Source box-score sum retained. Do not use as the official career scoring record."}
        issues.append(issue);p["sourceDiscrepancies"]=[issue]
        print("SOURCE DISCREPANCY",json.dumps(issue),flush=True)
    else:print("CAREER VERIFIED",name,actual,flush=True)
    if name=="Wilt Chamberlain":
        print("WILT SEASON AUDIT",json.dumps([{**r,"scoringCheck":2*(r["stats"].get("fgm") or 0)+(r["stats"].get("fg3m") or 0)+(r["stats"].get("ftm") or 0)} for r in p["seasons"] if r["type"]=="regularseason"]),flush=True)
for shard,d in shards.items():save(pathlib.Path("players")/(shard+".json"),d)
save(pathlib.Path("players-index.json"),sorted(index,key=lambda x:x[1]))
ti=[]
for tid,t in teams.items():
    rosters=t.pop("rosters");lr=t.pop("leaderRows");leaders=collections.defaultdict(list)
    for pid,rows in lr.items():
        acc={}
        for r in rows:add(acc,r)
        for k,v in acc.items():
            if v is not None and v>0:leaders[k].append([pid,people[pid]["name"],v])
    t["seasons"]=[{"year":y,"type":k,"stats":v,"name":name_at(tid,y)} for (y,k),v in sorted(t["seasons"].items())]
    if not t["seasons"]:continue
    t["name"]=t["seasons"][-1]["name"];t["aliases"]=sorted(t["aliases"]);t["rosters"]={str(y):sorted(d.items(),key=lambda x:x[1]) for y,d in rosters.items()}
    t["leaders"]={k:sorted(v,key=lambda r:(-r[2],r[1]))[:100] for k,v in leaders.items()};ti.append([tid,t["name"],t["aliases"]])
    save(pathlib.Path("teams")/(tid+".json"),t)
save(pathlib.Path("teams-index.json"),sorted(ti,key=lambda x:x[1]))
save(pathlib.Path("manifest.json"),{"league":"NBA-ALL","players":len(index),"teams":len(ti),"playerSeasons":sorted(coverage.items()),"teamSeasons":sorted(set(g[0] for g in games.values())),"source":"Eoin Moore, historical NBA data and player box scores","sourceUrl":"https://www.kaggle.com/datasets/"+SLUG,"license":"CC0 1.0","licenseUrl":"https://creativecommons.org/publicdomain/zero/1.0/","note":"Season ending year. Source early-era games are incomplete, and the source includes only 30 franchise identities. This is not a complete all-franchise NBA/BAA archive. Player tables and career sums reflect supplied box-score coverage; consult seasonGameCoverage. Historically unrecorded fields stay null. Rosters list recorded participants.","games":len(games),"playerGames":len(seen),"seasonGameCoverage":season_coverage,"importedAt":datetime.datetime.now(datetime.timezone.utc).isoformat(),"sourceVersion":meta.get("currentVersionNumber"),"sourceUpdatedAt":meta.get("lastUpdated"),"sourceFiles":SOURCE_FILES,"discrepancies":issues,"validated":["Michael Jordan 32,292 points","Bill Russell 14,522 points"],"validationStatus":"passed-with-explicit-source-discrepancy" if issues else "passed"})
(ROOT/"LICENSE.txt").write_text("Eoin Moore historical NBA data and player box scores, CC0 1.0. https://www.kaggle.com/datasets/"+SLUG+"\nhttps://creativecommons.org/publicdomain/zero/1.0/\nTransformed into historical player, career, and franchise aggregates.\n")
save(pathlib.Path("quality-issues.json"),issues)
print("NBA ALL ERA IMPORTED",len(index),len(ti),len(games),flush=True)
