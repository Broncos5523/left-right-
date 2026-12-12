#!/usr/bin/env python3
"""Compare staged WNBA counts to published historical season totals and scheduled lengths."""
import collections,json,pathlib
ROOT=pathlib.Path("wnba-expanded-staging")
FR=pathlib.Path("wnba-franchise-staging")
OUT=pathlib.Path("wnba-independent-validation")
# Published Across the Timeline season counts, retrieved 2026-12-11; excludes special games and unplayed forfeit.
BENCH={1997:(112,3),1998:(150,8),1999:(192,11),2000:(256,16),2001:(256,18),2002:(256,17),2003:(238,19),2004:(221,19),2005:(221,17),2006:(238,19),2007:(221,21),2008:(238,21),2009:(221,21),2010:(204,16),2011:(204,19),2012:(204,19),2013:(204,17),2014:(204,18),2015:(204,21),2016:(204,16),2017:(204,15),2018:(203,17),2019:(204,16),2020:(132,15),2021:(192,17),2022:(216,23),2023:(240,20),2024:(240,22),2025:(286,24),2026:(330,23)}
SOURCES=["https://wnba.acrossthetimeline.com/league-facts/all/","https://www.wnba.com/news/2025-game-schedule","https://www.wnba.com/news/2026-schedule-release"]
def read(p):return json.loads(p.read_text())
def put(p,d):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(d,ensure_ascii=False,separators=(",",":"))+"\n")
def schedule_length(y):
    return 28 if y==1997 else 30 if y==1998 else 32 if y<=2002 else 34 if y<=2019 else 22 if y==2020 else 32 if y==2021 else 36 if y==2022 else 40 if y<=2024 else 44
def main():
    totals=collections.Counter();audit=[];team_audit=[];game_ids=set()
    stand=read(FR/"standings.json")
    eras=read(FR/"manifest.json")["eras"]
    teams_by_year=collections.defaultdict(set)
    for e in eras:
        for y in range(e["first"],e["last"]+1):teams_by_year[y].add(e["id"])
    for y,(reg,post) in sorted(BENCH.items()):
        d=read(ROOT/"seasons"/f"{y}.json");observed=collections.Counter()
        for row in d["games"]:
            gid=row["gameId"];assert gid not in game_ids;game_ids.add(gid)
            phase=row["game"]["phase"];observed[phase]+=1
        rec={"year":y,"expectedRegular":reg,"expectedPlayoffs":post,"observedRegular":observed["REG"],"observedPlayoffs":observed["POST"],"specialEvents":observed["SPECIAL"],"cupFinals":observed["CUP"],"regularDelta":observed["REG"]-reg,"playoffDelta":observed["POST"]-post,"deferredCandidates":len(d["deferredCandidates"])}
        audit.append(rec)
        for phase,exp in (("REG",reg),("POST",post)):
            delta=observed[phase]-exp
            totals["expectedLeagueGames"]+=exp;totals["observedLeagueGames"]+=observed[phase]
            totals["phaseCountShortfall"]+=max(0,-delta);totals["phaseCountExcess"]+=max(0,delta)
        totals["seasonsMatchingBothCounts"]+=rec["regularDelta"]==rec["playoffDelta"]==0
        totals["specialEvents"]+=observed["SPECIAL"]
        totals["cupFinals"]+=observed["CUP"]
        expected=schedule_length(y)
        actual={r["key"][0]:r for r in stand if r["key"][1:]==[str(y),"REG"]}
        for fid in sorted(teams_by_year[y]):
            r=actual.get(fid,{})
            played=r.get("playedGames",0);standings=r.get("standingsGames",0)
            if standings!=expected:
                team_audit.append({"year":y,"franchise":fid,"expectedStandingsGames":expected,"actualStandingsGames":standings,"playedGames":played,"delta":standings-expected})
        print("WNBA_SEASON_COUNT_AUDIT",json.dumps(rec,sort_keys=True),flush=True)
    totals["teamSeasonScheduleExceptions"]=len(team_audit)
    report={"schema":1,"sources":SOURCES,"benchmarkType":"External published game counts and scheduled lengths; no guarantee of independent underlying statistics.","totals":dict(totals),"productionPromotionAllowed":False,"policy":"Counts audit only; matching totals do not establish identity or player-stat correctness. Positive and negative deltas reported separately to avoid masking omissions with duplicates. Administrative forfeit only in regular-season standings. Cup finals counted separately from regular season and playoffs."}
    put(OUT/"manifest.json",report);put(OUT/"season-counts.json",audit);put(OUT/"team-schedule-exceptions.json",team_audit)
    print("WNBA_INDEPENDENT_COUNT_AUDIT",json.dumps(report,sort_keys=True),flush=True)
    print("WNBA_TEAM_SCHEDULE_EXCEPTIONS",json.dumps(team_audit,sort_keys=True),flush=True)
if __name__=="__main__":main()
