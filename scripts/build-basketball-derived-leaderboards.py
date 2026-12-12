#!/usr/bin/env python3
"""Derive WNBA and men's college basketball counting rankings from reconciled box scores."""
import collections,json,pathlib,math,sys
METRICS="pts reb oreb dreb ast stl blk tov pf fgm fga fg3m fg3a ftm fta".split()
def load(p):return json.loads(p.read_text(encoding="utf-8"))
def put(p,obj):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(obj,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n",encoding="utf-8")
class Book:
    def __init__(self):
        self.totals=collections.defaultdict(lambda:collections.defaultdict(lambda:[0,0]))
        self.games=collections.Counter();self.years=collections.defaultdict(set)
    def add(self,pid,y,stats):
        self.games[pid]+=1;self.years[pid].add(y)
        for k in METRICS:
            v=stats.get(k)
            if v is None:continue
            if not isinstance(v,(int,float)) or isinstance(v,bool) or not math.isfinite(v) or v<0:raise ValueError((k,v))
            a=self.totals[k][pid];a[0]+=v;a[1]+=1
    def write(self,base,names,meta):
        for metric,entries in self.totals.items():
            rows=[];prev=None;place=0
            for i,(pid,(value,n)) in enumerate(sorted(entries.items(),key=lambda r:(-r[1][0],r[0])),1):
                if value!=prev:place=i
                prev=value
                rows.append([place,pid,names.get(pid,pid),value,n,self.games[pid],min(self.years[pid]),max(self.years[pid])])
            put(base/(metric+".json"),{**meta,"metric":metric,"columns":["rank","playerId","name","recordedTotal","observedGames","sourceParticipantGames","firstSeason","lastSeason"],"rows":rows})
def eligible(g):
    players=g["players"];sums=collections.Counter();seen=set()
    if not players:return False
    for p in players:
        pid,tid,pts=p["id"],p["teamId"],p["stats"]["pts"]
        if tid not in (g["homeId"],g["awayId"]) or pts is None:raise ValueError((g["id"],pid,tid,pts))
        if pid in seen:raise ValueError(("duplicate player",g["id"],pid))
        seen.add(pid);sums[tid]+=pts
    return sums[g["homeId"]]==g["homeScore"] and sums[g["awayId"]]==g["awayScore"]
def main(league):
    assert league in ("wnba","ncaab")
    root=pathlib.Path("historical-data")/(league+"-gamebook")
    out=pathlib.Path(league+"-derived-leaderboards")
    m=load(root/"manifest.json");names={};career=collections.defaultdict(Book);teams=collections.defaultdict(Book);coverage=[];ids=set();checks={}
    for expected in m["coverage"]:
        y=expected["year"];seasons=collections.defaultdict(Book);c=collections.Counter();phase_games=collections.Counter()
        for p in sorted((root/"seasons"/str(y)).glob("????-??.json")):
            for g in load(p)["games"]:
                gid=g["id"];phase=g["phase"];assert gid not in ids and phase in ("REG","POST"),gid;ids.add(gid)
                c["games"]+=1;c["rawRows"]+=len(g["players"]);c["gamesWithPlayerRows"]+=bool(g["players"])
                if not eligible(g):c["excludedGames"]+=1;continue
                c["scoreReconciled"]+=1;phase_games[phase]+=1;c["includedRows"]+=len(g["players"])
                for row in g["players"]:
                    pid=row["id"];tid=row["teamId"];stats=row["stats"];names[pid]=row["name"]
                    career[phase].add(pid,y,stats);seasons[phase].add(pid,y,stats);teams[(phase,tid)].add(pid,y,stats)
                    if league=="wnba" and pid=="1017" and g["date"] in ("2018-07-17","2018-07-18") and stats["pts"]==53:checks["Cambage_53"]=53
                    if league=="ncaab" and g["date"] in ("2009-03-12","2009-03-13") and {g["homeId"],g["awayId"]}=={"41","183"} and sorted([g["homeScore"],g["awayScore"]])==[117,127]:checks["Syracuse_UConn_6OT_score"]=[127,117]
        assert c["games"]==expected["games"] and c["rawRows"]==expected["playerRows"],(y,dict(c),expected)
        assert c["scoreReconciled"]==expected["bothTeamPointsReconciled"],(y,dict(c),expected)
        # For each phase the aggregate player points must exactly match the
        # sum of included scoring observations; no missing fields coerced to zero.
        for phase,b in seasons.items():
            assert sum(v[1] for v in b.totals["pts"].values())==sum(b.games.values())
            b.write(out/"season"/phase/str(y),names,{"phase":phase,"season":y})
        coverage.append({"year":y,**dict(c),"phaseGames":dict(phase_games)})
        print(league,y,dict(c),flush=True)
    assert len(ids)==m["games"] and sum(c["rawRows"] for c in coverage)==m["playerRows"]
    if league=="wnba":assert checks.get("Cambage_53")==53,checks
    # NCAA historical benchmark is diagnostic; this source may not contain
    # the game or use the expected identifiers. Do not assert completeness.
    for phase,b in career.items():b.write(out/"career"/phase,names,{"phase":phase})
    for (phase,tid),b in teams.items():b.write(out/"source-team"/phase/tid,names,{"phase":phase,"sourceTeamId":tid})
    put(out/"manifest.json",{"league":league.upper(),"source":m["source"],"sourceUrl":m["sourceUrl"],"license":m["license"],"coverage":coverage,"missing":m["missing"],"checks":checks,"metrics":METRICS,"games":len(ids),"includedGames":sum(c.get("scoreReconciled",0) for c in coverage),"includedRows":sum(c.get("includedRows",0) for c in coverage),"policy":"Observed source games only, both teams' player points must match score. Source phase preserved, not independent conference/NCAA tournament eligibility verification. College games may include non-Division-I opponents; no official Division I all-time claim. Null excluded, zero retained, rates not computed."})
    print(league,"derived rankings",len(ids),"games",len(names),"players",checks,flush=True)
if __name__=="__main__":
    b=Book();b.add("p",2020,{"pts":0,"ast":None});assert b.totals["pts"]["p"]==[0,1] and "ast" not in b.totals
    main(sys.argv[1])
