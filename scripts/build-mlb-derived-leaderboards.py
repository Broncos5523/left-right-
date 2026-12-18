#!/usr/bin/env python3
"""Deterministic, coverage-aware MLB regular-season counting leaderboards.

Source-reported values only; no summing uncertainty bounds or treating null as zero.
Reconcile schedule identifiers before aggregating. Keep unverified games separate.
"""
import collections,json,pathlib
ROOT=pathlib.Path("historical-data")
def load(p):return json.loads(p.read_text(encoding="utf-8"))
METRICS={"HR":"b_hr","H":"b_h","R":"b_r","RBI":"b_rbi","AB":"b_ab","BB":"b_w","SO":"b_k","SB":"b_sb"}
def rank(rows):
    out=[];previous=None;place=0
    for i,r in enumerate(sorted(rows,key=lambda r:(-r["recordedTotal"],r["playerId"])),1):
        if r["recordedTotal"]!=previous:place=i
        previous=r["recordedTotal"];out.append({"rank":place,**r})
    return out
def aggregate(games):
    totals=collections.defaultdict(lambda:collections.defaultdict(lambda:[0,0]))
    observed=collections.Counter();conflicts=collections.Counter();unknown=collections.Counter()
    for g,columns in games:
        if g["game"]["gametype"]!="regular":continue
        byplayer=collections.defaultdict(list)
        for row in g["batting"]:
            r=dict(zip(columns,row))
            if r["statType"]=="value":byplayer[r["playerId"]].append(r)
        for pid,rows in byplayer.items():
            observed[pid]+=1
            # Never assume multiple rows for a player are additive stints.
            if len(rows)!=1:
                conflicts[pid]+=1;continue
            r=rows[0]
            for metric,field in METRICS.items():
                val=r.get(field)
                if not isinstance(val,int) or val<0:
                    unknown[metric]+=1;continue
                totals[metric][pid][0]+=val;totals[metric][pid][1]+=1
    return {m:rank([{"playerId":p,"recordedTotal":v[0],"observedGames":v[1],"playerGamesInSource":observed[p],"conflictingGames":conflicts[p]} for p,v in totals[m].items()]) for m in METRICS},dict(unknown)
def match(g,b):
    return (str(g["date"]).replace("-","")==str(b.get("date")) and
            g["away"]==b.get("visteam",b.get("vteam")) and g["home"]==b.get("hometeam",b.get("hteam")) and
            g["awayScore"]==b.get("vruns") and g["homeScore"]==b.get("hruns") and str(g["gameNumber"])==str(b.get("number")))
def main():
    manifest=load(ROOT/"mlb-player-gamebook/manifest.json")
    reports=[]
    for y in manifest["years"]:
        spine={}
        for p in (ROOT/"mlb-gamebook/seasons"/str(y)).glob("[0-9][0-9].json"):
            for g in load(p)["games"]:spine[g["id"]]=g
        games=[];verified=set();excluded=0
        for p in (ROOT/"mlb-player-gamebook/seasons"/str(y)).glob("[0-9][0-9][0-9][0-9][0-9][0-9].json"):
            o=load(p)
            for g in o["games"]:
                b=g["game"]
                if b["gametype"]!="regular":continue
                gid=b["gid"]
                if gid in verified:raise ValueError(("duplicate verified game",gid))
                if gid not in spine or not match(spine[gid],b) or b.get("box")!="y":
                    excluded+=1;continue
                verified.add(gid);games.append((g,o["columns"]["batting"]))
        rankings,unknown=aggregate(games)
        if y==2025:
            judge=next(r for r in rankings["HR"] if r["playerId"]=="judga001")
            assert judge["recordedTotal"]==53,judge
            assert judge["observedGames"]==152,judge
        reports.append({"year":y,"scheduleGames":len(spine),"verifiedBoxGames":len(verified),"excludedSourceGames":excluded,"unknownMetricObservations":unknown,"leaderboards":rankings})
        print(y,len(verified),len(spine),"HR leaders",rankings["HR"][:1],flush=True)
    output=pathlib.Path("mlb-derived-leaderboards.json")
    output.write_text(json.dumps({"schema":1,"scope":"regular-season source-verified observed counting totals","source":"Retrosheet","attribution":manifest["attribution"],"policy":"Not official complete rankings. Null, negative sentinel, ambiguous repeated rows and uncertainty bounds excluded. Zero is a valid observation. Retrosheet player identifiers retained. No season totals substituted for game rows.","seasons":reports},separators=(",",":"))+"\n")
if __name__=="__main__":
    columns=["playerId","statType","b_hr"]
    g={"game":{"gametype":"regular"},"batting":[["p","value",0],["q","lower",9],["r","value",None],["s","value",2],["s","value",2]]}
    r,_=aggregate([(g,columns)])
    assert len(r["HR"])==1 and r["HR"][0]["playerId"]=="p" and r["HR"][0]["recordedTotal"]==0
    main()
