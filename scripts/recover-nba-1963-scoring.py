#!/usr/bin/env python3
"""Recover documented 1963 scoring fields, with explicit source and team-season identity checks."""
import collections,json,pathlib,unicodedata
ROOT=pathlib.Path("historical-data/nba-gamebook")
OUT=pathlib.Path("nba-gap-recovery")
# Individual factual scoring observations from the published 1963 scorecard.
# Attempts, assists, fouls, rebounds and minutes are not established by this source.
EVIDENCE={
"1610612755":[("Al Bianchi",5,0,10),("Len Chappell",7,5,19),("Larry Costello",2,8,12),("Dave Gambee",3,6,12),("Hal Greer",6,2,14),("Red Kerr",3,5,11),("Paul Neumann",8,4,20),("Dolph Schayes",7,1,15),("Lee Shaffer",11,8,30),("Chet Walker",7,1,15),("Ben Warley",2,0,4)],
"1610612765":[("Dave DeBusschere",6,4,16),("Walter Dukes",1,2,4),("Johnny Egan",5,4,14),("Bob Ferry",1,1,3),("Bailey Howell",5,9,19),("Darrall Imhoff",1,3,5),("Willie Jones",6,2,14),("Kevin Loughery",8,1,17),("Jackie Moreland",5,0,10),("Don Ohl",9,7,25),("Ray Scott",4,0,8)]}
ALIASES={"redkerr":{"johnnykerr","johnkerr","johnredkerr"},"johnnyegan":{"johnegan"}}
FIELDS="pts ast reb oreb dreb stl blk tov pf fgm fga fg3m fg3a ftm fta min plus_minus".split()
def read(p):return json.loads(p.read_text())
def norm(v):return "".join(c for c in unicodedata.normalize("NFKD",str(v).casefold()) if c.isalnum())
def main():
    names=read(ROOT/"players-index.json")
    teams=collections.defaultdict(set);target=None
    for p in sorted((ROOT/"seasons/1963").glob("[0-9][0-9].json")):
        for g in read(p)["games"]:
            if g["game"][0]=="26200259":
                assert target is None;target=g
            for row in g["players"]:teams[row[1]].add(row[0])
    assert target and target["game"]==["26200259","1963-02-08","REG","1610612765","1610612755",135,162] and not target["players"]
    players=[];unresolved=[]
    for tid,rows in EVIDENCE.items():
        expected=162 if tid=="1610612755" else 135
        assert sum(r[3] for r in rows)==expected
        for name,fgm,ftm,pts in rows:
            assert 2*fgm+ftm==pts
            keys={norm(name)}|ALIASES.get(norm(name),set())
            matches=[pid for pid in teams[tid] if norm(names.get(pid,"")) in keys]
            stats=dict.fromkeys(FIELDS);stats.update(pts=pts,fgm=fgm,ftm=ftm)
            if len(matches)!=1:unresolved.append({"name":name,"teamId":tid,"candidates":matches,"stats":stats});continue
            players.append({"playerId":matches[0],"name":name,"teamId":tid,"stats":stats})
    assert len({r["playerId"] for r in players})==len(players)
    assert len(players)+len(unresolved)==22
    status="partial_scoring_box_candidate" if not unresolved else "identity_review_required"
    result={"game":target["game"],"status":status,"players":players,"unresolved":unresolved,"source":"https://basketball.realgm.com/nba/boxscore/1963-02-08/Syracuse-at-Detroit/176752","scoreCorroboration":["https://www.nba.com/game/0026200259/box-score","https://www.basketball-reference.com/boxscores/196302080DET.html"],"productionPromotionAllowed":False,"policy":"Only points, field goals made, and free throws made established here. All other metrics remain null. No full box claim or independent authentication of every field; identities require exact name or explicit alias in same team-season."}
    OUT.mkdir(exist_ok=True)
    (OUT/"legacy-1963-scoring.json").write_text(json.dumps(result,ensure_ascii=False,separators=(",",":"))+"\n")
    print("NBA_LEGACY_1963",json.dumps({"status":status,"mappedRows":len(players),"unresolved":unresolved,"sourcePoints":297},sort_keys=True),flush=True)
if __name__=="__main__":main()
