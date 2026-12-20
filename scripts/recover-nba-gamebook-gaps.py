#!/usr/bin/env python3
"""Supplement NBA gamebooks from NBA Stats; exact IDs, dates, teams, scores only."""
import collections,csv,hashlib,io,json,pathlib,datetime,urllib.request
ROOT=pathlib.Path("historical-data/nba-gamebook")
OUT=pathlib.Path("nba-gap-recovery")
BASE="https://github.com/sportsdataverse/sportsdataverse-data/releases/download/nba_stats_player_game_logs/"
METRICS="pts ast reb oreb dreb stl blk tov pf fgm fga fg3m fg3a ftm fta min plus_minus".split()
def read(p):return json.loads(p.read_text())
def put(p,v):
    p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False,separators=(",",":"))+"\n")
def num(v):
    if v is None or str(v).strip().lower() in ("","na","nan","null"):return None
    x=float(v)
    if not x.is_integer():raise ValueError(("noninteger",v))
    return int(x)
def ident(v):
    n=num(v);return str(n) if n and n>0 else None
def valid_player(s):
    for k in ("pts","fgm","fga","fg3m","fg3a","ftm","fta"):
        if s.get(k) is None:return False
    if s["pts"]!=2*s["fgm"]+s["fg3m"]+s["ftm"]:return False
    if not (0<=s["fg3m"]<=s["fgm"]<=s["fga"] and s["fg3m"]<=s["fg3a"]<=s["fga"] and 0<=s["ftm"]<=s["fta"]):return False
    return not all(s.get(k) is not None for k in ("reb","oreb","dreb")) or s["reb"]==s["oreb"]+s["dreb"]
def main():
    reports=[]
    baseline=read(ROOT/"manifest.json")["coverage"]
    legacy_gaps=[]
    for y in (1963,1989,1993,1995):
        games=[g for p in sorted((ROOT/"seasons"/str(y)).glob("[0-9][0-9].json")) for g in read(p)["games"]]
        assert len(games)==baseline[str(y)]["games"],("incomplete legacy checkout",y,len(games))
        assert len({g["game"][0] for g in games})==len(games),("duplicate legacy game",y)
        gaps=[g["game"] for g in games if not g["players"]]
        assert len(gaps)==baseline[str(y)]["games"]-baseline[str(y)]["gamesWithPlayerRows"],("legacy gap count mismatch",y)
        for gid,date,phase,h,a,hs,away in gaps:
            row={"year":y,"gameId":gid,"date":date,"phase":phase,"homeTeamId":h,"awayTeamId":a,"homeScore":hs,"awayScore":away,"status":"missing_player_rows"}
            legacy_gaps.append(row)
            print("NBA_LEGACY_GAP",json.dumps(row,sort_keys=True),flush=True)
    put(OUT/"legacy-missing-games.json",{"games":legacy_gaps,"productionPromotionAllowed":False})
    for y in (1997,1999,2000,2001,2003,2004,2005,2010,2012,2018,2022,2027):
        old={}
        for p in sorted((ROOT/"seasons"/str(y)).glob("[0-9][0-9].json")):
            for g in read(p)["games"]:
                gid=ident(g["game"][0]);assert gid not in old;old[gid]=g
        assert len(old)==baseline[str(y)]["games"] and len(old)>0,("incomplete season checkout",y,len(old),baseline[str(y)]["games"])
        url=BASE+f"player_game_logs_{y}.csv"
        with urllib.request.urlopen(url,timeout=120) as r:raw=r.read(25_000_001)
        assert len(raw)<25_000_001
        reader=csv.DictReader(io.StringIO(raw.decode("utf-8-sig")))
        required={"game_id","game_date","team_id","player_id","player_name","season_type","pts","fgm","fga","fg3m","fg3a","ftm","fta"}
        assert required<=set(reader.fieldnames),reader.fieldnames
        candidates=collections.defaultdict(list);counts=collections.Counter();unmatched=[]
        for line,r in enumerate(reader,2):
            gid=ident(r["game_id"]);pid=ident(r["player_id"]);tid=ident(r["team_id"])
            phase={"regular-season":"REG","regular season":"REG","playoffs":"POST","postseason":"POST"}.get(r["season_type"].lower())
            if not phase:counts["otherPhaseRows"]+=1;continue
            if not gid or not tid:counts["unidentifiedRows"]+=1;continue
            entry={"sourceLine":line,"playerId":pid,"teamId":tid,"name":r["player_name"],"date":r["game_date"][:10],"phase":phase,"stats":{k:num(r.get(k)) for k in METRICS},"raw":r}
            candidates[gid].append(entry)
        results=[]
        for gid,g in sorted(old.items()):
            _,date,phase,h,a,hs,away=g["game"];rows=candidates.get(gid,[]);issues=[]
            players=[p for p in rows if p["playerId"]];teams=[p for p in rows if not p["playerId"]]
            if not rows:issues.append("source_game_missing")
            if any(p["date"]!=date or p["phase"]!=phase or p["teamId"] not in (h,a) for p in rows):issues.append("scope_conflict")
            if not players:issues.append("missing_player_rows")
            if len({p["playerId"] for p in players})!=len(players):issues.append("duplicate_player")
            if any(not valid_player(p["stats"]) for p in players):issues.append("individual_arithmetic_or_missing_shooting")
            for tid,score in ((h,hs),(a,away)):
                p=[r for r in players if r["teamId"]==tid]
                if not p or any(r["stats"]["pts"] is None for r in p) or sum(r["stats"]["pts"] for r in p)!=score:issues.append("player_points_conflict:"+tid)
                t=[r for r in teams if r["teamId"]==tid]
                if t and (len(t)!=1 or t[0]["stats"]["pts"]!=score):issues.append("team_points_conflict:"+tid)
            old_points={tid:sum(p[2] for p in g["players"] if p[1]==tid and type(p[2]) is int) for tid in (h,a)}
            old_valid=bool(g["players"]) and all(type(p[2]) is int for p in g["players"]) and old_points=={h:hs,a:away}
            status="existing_rows_retained" if old_valid else ("replacement_candidate" if g["players"] else "recovered_candidate") if not issues else "withheld"
            counts[status]+=1
            for issue in issues:counts["issue:"+issue.split(":")[0]]+=1
            if status=="recovered_candidate":counts["recoveredPlayerRows"]+=len(players)
            if status=="replacement_candidate":
                counts["replacementPlayerRows"]+=len(players)
                counts["replacedOriginalRows"]+=len(g["players"])
                print("NBA_SCORE_CONFLICT_RECOVERY",json.dumps({"year":y,"gameId":gid,"date":date,"oldPoints":old_points,"expectedPoints":{h:hs,a:away},"originalPlayerRows":len(g["players"]),"candidatePlayerRows":len(players)},sort_keys=True),flush=True)
            results.append({"game":g["game"],"status":status,"existingPlayers":g["players"],"existingPointsReconciled":old_valid,"sourcePlayers":players,"sourceTeamRows":teams,"issues":issues})
        for gid,rows in candidates.items():
            if gid not in old:unmatched.append({"gameId":gid,"rows":rows})
        counts["sourceOnlyGames"]=len(unmatched);counts["existingGames"]=len(old)
        assert counts["existing_rows_retained"]+counts["recovered_candidate"]+counts["replacement_candidate"]+counts["withheld"]==len(old)
        report={"year":y,"counts":dict(counts),"source":url,"sha256":hashlib.sha256(raw).hexdigest(),"sourceColumns":reader.fieldnames}
        put(OUT/f"{y}.json",{"report":report,"games":results,"sourceOnly":unmatched});reports.append(report)
        print("NBA_GAP_RECOVERY",json.dumps(report,sort_keys=True),flush=True)
    put(OUT/"manifest.json",{"schema":1,"reports":reports,"productionPromotionAllowed":False,"policy":"Existing score-reconciled rows retained. Conflicting boxes may be staged as replacement candidates but originals retained. Candidate rows require exact NBA game ID, date, phase, team IDs and both final scores from player points, plus shooting/rebound checks. No inferred statistics, duplicate identity merge, or new game publication. Source-only games and all raw rows retained. SportsDataverse hoopR NBA Stats attribution; verify upstream rights before publishing."})
if __name__=="__main__":main()
