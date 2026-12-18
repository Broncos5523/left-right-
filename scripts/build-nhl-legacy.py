#!/usr/bin/env python3
"""Import NHL-only Hockey Databank v13.0 archive; source years are season starts."""
import csv, collections, io, json, pathlib, urllib.request
ROOT=pathlib.Path("historical-data/nhl-legacy")
SOURCE="https://raw.githubusercontent.com/rippinrobr/hockey-databank/de5944312d2e64944cfd7f61459f4c24938a387b/"
NOTICE="The information used herein was obtained free of charge from and is copyrighted by the Hockey Databank project. For more information about the Hockey Databank project please visit http://sports.groups.yahoo.com/group/hockey-databank"
SK={"GP":"Games","G":"Goals","A":"Assists","Pts":"Points","PIM":"Penalty minutes","PPG":"Power-play goals","PPA":"Power-play assists","SHG":"Short-handed goals","SHA":"Short-handed assists","GWG":"Game-winning goals","SOG":"Shots"}
GO={"GP":"Games","Min":"Minutes","W":"Wins","L":"Losses","SHO":"Shutouts","GA":"Goals against","SA":"Shots against"}
TE={"G":"Games","W":"Wins","L":"Losses","T":"Ties","OTL":"Overtime losses","Pts":"Standings points","GF":"Goals for","GA":"Goals against","PPG":"Power-play goals","SHF":"Short-handed goals"}
def fetch(name):
    with urllib.request.urlopen(SOURCE+name,timeout=60) as f:
        return f.read().decode("utf-8-sig",errors="strict")
def rows(name):
    return list(csv.DictReader(io.StringIO(fetch(name))))
def num(x):
    if x in (None,""):return None
    return int(x)
def vals(row,metrics,prefix=""):
    return {k:num(row.get(prefix+k)) for k in metrics}
def total(records,metrics):
    return {k:sum(r[k] for r in records) if records and all(r.get(k) is not None for r in records) else None for k in metrics}
def put(path,obj):
    p=ROOT/path
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(obj,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
def main():
    master={r["playerID"]:r for r in rows("Master.csv") if r["playerID"]}
    people=collections.defaultdict(lambda:collections.defaultdict(list))
    ranks=collections.defaultdict(list)
    years=set()
    def add(scope,period,ident,name,stats,metrics,year=None):
        for k,label in metrics.items():
            v=stats.get(k)
            if v is not None:
                ranks[(scope,str(period),k,label)].append([ident,name,v,year])
    for file,kind,metrics in [("Scoring.csv","skater",SK),("Goalies.csv","goalie",GO)]:
        seen=set()
        for r in rows(file):
            if r["lgID"]!="NHL":continue
            y=int(r["year"]);years.add(y)
            key=(r["playerID"],y,r["stint"],r["tmID"])
            if key in seen:raise ValueError(("duplicate",file,key))
            seen.add(key)
            for phase,prefix in [("regular",""),("postseason","Post")]:
                v=vals(r,metrics,prefix)
                if not v["GP"]:continue
                people[r["playerID"]][kind+"-"+phase].append({"year":y,"team":r["tmID"],"stint":r["stint"],"stats":v})
    shards=collections.defaultdict(dict); index=[]; checks={}
    for pid,groups in sorted(people.items()):
        m=master[pid];name=(m["firstName"]+" "+m["lastName"]).strip()
        player={"id":pid,"name":name,"position":m["pos"],"sections":{}}
        for scope,stints in groups.items():
            metrics=SK if scope.startswith("skater") else GO
            byyear=collections.defaultdict(list)
            for r in stints:byyear[r["year"]].append(r["stats"])
            seasons=[{"year":y,"stats":total(rs,metrics)} for y,rs in sorted(byyear.items())]
            career=total([r["stats"] for r in seasons],metrics)
            player["sections"][scope]={"career":career,"seasons":seasons,"stints":stints}
            add(scope,"career",pid,name,career,metrics)
            for s in seasons:
                add(scope,s["year"],pid,name,s["stats"],metrics,s["year"])
                add(scope,"singleSeason",pid,name,s["stats"],metrics,s["year"])
            if name=="Wayne Gretzky" and scope=="skater-regular":checks["Gretzky"]=[career["G"],career["Pts"]]
            if name=="Martin Brodeur" and scope=="goalie-regular":checks["Brodeur"]=career["W"]
        shard=pid[:2]
        shards[shard][pid]=player;index.append([pid,name,shard])
    assert checks=={"Gretzky":[894,2857],"Brodeur":691},checks
    assert min(years)==1917 and max(years)==2017,years
    for k,v in shards.items():put(pathlib.Path("players")/(k+".json"),v)
    put(pathlib.Path("players-index.json"),index)
    teams=collections.defaultdict(list); mapping={}
    for r in rows("Teams.csv"):
        if r["lgID"]!="NHL":continue
        y=int(r["year"]);fid=r["franchID"];tid=r["tmID"]
        if (y,tid) in mapping:raise ValueError(("duplicate team season",y,tid))
        mapping[y,tid]=(fid,r["name"])
        teams[fid].append({"year":y,"team":tid,"name":r["name"],"phase":"regular","stats":vals(r,TE)})
    for r in rows("TeamsPost.csv"):
        if r["lgID"]!="NHL":continue
        y=int(r["year"]);tid=r["tmID"]
        fid,name=mapping[y,tid]
        teams[fid].append({"year":y,"team":tid,"name":name,"phase":"postseason","stats":vals(r,TE)})
    for fid,records in teams.items():
        records.sort(key=lambda r:(r["year"],r["phase"],r["team"]))
        name=records[-1]["name"]
        for phase in ("regular","postseason"):
            sub=[r for r in records if r["phase"]==phase]
            if not sub:continue
            scope="team-"+phase
            add(scope,"career",fid,name,total([r["stats"] for r in sub],TE),TE)
            for r in sub:
                add(scope,r["year"],fid,r["name"],r["stats"],TE,r["year"])
                add(scope,"singleSeason",fid,r["name"],r["stats"],TE,r["year"])
        put(pathlib.Path("franchises")/(fid+".json"),{"id":fid,"name":name,"seasons":records})
    for (scope,period,k,label),rs in sorted(ranks.items()):
        rs.sort(key=lambda r:(-r[2],r[1],r[0],r[3] or 0))
        ranked=[];prev=None;rank=0
        for i,r in enumerate(rs,1):
            if r[2]!=prev:rank=i
            prev=r[2];ranked.append([rank,*r])
        put(pathlib.Path("leaders")/scope/period/(k+".json"),{"label":label,"rows":ranked})
    put(pathlib.Path("manifest.json"),{"league":"NHL","source":"Hockey Databank v13.0 (July 10, 2018)","sourceUrl":SOURCE,"attribution":NOTICE,"license":"Hockey Databank free-use terms; prominent attribution mandatory","years":[min(years),max(years)],"seasonConvention":"start year; 2017 = 2017–18","players":len(index),"franchises":len(teams),"checks":checks,"coverageNote":"Historical source only; not current all-time rankings. Missing values remain null. Early interleague Stanley Cup finals are excluded from NHL-only tables. Source does not guarantee accuracy. Modern seasons from 2018–19 onward require reconciliation and a separately approved source. No individual game logs or rate rankings."})
    print("NHL legacy:",len(index),"players,",len(teams),"franchises; checks:",checks)
if __name__=="__main__":main()
