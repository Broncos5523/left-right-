#!/usr/bin/env python3
"""Verify individual documentary box-score observations with team-season identities."""
import collections,json,pathlib,unicodedata
ROOT=pathlib.Path("historical-data/nba-gamebook")
OUT=pathlib.Path("nba-gap-recovery")
# Factual game observations, transcribed from the specified public scorecards.
# Columns: points, rebounds, assists, steals, blocks, FG made/attempted,
# 3PT made/attempted, FT made/attempted, offensive/defensive rebounds, turnovers, fouls.
COLUMNS="pts reb ast stl blk fgm fga fg3m fg3a ftm fta oreb dreb tov pf".split()
EVIDENCE=[
(1989,"28800195","https://craftednba.com/box-scores/46857",["https://www.basketball-reference.com/boxscores/198812060MIL.html"],{
"1610612765":"""Vinnie Johnson|16 1 3 4 0 7 16 1 3 1 2 1 0 1 2
Adrian Dantley|17 5 2 0 0 8 12 0 0 1 3 1 4 2 3
Bill Laimbeer|14 6 6 1 2 6 13 2 2 0 0 1 5 2 3
Joe Dumars|13 2 5 1 0 5 13 0 0 3 4 1 1 1 1
John Salley|2 3 1 0 1 1 4 0 0 0 0 2 1 3 3
Rick Mahorn|4 3 0 1 0 1 4 0 0 2 2 0 3 0 0
Micheal Williams|4 1 2 1 0 2 4 0 0 0 0 0 1 3 2
Isiah Thomas|7 1 3 2 0 1 7 0 0 5 5 1 0 3 3
Dennis Rodman|2 2 0 0 0 0 1 0 0 2 4 1 1 1 4
James Edwards|0 3 1 0 0 0 1 0 0 0 2 0 3 5 5
Fennis Dembo|4 5 0 1 0 1 4 0 0 2 2 2 3 0 1
Darryl Dawkins|1 0 0 0 0 0 1 0 0 1 2 0 0 0 1""",
"1610612749":"""Terry Cummings|21 12 2 2 0 8 18 0 0 5 6 1 11 5 3
Paul Pressey|13 4 11 2 0 5 6 0 0 3 3 0 4 3 3
Ricky Pierce|24 2 2 0 1 8 13 0 0 8 10 1 1 1 2
Larry Krystkowiak|9 8 1 2 0 4 7 0 0 1 2 3 5 0 4
Sidney Moncrief|12 4 0 1 0 5 9 0 0 2 2 2 2 6 0
Jay Humphries|6 2 7 1 0 3 6 0 0 0 0 1 1 3 3
Jack Sikma|10 5 2 3 0 4 9 0 0 2 2 0 5 1 6
Paul Mokeski|8 3 0 1 1 3 4 0 0 2 2 0 3 1 4
Fred Roberts|2 1 0 0 0 1 1 0 0 0 0 0 1 1 1
Randy Breuer|0 3 0 0 1 0 0 0 0 0 0 0 3 1 0
Tito Horford|2 1 0 0 2 0 2 0 0 2 2 0 1 2 0
Mark Davis|2 1 1 0 0 1 1 0 0 0 0 0 1 0 0"""}),
(1993,"29200702","https://craftednba.com/box-scores/7828",["https://www.nba.com/game/0029200702/box-score","https://www.statmuse.com/nba/game/2-26-1993-lac-at-gsw-35249"],{
"1610612746":"""Mark Jackson|10 11 14 2 1 4 12 0 1 2 4 2 9 0 1
Ron Harper|24 6 4 4 1 9 17 2 5 4 6 1 5 6 4
Ken Norman|12 3 4 1 1 5 17 0 1 2 2 1 2 3 2
Stanley Roberts|17 6 0 2 1 7 12 0 0 3 8 4 2 3 6
Loy Vaught|10 7 0 1 1 4 5 0 0 2 2 1 6 0 3
Lester Conner|6 6 4 2 0 2 6 0 0 2 2 4 2 2 2
Danny Manning|20 1 2 1 0 8 8 0 0 4 5 0 1 4 3
Gary Grant|7 3 1 1 0 3 9 1 1 0 0 1 2 3 5
Elmore Spencer|0 0 0 0 1 0 0 0 0 0 0 0 0 1 1""",
"1610612744":"""Tyrone Hill|6 15 2 2 0 2 6 0 0 2 4 4 11 3 4
Latrell Sprewell|27 3 0 1 1 9 17 3 7 6 6 2 1 2 1
Tim Hardaway|25 7 11 2 0 9 20 1 7 6 8 3 4 4 2
Victor Alexander|10 9 2 1 1 3 9 0 0 4 10 0 9 5 4
Sarunas Marciulionis|9 5 4 3 0 2 6 0 2 5 8 1 4 4 1
Chris Gatling|4 2 1 1 0 1 3 0 0 2 2 1 1 0 2
Sean Higgins|11 2 0 0 0 5 10 1 1 0 0 1 1 1 3
Jeff Grayer|2 0 1 1 0 1 1 0 0 0 0 0 0 3 2
Byron Houston|4 2 0 0 0 2 3 0 0 0 0 0 2 1 2
Alton Lister|0 0 0 0 0 0 0 0 0 0 2 0 0 0 2"""}),
(1995,"29400387","https://craftednba.com/box-scores/1508",["https://www.nba.com/game/0029400387/box-score","https://www.latimes.com/archives/la-xpm-1995-01-06-sp-16866-story.html"],{
"1610612755":"""Dana Barros|26 4 7 0 0 9 18 4 6 4 4 1 3 3 2
Clarence Weatherspoon|22 7 2 0 0 7 17 0 0 8 10 3 4 3 2
Willie Burton|7 4 3 2 0 1 7 1 3 4 5 0 4 4 1
Sharone Wright|18 6 0 1 0 8 15 0 0 2 4 4 2 2 3
Scott Williams|5 10 0 2 0 2 6 0 0 1 1 4 6 0 1
Greg Graham|2 2 1 0 0 1 4 0 1 0 0 2 0 1 2
Tim Perry|3 5 0 0 1 1 1 0 0 1 2 0 5 0 2
B.J. Tyler|4 2 4 0 0 2 3 0 0 0 0 1 1 1 1
Shawn Bradley|4 6 0 0 5 2 4 0 0 0 0 2 4 1 5
Jeff Grayer|2 0 0 0 0 1 1 0 0 0 0 0 0 2 1
Derrick Alston|0 0 0 0 0 0 0 0 0 0 0 0 0 0 1""",
"1610612746":"""Loy Vaught|25 12 2 3 0 12 20 0 0 1 3 1 11 0 4
Pooh Richardson|14 3 14 3 0 5 11 1 1 3 4 1 2 2 5
Lamond Murray|13 5 1 2 2 5 16 1 2 2 4 1 4 2 2
Tony Massenburg|18 8 0 0 2 8 11 0 0 2 4 3 5 1 3
Terry Dehere|12 3 4 1 0 4 10 0 1 4 4 1 2 1 3
Gary Grant|7 2 6 1 0 2 4 0 1 3 4 1 1 2 2
Bo Outlaw|2 2 0 1 2 1 3 0 0 0 0 2 0 1 3
Eric Piatkowski|4 1 0 0 0 2 4 0 0 0 0 1 0 0 1
Eric Riley|0 0 0 1 0 0 1 0 1 0 0 0 0 0 0"""})]
def read(p):return json.loads(p.read_text())
def norm(v):return "".join(c for c in unicodedata.normalize("NFKD",str(v).casefold()) if c.isalnum())
def main():
    names=read(ROOT/"players-index.json");reports=[]
    for year,gid,source,refs,evidence in EVIDENCE:
        roster=collections.defaultdict(set);target=None
        for p in sorted((ROOT/"seasons"/str(year)).glob("[0-9][0-9].json")):
            for g in read(p)["games"]:
                if g["game"][0]==gid:assert target is None;target=g
                for r in g["players"]:roster[r[1]].add(r[0])
        assert target and not target["players"]
        game=target["game"];_,date,phase,h,a,hs,away=game
        assert set(evidence)=={h,a}
        players=[];unresolved=[];issues=[]
        for tid,lines in evidence.items():
            total=0
            for line in lines.splitlines():
                name,values=line.split("|");v=list(map(int,values.split()));assert len(v)==len(COLUMNS)
                stats=dict(zip(COLUMNS,v));total+=stats["pts"]
                assert stats["pts"]==2*stats["fgm"]+stats["fg3m"]+stats["ftm"]
                assert stats["reb"]==stats["oreb"]+stats["dreb"]
                assert 0<=stats["fg3m"]<=stats["fgm"]<=stats["fga"] and stats["fg3m"]<=stats["fg3a"]<=stats["fga"] and 0<=stats["ftm"]<=stats["fta"]
                match=[pid for pid in roster[tid] if norm(names.get(pid,""))==norm(name)]
                # Archive abbreviates this specific historical player, not a fuzzy surname join.
                if not match and (year,gid,tid,name)==(1995,"29400387","1610612755","Clarence Weatherspoon"):
                    if names.get("221")=="Clar. Weatherspoon" and "221" in roster[tid]:match=["221"]
                if len(match)!=1:unresolved.append({"name":name,"teamId":tid,"candidates":match,"stats":stats});continue
                players.append({"playerId":match[0],"name":name,"teamId":tid,"stats":stats})
            assert total==(hs if tid==h else away)
        assert len({p["playerId"] for p in players})==len(players)
        result={"game":game,"source":source,"references":refs,"status":"documentary_candidate" if not unresolved else "identity_review","players":players,"unresolved":unresolved,"productionPromotionAllowed":False,"policy":"Transcribed factual counting statistics. Name matches must be unique within the team-season. The two unidentified CraftedNBA rows are explicitly identified as Loy Vaught by alternate published evidence. Minutes, plus-minus and undocumented metrics excluded. Not an independently authenticated full box or permission to republish."}
        out=OUT/"legacy-documentary";out.mkdir(parents=True,exist_ok=True)
        (out/(gid+".json")).write_text(json.dumps(result,ensure_ascii=False,separators=(",",":"))+"\n")
        report={"gameId":gid,"year":year,"status":result["status"],"playerRows":len(players),"unresolved":unresolved};reports.append(report)
        print("NBA_LEGACY_DOCUMENTARY",json.dumps(report,sort_keys=True),flush=True)
    (OUT/"legacy-documentary/manifest.json").write_text(json.dumps({"games":reports,"productionPromotionAllowed":False},separators=(",",":"))+"\n")
if __name__=="__main__":main()
