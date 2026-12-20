#!/usr/bin/env python3
"""Request three precisely identified historical games from the public NBA Stats endpoint.
Network or validation failures remain explicit; no access restriction bypass or guessed values."""
import collections,hashlib,json,pathlib,urllib.parse,urllib.request,urllib.error,time
ROOT=pathlib.Path("historical-data/nba-gamebook")
OUT=pathlib.Path("nba-gap-recovery")
TARGETS={1989:"28800195",1993:"29200702",1995:"29400387"}
REFERENCES={"28800195":"https://www.basketball-reference.com/boxscores/198812060MIL.html","29200702":"https://www.nba.com/game/0029200702/box-score","29400387":"https://www.nba.com/game/0029400387/box-score"}
FIELDS={"pts":"PTS","ast":"AST","reb":"REB","oreb":"OREB","dreb":"DREB","stl":"STL","blk":"BLK","tov":"TO","pf":"PF","fgm":"FGM","fga":"FGA","fg3m":"FG3M","fg3a":"FG3A","ftm":"FTM","fta":"FTA"}
def read(p):return json.loads(p.read_text())
def put(p,d):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(d,ensure_ascii=False,separators=(",",":"))+"\n")
def integer(v):
    if v is None or v=="":return None
    n=float(v)
    if not n.is_integer():raise ValueError(("noninteger",v))
    return int(n)
def rows(data,name):
    tables=data["resultSets"]
    table=next(t for t in tables if t["name"]==name)
    return [dict(zip(table["headers"],row)) for row in table["rowSet"]]
def main():
    names=read(ROOT/"players-index.json");reports=[]
    for year,gid in TARGETS.items():
        season=[g for p in sorted((ROOT/"seasons"/str(year)).glob("[0-9][0-9].json")) for g in read(p)["games"]]
        target=[g for g in season if g["game"][0]==gid];assert len(target)==1 and not target[0]["players"]
        game=target[0]["game"];_,date,phase,h,a,hs,away=game
        url="https://stats.nba.com/stats/boxscoretraditionalv2?"+urllib.parse.urlencode({"GameID":gid.zfill(10),"StartPeriod":0,"EndPeriod":0,"StartRange":0,"EndRange":0,"RangeType":0})
        report={"year":year,"game":game,"request":url,"reference":REFERENCES[gid],"productionPromotionAllowed":False,"status":"source_unavailable","players":[]}
        try:
            req=urllib.request.Request(url,headers={"User-Agent":"MCSB historical statistics research","Accept":"application/json"})
            with urllib.request.urlopen(req,timeout=25) as resp:raw=resp.read(2_000_001)
            assert len(raw)<2_000_001
            report["sha256"]=hashlib.sha256(raw).hexdigest()
            data=json.loads(raw);put(OUT/"legacy-raw"/(gid+".json"),data)
            players=[];issues=[];seen=set()
            roster=collections.defaultdict(set)
            for g in season:
                for p in g["players"]:roster[p[1]].add(p[0])
            for row in rows(data,"PlayerStats"):
                if row.get("COMMENT") and row.get("MIN") in (None,"","0:00"):continue
                pid=str(row["PLAYER_ID"]);tid=str(row["TEAM_ID"])
                if str(row["GAME_ID"]).lstrip("0")!=gid or tid not in (h,a) or pid in seen:issues.append("identity_or_scope_conflict");continue
                seen.add(pid)
                if pid not in roster[tid] or pid not in names:issues.append("unmatched_team_season_player:"+pid)
                stats={k:integer(row.get(v)) for k,v in FIELDS.items()}
                # Plus/minus was not routinely recorded in these seasons.
                stats["plus_minus"]=None
                minute=row.get("MIN")
                if isinstance(minute,str) and ":" in minute:
                    mm,ss=minute.split(":",1);stats["secondsPlayed"]=int(mm)*60+int(ss)
                else:stats["secondsPlayed"]=None
                if any(stats[k] is None for k in ("pts","fgm","fga","fg3m","fg3a","ftm","fta")):issues.append("missing_scoring:"+pid)
                elif stats["pts"]!=2*stats["fgm"]+stats["fg3m"]+stats["ftm"] or not (0<=stats["fg3m"]<=stats["fgm"]<=stats["fga"] and stats["fg3m"]<=stats["fg3a"]<=stats["fga"] and 0<=stats["ftm"]<=stats["fta"]):issues.append("scoring_arithmetic:"+pid)
                if all(stats[k] is not None for k in ("reb","oreb","dreb")) and stats["reb"]!=stats["oreb"]+stats["dreb"]:issues.append("rebound_arithmetic:"+pid)
                players.append({"playerId":pid,"teamId":tid,"name":row["PLAYER_NAME"],"stats":stats})
            for tid,score in ((h,hs),(a,away)):
                side=[p["stats"]["pts"] for p in players if p["teamId"]==tid]
                if not side or any(x is None for x in side) or sum(side)!=score:issues.append("team_score_conflict:"+tid)
            teamrows=rows(data,"TeamStats")
            if {str(t["TEAM_ID"]):integer(t["PTS"]) for t in teamrows}!={h:hs,a:away}:issues.append("source_team_score_conflict")
            report.update(status="recovered_candidate" if not issues else "validation_review",players=players,issues=issues,sourceTeamRows=teamrows)
        except (urllib.error.URLError,TimeoutError,OSError,ValueError,KeyError,StopIteration,AssertionError) as exc:
            report.update(status="source_or_schema_unavailable",error=str(exc)[:300])
        put(OUT/"legacy-official"/(gid+".json"),report)
        reports.append({k:v for k,v in report.items() if k not in ("players","sourceTeamRows")}|{"playerRows":len(report["players"])})
        print("NBA_LEGACY_OFFICIAL",json.dumps(reports[-1],sort_keys=True),flush=True)
        time.sleep(2)
    put(OUT/"legacy-official/manifest.json",{"games":reports,"productionPromotionAllowed":False,"policy":"Targeted public NBA Stats request; no retries on access denial, no inference of absent historical metrics, no unverified candidate promotion."})
if __name__=="__main__":main()
