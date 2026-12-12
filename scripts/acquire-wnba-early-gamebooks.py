#!/usr/bin/env python3
"""WNBA source game logs, score reconciliation, no guessed joins; quarantine conflicting rows."""
import collections,csv,datetime,hashlib,io,json,pathlib,re,urllib.request,urllib.error
OUT=pathlib.Path("wnba-early-gamebooks")
BASE="https://github.com/sportsdataverse/sportsdataverse-data/releases/download/wnba_stats_player_game_logs/"
NOTICE="SportsDataverse / wehoop WNBA Stats data, CC BY 4.0, upstream WNBA Stats. https://github.com/sportsdataverse/wehoop-wnba-stats-data"
METRICS="min fgm fga fg3m fg3a ftm fta oreb dreb reb ast stl blk tov pf pts plus_minus".split()
def num(v):
    if v is None or v.strip().lower() in ("","na","null","nan"):return None
    x=float(v)
    if not x.is_integer():raise ValueError(("noninteger",v))
    return int(x)
def idstr(v):
    n=num(v)
    return str(n) if n is not None and n>0 else None
def put(p,obj):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(obj,ensure_ascii=False,separators=(",",":"))+"\n")
def acquire(first_year,last_year,out,strict_early=False,allow_missing=False):
    coverage=[];sources=[];playerids=set();games_seen=set();missing=[]
    for y in range(first_year,last_year+1):
        url=BASE+f"player_game_logs_{y}.csv"
        try:
            with urllib.request.urlopen(url,timeout=90) as f:raw=f.read(20_000_001)
        except urllib.error.HTTPError as exc:
            if not allow_missing or exc.code!=404:raise
            missing.append({"year":y,"url":url,"reason":"source_not_found"})
            print("WNBA_SOURCE_MISSING",y,flush=True)
            continue
        assert len(raw)<=20_000_000
        reader=csv.DictReader(io.StringIO(raw.decode("utf-8-sig")))
        assert set(METRICS+["player_id","team_id","game_id","game_date","season","season_type","matchup","wl","player_name"])<=set(reader.fieldnames),reader.fieldnames
        source={"url":url,"sha256":hashlib.sha256(raw).hexdigest(),"columns":reader.fieldnames};sources.append(source)
        games={};counts=collections.Counter();duplicates=set()
        for line,r in enumerate(reader,2):
            assert None not in r and num(r["season"])==y
            gid=r["game_id"];assert re.fullmatch(r"10\d{8}",gid),gid
            tid=idstr(r["team_id"]);pid=idstr(r["player_id"]);assert tid
            phase={"regular-season":"REG","playoffs":"POST"}.get(r["season_type"])
            if not phase:counts["otherPhaseRows"]+=1;continue
            d=r["game_date"]; key=(gid,tid,pid)
            game=games.setdefault(gid,{"sourceGameId":gid,"year":y,"phase":phase,"dateSource":d,"teams":{},"players":[],"issues":[]})
            if game["phase"]!=phase or game["dateSource"]!=d or key in duplicates:
                kind="scope_conflict" if game["phase"]!=phase or game["dateSource"]!=d else "duplicate_source_grain"
                game["issues"].append({"kind":kind,"sourceLine":line,"playerId":pid,"teamId":tid,"phase":phase,"dateSource":d})
                game.setdefault("quarantinedRows",[]).append({"sourceLine":line,"raw":r})
                counts["quarantinedRows"]+=1
                continue
            duplicates.add(key)
            stats={k:num(r[k]) for k in METRICS}
            row={"teamId":tid,"stats":stats,"sourceLine":line,"raw":r}
            if pid:
                playerids.add(pid);counts["playerRows"]+=1
                game["players"].append({**row,"playerId":pid,"name":r["player_name"]})
            else:
                counts["teamRows"]+=1
                assert tid not in game["teams"]
                game["teams"][tid]={**row,"name":r.get("team_name"),"matchup":r["matchup"],"result":r["wl"]}
            for k,a,b in (("reb","oreb","dreb"),):
                if all(stats[x] is not None for x in (k,a,b)) and stats[k]!=stats[a]+stats[b]:
                    game["issues"].append({"kind":"rebound_conflict","sourceLine":line,"playerId":pid,"teamId":tid})
            if all(stats[k] is not None for k in ("pts","fgm","fg3m","ftm")) and stats["pts"]!=2*stats["fgm"]+stats["fg3m"]+stats["ftm"]:
                game["issues"].append({"kind":"scoring_identity_conflict","sourceLine":line,"playerId":pid,"teamId":tid})
        for gid,g in sorted(games.items()):
            assert gid not in games_seen;games_seen.add(gid)
            if len(g["teams"])!=2:g["issues"].append({"kind":"team_rows_incomplete"})
            if any(p["teamId"] not in g["teams"] for p in g["players"]):g["issues"].append({"kind":"player_team_unlinked"})
            for tid,t in g["teams"].items():
                values=[p["stats"]["pts"] for p in g["players"] if p["teamId"]==tid]
                if not values or any(v is None for v in values) or t["stats"]["pts"] is None:
                    g["issues"].append({"kind":"points_scope_incomplete","teamId":tid})
                elif sum(values)!=t["stats"]["pts"]:
                    g["issues"].append({"kind":"player_team_points_conflict","teamId":tid,"sum":sum(values),"teamPoints":t["stats"]["pts"]})
            counts["games"]+=1
            counts["gamesWithPlayerRows"]+=bool(g["players"])
            counts["gamesWithTwoTeamRows"]+=len(g["teams"])==2
            counts["gamesWithoutDetectedConflicts"]+=not g["issues"]
            for issue in g["issues"]:counts[issue["kind"]]+=1
            g["officialPromotionAllowed"]=False
        put(out/"seasons"/f"{y}.json",{"year":y,"games":list(games.values()),"source":source,"attribution":NOTICE})
        coverage.append({"year":y,**counts})
        print("WNBA_EARLY",y,json.dumps(counts,sort_keys=True),flush=True)
    manifest={"schema":1,"coverage":coverage,"games":len(games_seen),"sourcePlayerIds":len(playerids),"sourceFiles":sources,"requestedYears":[first_year,last_year],"missingSourceYears":missing,"attribution":NOTICE,"license":"CC BY 4.0 producer dataset","newPublishedGameResults":0,"productionPromotionAllowed":False,"policy":"WNBA Stats IDs separate from ESPN IDs. Game logs may exclude DNPs or contain missing fields. Score reconciliation does not establish complete participation. Raw rows and detected conflicts retained. No automatic official record promotion."}
    if strict_early:assert manifest["games"]>500
    else:assert len(coverage)+len(missing)==last_year-first_year+1 and all(r["games"]>0 for r in coverage) and coverage
    put(out/"manifest.json",manifest)
    print("WNBA_EARLY_TOTAL",json.dumps({k:v for k,v in manifest.items() if k!="sourceFiles"},sort_keys=True),flush=True)
    return manifest
def main():
    acquire(1997,2001,OUT,strict_early=True)
    # Separate supplementary archive; never overwrite or join ESPN rows.
    acquire(2002,2008,OUT/"supplemental-2002-2008")
    acquire(2009,2026,OUT/"supplemental-2009-2026",allow_missing=True)
if __name__=="__main__":main()
