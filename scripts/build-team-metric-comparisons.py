#!/usr/bin/env python3
"""Seven-league team counting-stat comparisons, using identical player metric registries.
Official team observations and player-derived sums are independent series.
No missing-to-zero imputation, no unverified franchise merges.
"""
import collections,json,pathlib,runpy,math,urllib.parse
ROOT=pathlib.Path("historical-data")
OUT=pathlib.Path("team-metric-comparisons")
LEAGUES=("NFL","NBA","MLB","NHL","WNBA","NCAAF","NCAAB")
def module(name):return runpy.run_path("scripts/"+name+".py")
NFL=module("build-nfl-derived-leaderboards")
NBA=module("build-nba-derived-leaderboards")
MLB=module("build-mlb-derived-leaderboards")
NHL=module("build-nhl-derived-leaderboards")
BB=module("build-basketball-derived-leaderboards")
def load(p):return json.loads(p.read_text(encoding="utf-8"))
def put(p,obj):
    p=OUT/p;p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(obj,ensure_ascii=False,allow_nan=False,separators=(",",":"))+"\n",encoding="utf-8")
def numeric(v):return isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v)
class Book:
    def __init__(self):self.records={}
    def add(self,team,metrics,rows):
        # Each call represents exactly one team-game in this observation family.
        r=self.records.setdefault(team,{"sourceTeamId":team,"teamGames":0,"metrics":{}})
        r["teamGames"]+=1
        for k in metrics:
            m=r["metrics"].setdefault(k,{"recordedTotal":None,"observedGames":0,"gamesWithAllSubmittedRowsObserved":0,"observedRows":0,"submittedRows":0})
            vals=[v.get(k) for v in rows];known=[v for v in vals if numeric(v)]
            m["submittedRows"]+=len(vals);m["observedRows"]+=len(known)
            if known:
                m["recordedTotal"]=(m["recordedTotal"] or 0)+sum(known)
                m["observedGames"]+=1
                m["gamesWithAllSubmittedRowsObserved"]+=int(len(known)==len(vals))
    def finish(self):
        for r in self.records.values():
            for m in r["metrics"].values():
                assert 0<=m["gamesWithAllSubmittedRowsObserved"]<=m["observedGames"]<=r["teamGames"]
                assert (m["recordedTotal"] is None)==(m["observedGames"]==0)
                m["perObservedGame"]=m["recordedTotal"]/m["observedGames"] if m["observedGames"] else None
        return self.records
def unambiguous(rows):
    counts=collections.Counter(p["id"] for p in rows)
    return [p for p in rows if counts[p["id"]]==1]
def metrics_by_league(league,m):
    if league=="NFL":return {"player-sum":NFL["METRICS"]}
    if league=="NBA":return {"player-sum":NBA["METRICS"]}
    if league=="MLB":return {"official-team":list(MLB["METRICS"]),"player-sum":list(MLB["METRICS"])}
    if league=="NHL":
        return {"skater-sum":NHL["FIELDS"]["skaters"]+["toi_seconds"],"goalie-sum":NHL["FIELDS"]["goalies"]+["toi_seconds","wins"],"official-team":["goals","shots_on_goal","pim","hits","blocked_shots","giveaways","takeaways","power_play_goals","saves","goals_against"]}
    if league in ("WNBA","NCAAB"):return {"player-sum":BB["METRICS"],"official-team":BB["METRICS"]}
    assert m.get("sourceFieldMappingVersion")==2,"Corrected CFB archive required"
    return {"player-sum":m["metrics"]}
def game_iter(league,root,y):
    if league=="NFL":
        for g in load(root/"seasons"/(str(y)+".json"))["games"]:
            p=root/"boxscores"/str(y)/(g["id"]+".json")
            rows=load(p)["players"] if p.exists() else []
            yield g,{"player-sum":[{"id":r["id"],"team":r["team"],"stats":r["stats"]} for r in unambiguous(rows)]},g["phase"],[g["team1"],g["team2"]]
        return
    if league=="MLB":
        spine={}
        for p in (ROOT/"mlb-gamebook/seasons"/str(y)).glob("[0-9][0-9].json"):
            for g in load(p)["games"]:spine[g["id"]]=g
        for p in sorted((root/"seasons"/str(y)).glob("??????.json")):
            o=load(p)
            for g in o["games"]:
                b=g["game"];gid=b["gid"]
                if b["gametype"]!="regular" or gid not in spine or not MLB["match"](spine[gid],b) or b.get("box")!="y":continue
                teams=[b.get("hometeam",b.get("hteam")),b.get("visteam",b.get("vteam"))]
                batting=[dict(zip(o["columns"]["batting"],r)) for r in g["batting"]]
                batting=[r for r in batting if r["statType"]=="value"]
                batting=unambiguous([{"id":r["playerId"],"team":r["teamId"],"stats":{k:r.get(v) if numeric(r.get(v)) and r[v]>=0 else None for k,v in MLB["METRICS"].items()}} for r in batting])
                official=[dict(zip(o["columns"]["teamstats"],r)) for r in g["teamstats"]]
                official=[r for r in official if r["statType"]=="value"]
                official=unambiguous([{"id":r["teamId"],"team":r["teamId"],"stats":{k:r.get(v) if numeric(r.get(v)) and r[v]>=0 else None for k,v in MLB["METRICS"].items()}} for r in official])
                yield {"id":gid},{"player-sum":batting,"official-team":official},"REG",teams
        return
    for p in sorted((root/"seasons"/str(y)).glob("*.json")):
        if p.name=="index.json":continue
        o=load(p)
        for g in o["games"]:
            if league=="NBA":
                a=g["game"];teams=a[3:5];phase=a[2]
                rows=[dict(zip(o["playerColumns"],r)) for r in g["players"]]
                rows=[{"id":r["playerId"],"team":r["teamId"],"stats":r} for r in rows] if NBA["eligible"](a,g["players"]) else []
                yield {"id":a[0]},{"player-sum":rows},phase,teams;continue
            teams=[g["homeId"],g["awayId"]];phase=g["phase"]
            if league=="NHL":
                series={}
                for family,key in (("skaters","skater-sum"),("goalies","goalie-sum")):
                    series[key]=[{"id":r["id"],"team":r["teamId"],"stats":NHL["values"](family,r["sourceStats"])} for r in unambiguous(g[family]) if family!="goalies" or NHL["goalie_played"](r["sourceStats"])]
                series["official-team"]=[{"id":r["teamId"],"team":r["teamId"],"stats":{k:NHL["num"](v) for k,v in r["sourceStats"].items()}} for r in unambiguous(g["teams"])]
            else:
                players=g["players"]
                if league in ("WNBA","NCAAB") and not BB["eligible"](g):players=[]
                series={"player-sum":[{"id":r["id"],"team":r["teamId"],"stats":r["stats"]} for r in unambiguous(players)]}
                if league in ("WNBA","NCAAB"):series["official-team"]=[{"id":t,"team":t,"stats":v} for t,v in g["teamStats"].items()]
            yield g,series,phase,teams
def main():
    summaries={}
    for league in LEAGUES:
        root=ROOT/("mlb-player-gamebook" if league=="MLB" else league.lower()+"-gamebook")
        m=load(root/"manifest.json");raw=m["coverage"];years=sorted(int(x["year"]) for x in raw) if isinstance(raw,list) else sorted(map(int,raw))
        registry=metrics_by_league(league,m);career=collections.defaultdict(Book);coverage=[];seen=set();checks={}
        for y in years:
            season=collections.defaultdict(Book);n=0
            for g,series,phase,teams in game_iter(league,root,y):
                gid=g["id"];assert gid not in seen,(league,y,gid);seen.add(gid);n+=1
                assert len(teams)==2 and teams[0]!=teams[1] and all(teams)
                for family,metrics in registry.items():
                    byteam=collections.defaultdict(list)
                    for r in series.get(family,[]):
                        assert r["team"] in teams,(league,gid,r["team"])
                        byteam[r["team"]].append(r["stats"])
                    for tid in teams:
                        for scope in ((phase,"ALL") if league in ("NCAAF","NCAAB") else (phase,)):
                            season[(scope,family)].add(tid,metrics,byteam[tid])
                            career[(scope,family)].add(tid,metrics,byteam[tid])
            for (phase,family),book in season.items():
                records=book.finish()
                put(pathlib.Path(league)/"season"/phase/family/(str(y)+".json"),{"league":league,"season":y,"phase":phase,"series":family,"metrics":registry[family],"teams":records})
                if league=="NBA" and y==2016 and phase=="REG" and family=="player-sum":
                    d=records["1610612744"]["metrics"]["pts"];assert d["recordedTotal"]==9421,d;checks["Warriors_2015_16_points"]=9421
            coverage.append({"year":y,"gamesEvaluated":n})
            print(league,y,n,flush=True)
        for (phase,family),book in career.items():
            for tid,record in book.finish().items():
                put(pathlib.Path(league)/"history"/phase/family/(urllib.parse.quote(tid,safe="")+".json"),{"league":league,"phase":phase,"series":family,**record})
        summaries[league]={"metrics":registry,"coverage":coverage,"gamesEvaluated":len(seen),"checks":checks,"source":m.get("source",m.get("sourceUrls")),"license":m.get("license"),"attribution":m.get("attribution"),"limitations":m.get("limitations",m.get("note"))}
    put(pathlib.Path("manifest.json"),{"schema":1,"leagues":summaries,"policy":"Team comparisons expose the same additive counting metrics as player engines. Player sums are observed values, not guaranteed official team totals. Official team observations are a separate series. A submitted-row coverage count is not evidence that all participants were recorded. No missing-to-zero conversion or averaging percentages. MLB reconciled regular-season source-box games only; no historical franchise merging. Compare matching metric, series, league and phase only."})
if __name__=="__main__":
    b=Book();b.add("a",["x","y"],[{"x":0},{"x":None}]);b.add("a",["x","y"],[]);v=b.finish()["a"]["metrics"]
    assert v["x"]["recordedTotal"]==0 and v["x"]["observedGames"]==1 and v["x"]["gamesWithAllSubmittedRowsObserved"]==0 and v["y"]["recordedTotal"] is None
    main()
