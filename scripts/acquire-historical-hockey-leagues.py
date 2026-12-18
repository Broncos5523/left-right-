#!/usr/bin/env python3
"""Acquire supplemental historical professional hockey seasons, not game boxes."""
import collections,csv,hashlib,io,json,pathlib,urllib.request
OUT=pathlib.Path("historical-hockey-leagues-acquisition")
PIN="de5944312d2e64944cfd7f61459f4c24938a387b"
BASE=f"https://raw.githubusercontent.com/rippinrobr/hockey-databank/{PIN}/"
LEAGUES={"NHA":(1909,1916),"PCHA":(1911,1923),"WCHL":(1921,1925),"WHA":(1972,1978)}
NOTICE="The information used herein was obtained free of charge from and is copyrighted by the Hockey Databank project. For more information about the Hockey Databank project please visit http://sports.groups.yahoo.com/group/hockey-databank"
TABLES=["Scoring","Goalies","Teams","TeamsPost","TeamsHalf","TeamSplits","TeamVsTeam","Coaches","AwardsPlayers","AwardsCoaches","AwardsMisc","ScoringSC","GoaliesSC","TeamsSC","SeriesPost","Master"]
def put(p,obj):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(obj,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
def fetch(name):
    url=BASE+name+".csv"
    with urllib.request.urlopen(url,timeout=60) as f:raw=f.read(8_000_001)
    assert len(raw)<8_000_001
    reader=csv.DictReader(io.StringIO(raw.decode("utf-8-sig")))
    rows=list(reader)
    assert reader.fieldnames and all(None not in r for r in rows)
    return rows,{"url":url,"sha256":hashlib.sha256(raw).hexdigest(),"sourceRows":len(rows),"columns":reader.fieldnames}
def main():
    OUT.mkdir(exist_ok=True)
    counts=collections.defaultdict(collections.Counter); players=set();coaches=set();source={}; masters=[];seasons=collections.defaultdict(set);check=[]
    for table in TABLES:
        rows,meta=fetch(table);source[table]=meta
        if table=="Master":masters=rows;continue
        groups=collections.defaultdict(list)
        for i,r in enumerate(rows,2):
            leagues=({r.get("lgIDWinner"),r.get("lgIDLoser")} if table=="SeriesPost" else {r.get("lgID")})
            selected=leagues&set(LEAGUES)
            if not selected:continue
            y=int(r["year"])
            # Cup and cross-league series remain separate, never duplicated across leagues.
            group="interleague-series" if table=="SeriesPost" and len(leagues)>1 else next(iter(selected))
            if group!="interleague-series" and table not in ("AwardsPlayers","AwardsCoaches","AwardsMisc"):
                lo,hi=LEAGUES[group];assert lo<=y<=hi,(table,group,y)
            groups[(group,y)].append({"sourceLine":i,"values":r})
            counts[group][table]+=1
            if table=="Teams":seasons[group].add(y)
            if r.get("playerID"):players.add(r["playerID"])
            if r.get("coachID"):coaches.add(r["coachID"])
            if table=="Scoring" and r.get("playerID")=="gretzwa01" and y==1978 and group=="WHA":check.append(r)
        for (group,y),items in groups.items():
            put(OUT/group/str(y)/(table+".json"),{"league":group,"startYear":y,"table":table,"rows":items,"source":meta,"attribution":NOTICE})
    identities=[r for r in masters if (r.get("playerID") and r["playerID"] in players) or (r.get("coachID") and r["coachID"] in coaches)]
    player_matches={r["playerID"] for r in identities if r.get("playerID")}
    coach_matches={r["coachID"] for r in identities if r.get("coachID")}
    put(OUT/"identities.json",{"source":source["Master"],"rows":identities,"attribution":NOTICE})
    for league,(lo,hi) in LEAGUES.items():
        assert seasons[league]==set(range(lo,hi+1)),(league,seasons[league])
        assert counts[league]["Scoring"]>0 and counts[league]["Goalies"]>0
    assert len(check)==2 and sum(int(r["G"]) for r in check)==46 and sum(int(r["Pts"]) for r in check)==110
    report={"source":"Hockey Databank v13.0","sourceRevision":PIN,"attribution":NOTICE,"sourceTables":source,"leagueRows":dict(counts),"leagueSeasons":{k:sorted(v) for k,v in seasons.items()},"sourcePlayerIds":len(players),"sourceCoachIds":len(coaches),"unresolvedPlayers":sorted(players-player_matches),"unresolvedCoaches":sorted(coaches-coach_matches),"identityRows":len(identities),"checks":{"WHA_1978_Gretzky_goals":46,"WHA_1978_Gretzky_points":110},"newGameResults":0,"productionPromotionAllowed":False,"policy":"Source-defined season/stint, team, split, award and series records. Empty values preserved as empty source strings, not zero. No game-level reconstruction, cross-provider identity merging or official NHL counting. Stanley Cup tables remain distinct from regular and league postseason fields."}
    put(OUT/"manifest.json",report)
    print(json.dumps({k:v for k,v in report.items() if k not in ("sourceTables","unresolvedPlayers","unresolvedCoaches")},sort_keys=True),flush=True)
if __name__=="__main__":main()
