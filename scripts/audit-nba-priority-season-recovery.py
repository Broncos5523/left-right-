#!/usr/bin/env python3
"""Audit priority NBA seasons using the pinned newer source downloads and score reconciliation."""
import collections,csv,gzip,hashlib,io,json,pathlib,re,zipfile
CROSS=pathlib.Path("nba-game-crosswalk-staging")
PLAYER=pathlib.Path("nba-missing-player-games-staging")
OUT=pathlib.Path("nba-priority-season-audit")
PRIORITY={2001,2022}
FIELDS={"points":"points","assists":"assists","rebounds":"reboundsTotal","offRebounds":"reboundsOffensive","defRebounds":"reboundsDefensive","steals":"steals","blocks":"blocks","turnovers":"turnovers","fouls":"foulsPersonal","fgMade":"fieldGoalsMade","fgAttempts":"fieldGoalsAttempted","threeMade":"threePointersMade","threeAttempts":"threePointersAttempted","ftMade":"freeThrowsMade","ftAttempts":"freeThrowsAttempted"}
def sha(p):
    h=hashlib.sha256()
    with p.open("rb") as f:
        while b:=f.read(1024*1024):h.update(b)
    return h.hexdigest()
def integer(v):
    s=str(v if v is not None else "").strip()
    return int(s.split(".")[0]) if re.fullmatch(r"\d+(?:\.0+)?",s) else None
def ident(v):
    x=integer(v);return str(x) if x else ""
def records(p,name):
    if zipfile.is_zipfile(p):
        with zipfile.ZipFile(p) as z:
            ns=[n for n in z.namelist() if pathlib.PurePosixPath(n).name==name];assert len(ns)==1
            assert z.getinfo(ns[0]).file_size<=2_500_000_000
            with z.open(ns[0]) as f:yield from csv.DictReader(io.TextIOWrapper(f,encoding="utf-8-sig",newline=""))
    else:
        with p.open(encoding="utf-8-sig",newline="") as f:yield from csv.DictReader(f)
def write(name,header,rows):
    with gzip.open(OUT/name,"wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(header);w.writerows(rows)
def main():
    OUT.mkdir(exist_ok=True)
    c=json.loads((CROSS/"manifest.json").read_text());p=json.loads((PLAYER/"manifest.json").read_text())
    assert p["sourceVersion"]==c["sourceVersion"]==573 and p["crosswalkRun"]==48928392920
    gfile=CROSS/"source-games-download";pfile=PLAYER/"source-player-download"
    assert sha(gfile)==c["gamesDownloadSHA256"] and sha(pfile)==p["sourcePlayerDownloadSHA256"]
    games={};issues=collections.Counter()
    for r in records(gfile,"Games.csv"):
        g=ident(r["gameId"]);dt=r["gameDate"];kind=r["gameType"].strip().lower()
        if not g or not re.match(r"\d{4}-\d{2}-\d{2}",dt) or kind not in ("regular season","playoffs"):continue
        code=g.zfill(10);year=int(dt[:4]);ys=[y+1 for y in (year-1,year) if y%100==int(code[3:5])]
        if len(ys)!=1 or not code.startswith(("002","004")):continue
        y=ys[0];h,a=ident(r["hometeamId"]),ident(r["awayteamId"]);hs,avs=integer(r["homeScore"]),integer(r["awayScore"])
        if not h or not a or h==a or hs is None or avs is None or hs==avs:continue
        if (kind=="regular season")!=code.startswith("002"):continue
        entry=(y,"REG" if kind=="regular season" else "POST",h,a,hs,avs)
        if g in games:assert games[g]==entry
        games[g]=entry
    assert len(games)==c["olderScheduleGames"],(len(games),c["olderScheduleGames"])
    present=collections.Counter();playing=collections.Counter();points=collections.Counter();pointplayers=collections.Counter();seen=set();bad=set();data={};rows=0;byyear=collections.Counter()
    for r in records(pfile,"PlayerStatistics.csv"):
        rows+=1;g=ident(r.get("gameId"))
        if g not in games:continue
        y,st,h,a,hs,avs=games[g];present[g]+=1
        pid,t=ident(r.get("personId")),ident(r.get("playerteamId"));comment=str(r.get("comment") or "").lower()
        if not pid or t not in (h,a):issues["invalid_identity"]+=1;continue
        if any(x in comment for x in ("dnp","did not play","did not dress","inactive","not with team","suspended")):continue
        pts=integer(r.get("points"))
        if pts is None:continue
        # Source presence with numeric points is observed participation, not proof of actual playing time.
        k=(g,pid)
        if k in seen:
            bad.add(k);issues["duplicate_participation_key"]+=1;continue
        seen.add(k);playing[g]+=1;points[(g,t)]+=pts;pointplayers[(g,t)]+=1
        if y in PRIORITY:
            stats={m:integer(r.get(col)) for m,col in FIELDS.items()}
            data[k]=(t,stats)
    assert rows==p["sourcePlayerRows"]
    badgames={g for g,pid in bad}
    counts=collections.Counter();metriccounts=collections.Counter();eligible=set()
    def audit():
        for g,(y,st,h,a,hs,avs) in sorted(games.items()):
            status="no_source_rows" if not present[g] else "no_numeric_participation" if not playing[g] else "duplicate_player_key" if g in badgames else "missing_team_player_rows" if not pointplayers[(g,h)] or not pointplayers[(g,a)] else "player_points_match_team_scores" if points[(g,h)]==hs and points[(g,a)]==avs else "player_points_score_discrepancy"
            byyear[(y,status)]+=1
            if y in PRIORITY and status=="player_points_match_team_scores":eligible.add(g)
            yield (y,st,g,h,a,hs,avs,present[g],playing[g],pointplayers[(g,h)],pointplayers[(g,a)],points[(g,h)],points[(g,a)],status)
    write("game-coverage.csv.gz",["season","seasonType","nbaGameId","homeTeam","awayTeam","homeScore","awayScore","rawPlayerRows","numericParticipationRows","homePlayerRows","awayPlayerRows","homePlayerPoints","awayPlayerPoints","status"],audit())
    def facts():
        for (g,pid),(t,s) in sorted(data.items()):
            if g not in eligible:continue
            y,st,*_=games[g];counts["priorityPlayerRows"]+=1;metriccounts.update(k for k,v in s.items() if v is not None)
            yield (y,st,g,t,pid,*[s[k] if s[k] is not None else "" for k in FIELDS])
    write("priority-score-reconciled-facts.csv.gz",["season","seasonType","nbaGameId","nbaTeamId","nbaPersonId",*FIELDS],facts())
    report={"sourceVersion":573,"sourceGameCrosswalkRun":48928392920,"sourcePlayerRun":48928732210,"scheduleGames":len(games),"rawPlayerRows":rows,"prioritySeasons":sorted(PRIORITY),"priorityScoreReconciledGames":len(eligible),"priorityMetricFacts":sum(metriccounts.values()),"counts":dict(counts),"issues":dict(issues),"yearCounts":{str(y):{s:n for (yy,s),n in byyear.items() if yy==y} for y in sorted({y for y,s in byyear})},"productionPromotionAllowed":False,"policy":"Pinned source version 573, using existing artifact bytes only. Numeric points and no explicit nonplaying comment define observed player participation; duplicate player/game keys invalidate score reconciliation for the whole game. Both teams must have observed player rows summing to source team scores. Score agreement does not certify all other statistics or full league coverage. Priority facts staged separately; no duplicate addition to global counts or production career replacement."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NBA_PRIORITY_SEASON_AUDIT",json.dumps({k:v for k,v in report.items() if k!="yearCounts"}),flush=True)
    print("NBA_PRIORITY_YEAR_COUNTS",json.dumps({str(y):report["yearCounts"].get(str(y)) for y in sorted(PRIORITY)}),flush=True)
    assert eligible and counts["priorityPlayerRows"]>0
if __name__=="__main__":main()
