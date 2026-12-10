#!/usr/bin/env python3
"""Load an actual archived MLB game into DuckDB and verify no double counting."""
import json,pathlib,hashlib,duckdb
ROOT=pathlib.Path("historical-data/mlb-player-gamebook")
db=duckdb.connect(":memory:")
db.execute(pathlib.Path("database/historical-boxscores.sql").read_text())
def insert(table,values):
    db.execute("INSERT INTO "+table+" VALUES ("+",".join("?" for _ in values)+")",values)
def scalar(sql,args=None):return db.execute(sql,args or []).fetchone()[0]
def must_fail(table,values):
    try:insert(table,values)
    except duckdb.ConstraintException:return
    raise AssertionError(("invalid row accepted",table,values))
manifest=json.loads((ROOT/"manifest.json").read_text())
assert manifest["coverage"][-1]["checks"]["Judge_2025_regular_HR"]==53
p=ROOT/"seasons/2025/202503.json"
payload=json.loads(p.read_text())
g=next(g for g in payload["games"] if g["game"]["gid"]=="NYA202503290")
info=g["game"];gid="retrosheet:"+info["gid"]
insert("leagues",["MLB","MLB","Major League Baseball"])
insert("seasons",["MLB:2025","MLB",2025,2025,"2025"])
insert("sources",["retro","Retrosheet","https://www.retrosheet.org/","Attribution required",manifest["attribution"],None,"approved"])
insert("source_releases",["retro:2025","retro","2025 CSV",None,hashlib.sha256(p.read_bytes()).hexdigest(),manifest["coverage"][-1]["source"]])
for team in (info["hometeam"],info["visteam"]):
    insert("teams",["retro:"+team,"MLB",team,None])
    insert("team_aliases",["retro:"+team+":2025","retro:"+team,"retro",team,2025,2025,team])
d=str(info["date"])
insert("games",[gid,"MLB:2025",d[:4]+"-"+d[4:6]+"-"+d[6:],"regular","final",info["site"],None,True,"source_only"])
insert("game_aliases",["retro",info["gid"],gid,"exact_source_id","Retrosheet game identifier"])
for side,team,score in [("home",info["hometeam"],info["hruns"]),("away",info["visteam"],info["vruns"])]:
    insert("game_teams",[gid,"retro:"+team,side,score])
raw="retro:2025:"+info["gid"]+":batting"
insert("raw_boxscores",[raw,"retro:2025",gid,info["gid"],"player_box",str(p)+"#"+info["gid"],None,None])
insert("game_coverage",[gid,"retro:2025","player_box","partial","Batting rows tested; full metric completeness not certified"])
for metric,label in [("MLB:HR","Home runs"),("MLB:H","Hits")]:
    insert("metrics",[metric,"MLB",label,"count","sum",None,None])
columns=payload["columns"]["batting"]
ix=columns.index("b_hr");hx=columns.index("b_h")
players=set()
for row in g["batting"]:
    if row[2]!="value":continue
    pid="retro:"+row[0];tid="retro:"+row[1]
    if pid not in players:
        players.add(pid);insert("players",[pid,row[0],None])
        insert("player_aliases",["retro",row[0],pid,"exact_source_id","Retrosheet batting ID"])
    insert("player_participation",[gid,tid,pid,"played"])
    for metric,value in [("MLB:HR",row[ix]),("MLB:H",row[hx])]:
        oid=raw+":"+pid+":"+metric
        insert("player_game_stats",[oid,raw,gid,tid,pid,metric,"game","reported",value,"observed" if value is not None else "missing"])
        if value is not None:insert("player_stat_selection",[gid,tid,pid,metric,oid,"Exact source value"])
judge="retro:judga001";team="retro:NYA"
assert scalar("SELECT value FROM selected_player_stats WHERE player_id=? AND metric_id='MLB:HR'",[judge])==3
assert scalar("SELECT recorded_total FROM player_season_counting_totals WHERE player_id=? AND metric_id='MLB:HR'",[judge])==3
# A conflicting/alternative source row can coexist, but cannot double the selected total.
insert("player_game_stats",["bound",raw,gid,team,judge,"MLB:HR","game","lower",2,"observed"])
assert scalar("SELECT recorded_total FROM player_season_counting_totals WHERE player_id=? AND metric_id='MLB:HR'",[judge])==3
must_fail("player_game_stats",["bad",raw,gid,team,judge,"MLB:HR","bad","reported",0,"not_tracked"])
must_fail("player_stat_selection",[gid,team,judge,"MLB:HR","bound","duplicate"])
assert scalar("SELECT COUNT(*) FROM selected_player_stats WHERE value=0")>0
# Explicit unknown value cannot be turned into zero or enter a counting leaderboard.
insert("metrics",["MLB:unknown","MLB","Unavailable metric","count","sum",None,None])
insert("player_game_stats",["unknown",raw,gid,team,judge,"MLB:unknown","game","reported",None,"not_tracked"])
insert("player_stat_selection",[gid,team,judge,"MLB:unknown","unknown","negative test"])
assert scalar("SELECT COUNT(*) FROM selected_player_stats WHERE metric_id='MLB:unknown'")==0
print("DuckDB schema verified: real Retrosheet game, Judge 3 HR, source bounds not double-counted, missing values excluded, zero retained.")
