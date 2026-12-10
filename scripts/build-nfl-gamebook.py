#!/usr/bin/env python3
"""Build historical NFL game browser and coverage-bounded single-game leader tables."""
import collections,csv,io,json,pathlib,urllib.request,math,re,concurrent.futures
ROOT=pathlib.Path("historical-data/nfl-gamebook")
EARLY="https://raw.githubusercontent.com/fivethirtyeight/nfl-elo-game/master/data/nfl_games.csv"
GAMES="https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv"
STATS="https://github.com/nflverse/nflverse-data/releases/download/stats_player/"
METRICS="completions attempts passing_yards passing_tds passing_interceptions carries rushing_yards rushing_tds receptions targets receiving_yards receiving_tds def_sacks def_interceptions def_tackles_solo def_fumbles_forced fg_made fg_att pat_made pt_yards punt_return_yards kickoff_return_yards".split()
def load(url):
    with urllib.request.urlopen(url,timeout=120) as f:
        data=list(csv.DictReader(io.StringIO(f.read().decode("utf-8-sig"))))
    if not data:raise ValueError(("empty",url))
    return data
def number(v):
    try:
        n=float(v)
        return (int(n) if n.is_integer() else n) if math.isfinite(n) else None
    except (TypeError,ValueError):return None
def put(path,obj):
    p=ROOT/path;p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(obj,ensure_ascii=False,allow_nan=False,separators=(",",":"))+"\n",encoding="utf-8")
def get_year(y):return y,load(STATS+f"stats_player_week_{y}.csv")
# Modern (1999+) only. Never apply STL to older Cardinals seasons.
ALIASES={"OAK":"LV","SD":"LAC","STL":"LA","LAR":"LA","JAC":"JAX","WSH":"WAS","WFT":"WAS","ARZ":"ARI","BLT":"BAL","CLV":"CLE","HST":"HOU"}
def canonical(team):return ALIASES.get(team,team)
def selftest():
    assert canonical("OAK")==canonical("LV")
    assert canonical("SD")==canonical("LAC")
    assert canonical("STL")==canonical("LAR")==canonical("LA")
    assert canonical("LA")!=canonical("LAC")
    assert canonical("HOU")!=canonical("TEN")
def main():
    selftest()
    seasons=collections.defaultdict(list);lookup={};alias_lookup=collections.defaultdict(list);ids=set()
    for r in load(EARLY):
        y=int(r["season"])
        if y>=1999:continue
        a,b=number(r["score1"]),number(r["score2"])
        if a is None or b is None:continue
        game={"id":f'early-{r["date"]}-{r["team1"]}-{r["team2"]}',"date":r["date"],"season":y,"phase":"POST" if r["playoff"].lower() in ("1","true","yes") else "REG","team1":r["team1"],"team2":r["team2"],"score1":a,"score2":b,"homeAwayVerified":False,"week":None,"source":"FiveThirtyEight"}
        if game["id"] in ids:raise ValueError(("duplicate game",game["id"]))
        ids.add(game["id"]);seasons[y].append(game)
    for r in load(GAMES):
        y=int(r["season"])
        if not 1999<=y<=2025:continue
        a,b=number(r["home_score"]),number(r["away_score"])
        if a is None or b is None:continue
        phase="REG" if r["game_type"]=="REG" else "POST"
        game={"id":r["game_id"],"date":r["gameday"],"season":y,"phase":phase,"week":number(r["week"]),"team1":r["home_team"],"team2":r["away_team"],"score1":a,"score2":b,"homeAwayVerified":r.get("location")!="Neutral","source":"nflverse"}
        if game["id"] in ids:raise ValueError(("duplicate game",game["id"]))
        ids.add(game["id"]);seasons[y].append(game)
        for team in (game["team1"],game["team2"]):
            key=(y,phase,game["week"],team)
            if key in lookup:raise ValueError(("duplicate team-week",key))
            lookup[key]=game["id"]
            alias_lookup[(y,phase,game["week"],canonical(team))].append((game["id"],team))
    assert min(seasons)==1920 and max(seasons)==2025
    den=[g for g in seasons[1998] if g["phase"]=="REG" and "DEN" in (g["team1"],g["team2"])]
    assert len(den)==16 and sum((g["score1"]>g["score2"]) if g["team1"]=="DEN" else (g["score2"]>g["score1"]) for g in den)==14
    for y,games in sorted(seasons.items()):
        games.sort(key=lambda r:(r["date"],r["id"]))
        put(pathlib.Path("seasons")/f"{y}.json",{"season":y,"games":games})
    leaders=collections.defaultdict(list);coverage=[];checks={};unmatched=0;linked=0;alias_matches=0;unmatched_groups=collections.Counter()
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        for y,source in pool.map(get_year,range(1999,2026)):
            box=collections.defaultdict(list);seen=set();seen_linked=set()
            for r in source:
                pid=r["player_id"];phase=r["season_type"];team=r["team"];week=number(r["week"])
                if not re.fullmatch(r"\d{2}-\d+",pid or "") or phase not in ("REG","POST") or not team or week is None:continue
                key=(pid,phase,team,week)
                if key in seen:raise ValueError(("duplicate player game",y,key))
                seen.add(key)
                gid=lookup.get((y,phase,week,team))
                schedule_team=team
                match_method="exact"
                if gid is None:
                    candidates=alias_lookup.get((y,phase,week,canonical(team)),[])
                    if len(candidates)==1:
                        gid,schedule_team=candidates[0]
                        match_method="team-alias"
                        alias_matches+=1
                if gid is None:
                    unmatched+=1
                    unmatched_groups[(y,phase,week,team)]+=1
                    continue
                link_key=(gid,pid,schedule_team)
                if link_key in seen_linked:raise ValueError(("duplicate linked player",link_key))
                seen_linked.add(link_key)
                linked+=1
                name=r.get("player_display_name") or r.get("player_name") or pid
                stats={k:number(r.get(k)) for k in METRICS}
                box[gid].append({"id":pid,"name":name,"team":schedule_team,"sourceTeam":team,"matchMethod":match_method,"position":r.get("position"),"stats":stats})
                for k,v in stats.items():
                    if v is not None and v>0:
                        leaders[(phase,k)].append([pid,name,schedule_team,y,week,gid,v])
                if y==2013 and name=="Peyton Manning" and phase=="REG" and week==1:checks["Manning_2013_week1_passTD"]=stats["passing_tds"]
            for game in seasons[y]:
                gid=game["id"]
                if gid in box:put(pathlib.Path("boxscores")/str(y)/(gid+".json"),{"game":game,"players":box[gid],"coverage":"nflverse recorded statistical participants; not a complete participation or play-by-play log."})
            coverage.append({"year":y,"games":len(seasons[y]),"boxscores":len(box),"statRows":sum(map(len,box.values()))})
    assert checks=={"Manning_2013_week1_passTD":7},checks
    assert linked>=445355,("linked rows fell below initial verified build",linked)
    for (phase,k),rows in sorted(leaders.items()):
        rows.sort(key=lambda r:(-r[-1],r[3],r[4],r[0]))
        ranked=[];prev=None;rank=0
        for i,r in enumerate(rows,1):
            if r[-1]!=prev:rank=i
            prev=r[-1];ranked.append([rank,*r])
            if i>=50 and (i==len(rows) or rows[i][-1]!=prev):break
        put(pathlib.Path("leaders")/phase/(k+".json"),{"metric":k,"scope":"singleGame","from":1999,"through":2025,"eligibleRows":len(rows),"columns":["rank","playerId","name","team","year","week","gameId","value"],"rows":ranked})
    put(pathlib.Path("manifest.json"),{"league":"NFL","gameYears":[1920,2025],"boxscoreYears":[1999,2025],"games":len(ids),"coverage":coverage,"linkedStatRows":linked,"unmatchedStatRows":unmatched,"aliasMatchedRows":alias_matches,"unmatchedGroups":[{"year":y,"phase":p,"week":w,"team":t,"rows":n} for (y,p,w,t),n in sorted(unmatched_groups.items())],"checks":checks,"sourceUrls":[EARLY,GAMES,STATS],"license":"CC BY 4.0; nflverse and FiveThirtyEight contributors","note":"Historic scores before 1999 lack verified home/away and week labels; Historical franchise codes remain unreconciled; modern joins use unique relocation/alias matches only, retaining original stat-source team labels. Modern boxscores contain recorded statistical participants only. No pre-1999 player statistics or single-game claims."})
    print("NFL games",len(ids),"linked stat rows",linked,"unmatched",unmatched,"alias matches",alias_matches,"checks",checks)
if __name__=="__main__":main()
