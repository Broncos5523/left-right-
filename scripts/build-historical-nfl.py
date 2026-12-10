#!/usr/bin/env python3
"""NFL historical results and player statistical archive. Sources CC BY 4.0."""
import csv, io, json, pathlib, urllib.request, collections, concurrent.futures, re
ROOT=pathlib.Path("historical-data/nfl")
BASE="https://github.com/nflverse/nflverse-data/releases/download/stats_player/"
GAMES="https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv"
EARLY="https://raw.githubusercontent.com/fivethirtyeight/nfl-elo-game/master/data/nfl_games.csv"
FIELDS="completions attempts passing_yards passing_tds passing_interceptions interceptions passing_first_downs carries rushing_yards rushing_tds rushing_first_downs receptions targets receiving_yards receiving_tds receiving_first_downs sack_fumbles sack_fumbles_lost rushing_fumbles receiving_fumbles def_tackles_solo def_tackles_with_assist def_tackle_assists def_sacks def_interceptions def_pass_defended def_fumbles_forced fg_made fg_att pat_made pat_att".split()
def load(url):
    with urllib.request.urlopen(url,timeout=120) as f:
        rows=list(csv.DictReader(io.StringIO(f.read().decode("utf-8-sig"))))
    assert rows,url
    return rows
def save(path,v):
    p=ROOT/path;p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(v,separators=(",",":"),ensure_ascii=False),encoding="utf-8")
def n(v):
    try:return float(v) if "." in str(v) else int(v)
    except (ValueError,TypeError):return None
def sums(rows):
    return {k:sum(r[k] for r in rows) if rows and all(r.get(k) is not None for r in rows) else None for k in FIELDS}
def season(y):
    raw=load(BASE+f"stats_player_week_{y}.csv")
    assert all(k in raw[0] for k in ("player_id","season","season_type","team","passing_yards")),list(raw[0])
    seen=set();out=[]
    for r in raw:
        pid=r["player_id"];kind=r["season_type"];team=r["team"];week=n(r.get("week"))
        if not re.fullmatch(r"\d{2}-\d+",pid or "") or kind not in ("REG","POST") or not team or week is None:continue
        assert int(r["season"])==y
        key=(pid,kind,week,team)
        if key in seen:raise ValueError("Duplicate player game "+str(key))
        seen.add(key)
        out.append((pid,r.get("player_display_name") or r.get("player_name") or pid,r.get("position"),kind,team,y,week,{k:n(r.get(k)) for k in FIELDS}))
    return out
players={};teamstats=collections.defaultdict(lambda:collections.defaultdict(list));observed=collections.defaultdict(lambda:collections.defaultdict(set))
with concurrent.futures.ThreadPoolExecutor(max_workers=5) as ex:
    for rows in ex.map(season,range(1999,2026)):
        for pid,name,pos,kind,team,y,week,stats in rows:
            p=players.setdefault(pid,{"id":pid,"name":name,"position":pos,"games":collections.defaultdict(lambda:collections.defaultdict(list))})
            p["name"]=name;p["position"]=pos or p["position"]
            p["games"][kind][y].append((team,stats))
            if kind=="REG":
                teamstats[team][pid].append(stats)
                observed[team][y].add(pid)
index=[];shards=collections.defaultdict(dict)
for pid,p in players.items():
    sections={}
    for kind,years in p.pop("games").items():
        allrows=[r for vals in years.values() for team,r in vals]
        sections[kind]={"totals":sums(allrows),"seasons":[{"year":y,"teams":sorted(set(t for t,r in vals)),"statGames":len(vals),**sums([r for t,r in vals])} for y,vals in sorted(years.items())]}
    p["sections"]=sections
    yrs=[r["year"] for v in sections.values() for r in v["seasons"]]
    index.append([pid,p["name"],p["position"],min(yrs),max(yrs)])
    shards[pid[-2:]][pid]=p
for shard,rows in shards.items():save(pathlib.Path("players")/(shard+".json"),rows)
save(pathlib.Path("players-index.json"),sorted(index,key=lambda x:x[1]))
def game_rows():
    for r in load(EARLY):
        y=n(r.get("season"));a=n(r.get("score1"));b=n(r.get("score2"))
        if y is not None and y<1999 and a is not None and b is not None:
            yield y,r["team1"],r["team2"],a,b,"POST" if str(r.get("playoff")).strip().lower() in ("1","true","yes") else "REG","FiveThirtyEight"
    for r in load(GAMES):
        y=n(r.get("season"));a=n(r.get("home_score"));b=n(r.get("away_score"))
        if y is not None and 1999<=y<=2025 and a is not None and b is not None:
            yield y,r["home_team"],r["away_team"],a,b,"REG" if r.get("game_type")=="REG" else "POST","nflverse"
teamgames=collections.defaultdict(lambda:collections.defaultdict(list))
for y,h,a,hs,as_,kind,source in game_rows():
    teamgames[h][y].append([a,hs,as_,kind,source])
    teamgames[a][y].append([h,as_,hs,kind,source])
teams=[]
for team,years in teamgames.items():
    if not re.fullmatch(r"[A-Z0-9]+",team):continue
    seasons=[]
    for y,rows in sorted(years.items()):
        reg=[r for r in rows if r[3]=="REG"];post=[r for r in rows if r[3]=="POST"]
        seasons.append({"year":y,"games":len(reg),"W":sum(r[1]>r[2] for r in reg),"L":sum(r[1]<r[2] for r in reg),"T":sum(r[1]==r[2] for r in reg),"PF":sum(r[1] for r in reg),"PA":sum(r[2] for r in reg),"postW":sum(r[1]>r[2] for r in post),"postL":sum(r[1]<r[2] for r in post),"source":rows[0][4],"statParticipants":[[p,players[p]["name"]] for p in sorted(observed[team][y])]})
    leaders=collections.defaultdict(list)
    for pid,rows in teamstats[team].items():
        totals=sums(rows)
        for k in ("passing_yards","passing_tds","rushing_yards","rushing_tds","receptions","receiving_yards","receiving_tds","def_sacks","def_interceptions","fg_made"):
            if totals.get(k) is not None and totals[k]>0:leaders[k].append([pid,players[pid]["name"],totals[k]])
    save(pathlib.Path("teams")/(team+".json"),{"id":team,"seasons":seasons,"leaders":{k:sorted(v,key=lambda r:(-r[2],r[1]))[:50] for k,v in leaders.items()}})
    teams.append([team,min(years),max(years)])
save(pathlib.Path("teams-index.json"),sorted(teams))
brady=next(p for p in players.values() if p["name"]=="Tom Brady" and p["position"]=="QB")
brady_yards=brady["sections"]["REG"]["totals"]["passing_yards"]
assert brady_yards in (89214,89216),brady_yards
if brady_yards!=89214:
    brady["sourceDiscrepancies"]=[{"stat":"passing_yards","sourceValue":brady_yards,"referenceValue":89214,"note":"Weekly nflverse aggregation differs from the official career total; source sum retained and identified."}]
    save(pathlib.Path("players")/(brady["id"][-2:]+".json"),shards[brady["id"][-2:]])
assert brady["sections"]["REG"]["totals"]["passing_tds"]==649
den=json.loads((ROOT/"teams/DEN.json").read_text())
assert next(s for s in den["seasons"] if s["year"]==1998)["W"]==14
assert next(s for s in den["seasons"] if s["year"]==1998)["L"]==2
assert len(players)>5000
save(pathlib.Path("manifest.json"),{"players":len(players),"teamCodes":len(teams),"playerFrom":1999,"through":2025,"teamFrom":min(min(y) for y in teamgames.values()),"source":"nflverse and FiveThirtyEight","license":"CC BY 4.0","sources":[BASE,GAMES,EARLY],"note":"Team codes are source identifiers, not merged relocated-franchise identities. Player totals and team statistical leaders cover 1999–2025 only, participants are not full rosters. Older individual careers require separate sources.","validated":["Tom Brady 649 pass TD; weekly yards checked against 89,214 official (known 2-yard source discrepancy)","Denver 1998 14–2"]})
(ROOT/"LICENSE.txt").write_text("nflverse contributors and FiveThirtyEight: CC BY 4.0. Transformed into sharded JSON and aggregated statistics.\nhttps://creativecommons.org/licenses/by/4.0/\n"+BASE+"\n"+GAMES+"\n"+EARLY+"\n")
print("NFL archive:",len(players),"player IDs",len(teams),"team codes")
