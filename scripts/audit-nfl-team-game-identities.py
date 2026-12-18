#!/usr/bin/env python3
"""Audit rejected NFL game keys against the source's explicit schedule IDs."""
import collections,csv,hashlib,json,pathlib,urllib.request,urllib.robotparser,urllib.error
import pyarrow.parquet as pq
SRC=pathlib.Path("nfl-team-game-staging")
OUT=pathlib.Path("nfl-team-identity-audit")
URL="https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv"
UA="ManCaveSportsBookHistoryAudit/1.0"
def main():
    OUT.mkdir(exist_ok=True)
    m=json.loads((SRC/"manifest.json").read_text());assert not m["gaps"]
    robot=urllib.robotparser.RobotFileParser()
    try:
        with urllib.request.urlopen(urllib.request.Request("https://raw.githubusercontent.com/robots.txt",headers={"User-Agent":UA}),timeout=30) as r:robot.parse(r.read().decode().splitlines())
    except urllib.error.HTTPError as e:
        if e.code!=404:raise
        # No robots file published (404); ordinary public file retrieval only.
        robot.parse([])
    assert robot.can_fetch(UA,URL)
    with urllib.request.urlopen(urllib.request.Request(URL,headers={"User-Agent":UA}),timeout=90) as r:b=r.read(30_000_001)
    assert len(b)<=30_000_000
    (OUT/"schedule.csv").write_bytes(b)
    schedule=collections.defaultdict(list)
    for r in csv.DictReader(b.decode("utf-8-sig").splitlines()):
        if not r.get("game_id") or not r.get("home_team") or not r.get("away_team"):continue
        if not r.get("home_score") or not r.get("away_score"):continue
        schedule[r["game_id"]].append(r)
    # Only documented historical source abbreviations, applied within explicit relocation windows.
    def canonical(t,y):
        if t=="OAK" and 1995<=y<=2019:return "LV"
        if t=="SD" and 1961<=y<=2016:return "LAC"
        if t=="STL" and 1995<=y<=2015:return "LA"
        if t=="LAR" and y>=2016:return "LA"
        if t=="WSH":return "WAS"
        if t=="JAC":return "JAX"
        return t
    counts=collections.Counter();examples=collections.defaultdict(list);aliases=collections.Counter();matched=[]
    for a in m["assets"]:
        y=a["season"];p=SRC/f"stats_team_week_{y}.parquet"
        assert hashlib.sha256(p.read_bytes()).hexdigest()==a["sha256"]
        for batch in pq.ParquetFile(p).iter_batches(columns=["game_id","season","week","season_type","team","opponent_team"]):
            for r in batch.to_pylist():
                g=str(r["game_id"] or "");t=str(r["team"] or "");o=str(r["opponent_team"] or "");st=str(r["season_type"] or "")
                reason="";q=schedule.get(g,[])
                if len(q)!=1:reason="missing_or_ambiguous_schedule_id"
                else:
                    q=q[0];h=q["home_team"];aw=q["away_team"]
                    if int(q["season"])!=y or int(q["week"])!=int(r["week"]):reason="season_or_week_conflict"
                    elif st not in ("REG","POST") or ("REG" if q["game_type"]=="REG" else "POST" if q["game_type"] in ("WC","DIV","CON","SB") else "")!=st:reason="season_type_conflict"
                    elif t==o or not t or not o:reason="invalid_team_identity"
                    elif {t,o}=={h,aw}:reason="exact_schedule_match"
                    elif {canonical(t,y),canonical(o,y)}=={canonical(h,y),canonical(aw,y)} and canonical(t,y)!=canonical(o,y):reason="documented_alias_match"
                    else:reason="team_identity_conflict"
                    if reason in ("exact_schedule_match","documented_alias_match"):
                        side="home" if canonical(t,y)==canonical(h,y) else "away"
                        matched.append((y,st,g,t,o,side,h if side=="home" else aw,aw if side=="home" else h,reason))
                        if reason=="documented_alias_match":aliases[(t,h if side=="home" else aw)]+=1
                counts[reason]+=1
                if len(examples[reason])<8:examples[reason].append({**r,"scheduleHome":q.get("home_team") if isinstance(q,dict) else None,"scheduleAway":q.get("away_team") if isinstance(q,dict) else None})
    assert sum(counts.values())==m["rawRows"]
    with (OUT/"matched-identity-rows.csv").open("w",newline="") as f:
        w=csv.writer(f);w.writerow(["season","seasonType","gameId","sourceTeam","sourceOpponent","side","scheduleTeam","scheduleOpponent","matchMethod"]);w.writerows(matched)
    report={"sourceRun":48924072213,"scheduleSource":URL,"scheduleSHA256":hashlib.sha256(b).hexdigest(),"counts":dict(counts),"aliasMatches":[[a,b,n] for (a,b),n in sorted(aliases.items())],"examples":dict(examples),"productionPromotionAllowed":False,"policy":"Audit only. Explicit game ID, season, week and classification required; no fuzzy game match, no rewriting raw source identities. Alias candidates require schedule-side agreement and are not automatically promoted."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2,default=str)+"\n")
    print("NFL_TEAM_IDENTITY_AUDIT",json.dumps(report,default=str),flush=True)
if __name__=="__main__":main()
