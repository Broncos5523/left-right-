#!/usr/bin/env python3
"""Derive NBA counting rankings from historical, score-reconciled player game rows."""
import collections,json,pathlib,math,importlib.util
_consistency_spec=importlib.util.spec_from_file_location("nba_historical_consistency",pathlib.Path(__file__).with_name("audit-historical-stat-consistency.py"))
_consistency=importlib.util.module_from_spec(_consistency_spec);_consistency_spec.loader.exec_module(_consistency)
ROOT=pathlib.Path("historical-data/nba-gamebook")
OUT=pathlib.Path("nba-derived-leaderboards")
METRICS="pts ast reb oreb dreb stl blk tov pf fgm fga fg3m fg3a ftm fta".split()
def load(p):return json.loads(p.read_text(encoding="utf-8"))
def put(p,obj):
    p=OUT/p;p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(obj,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n",encoding="utf-8")
class Book:
    def __init__(self):
        self.totals=collections.defaultdict(lambda:collections.defaultdict(lambda:[0,0]))
        self.games=collections.Counter();self.years=collections.defaultdict(set)
        self.quarantinedMetricSlots=collections.Counter()
    def add(self,pid,year,stats):
        self.games[pid]+=1;self.years[pid].add(year)
        disputed={metric for issue in _consistency.basketball_rebound_conflicts(stats) for metric in issue["metrics"]}
        for metric in METRICS:
            if metric in disputed:
                self.quarantinedMetricSlots[metric]+=1
                continue
            v=stats.get(metric)
            if v is None:continue
            assert isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v) and v>=0,(metric,v)
            t=self.totals[metric][pid];t[0]+=v;t[1]+=1
    def write(self,base,names,meta):
        for metric,entries in self.totals.items():
            rows=[];prev=None;rank=0
            for i,(pid,(value,n)) in enumerate(sorted(entries.items(),key=lambda r:(-r[1][0],r[0])),1):
                if value!=prev:rank=i
                prev=value
                rows.append([rank,pid,names.get(pid,pid),value,n,self.games[pid],min(self.years[pid]),max(self.years[pid])])
            put(base/(metric+".json"),{**meta,"metric":metric,"quarantinedMetricSlots":self.quarantinedMetricSlots[metric],"columns":["rank","playerId","name","recordedTotal","observedGames","sourceParticipantGames","firstEndingYear","lastEndingYear"],"rows":rows})
def eligible(game,players):
    if len(game)!=7 or game[2] not in ("REG","POST") or game[3]==game[4]:raise ValueError(game)
    if not players:return False
    seen=set();points=collections.Counter()
    for row in players:
        pid,team,pts=row[:3]
        assert pid not in seen and team in game[3:5] and isinstance(pts,(int,float)),(game[0],row[:3])
        seen.add(pid);points[team]+=pts
    return points[game[3]]==game[5] and points[game[4]]==game[6]
def lookup(book,metric,name,names):
    ids=[p for p in book.totals[metric] if names.get(p)==name]
    assert len(ids)==1,(name,ids)
    return book.totals[metric][ids[0]][0]
def main():
    m=load(ROOT/"manifest.json");names=load(ROOT/"players-index.json")
    career=collections.defaultdict(Book);teams=collections.defaultdict(Book);coverage=[];checks={};ids=set();raw_rows=0
    for ystr,expected in sorted(m["coverage"].items(),key=lambda r:int(r[0])):
        y=int(ystr);seasons=collections.defaultdict(Book);c=collections.Counter();phase_counts=collections.Counter()
        for p in sorted((ROOT/"seasons"/ystr).glob("[0-9][0-9].json")):
            o=load(p);cols=o["playerColumns"]
            assert cols[:3]==["playerId","teamId","pts"] and set(METRICS).issubset(cols),cols
            for item in o["games"]:
                g=item["game"];players=item["players"];gid,date,phase,home,away,hs,as_=g
                assert gid not in ids,gid;ids.add(gid)
                c["games"]+=1;c["rawRows"]+=len(players);raw_rows+=len(players)
                c["gamesWithPlayerRows"]+=bool(players)
                if not eligible(g,players):c["excludedGames"]+=1;continue
                c["scoreReconciled"]+=1;c["includedRows"]+=len(players);phase_counts[phase]+=1
                for row in players:
                    r=dict(zip(cols,row));pid=r["playerId"];tid=r["teamId"]
                    career[phase].add(pid,y,r);seasons[phase].add(pid,y,r);teams[(phase,tid)].add(pid,y,r)
                    if names.get(pid)=="Kobe Bryant" and date=="2006-01-22":checks["Kobe_81"]=r["pts"]
                    if names.get(pid)=="Michael Jordan" and date=="1990-03-28":checks["Jordan_69"]=r["pts"]
        assert c["games"]==expected["games"] and c["rawRows"]==expected["playerRows"],(y,dict(c),expected)
        assert c["scoreReconciled"]==expected.get("bothTeamPointsReconciled",0),(y,dict(c),expected)
        if y==2006:checks["Kobe_2005_06_points"]=lookup(seasons["REG"],"pts","Kobe Bryant",names)
        if y==2016:checks["Curry_2015_16_threes"]=lookup(seasons["REG"],"fg3m","Stephen Curry",names)
        for phase,b in seasons.items():b.write(pathlib.Path("season")/phase/ystr,names,{"phase":phase,"endingYear":y})
        coverage.append({"endingYear":y,**dict(c),"phaseGames":dict(phase_counts)})
        print(y,dict(c),flush=True)
    assert len(ids)==m["games"] and raw_rows==m["playerRows"],(len(ids),raw_rows)
    assert checks=={"Kobe_81":81,"Jordan_69":69,"Kobe_2005_06_points":2832,"Curry_2015_16_threes":402},checks
    for phase,b in career.items():b.write(pathlib.Path("career")/phase,names,{"phase":phase})
    for (phase,tid),b in teams.items():b.write(pathlib.Path("source-team")/phase/tid,names,{"phase":phase,"sourceTeamId":tid})
    put(pathlib.Path("manifest.json"),{"league":"NBA","source":m["source"],"license":m["license"],"coverage":coverage,"metrics":METRICS,"checks":checks,"games":len(ids),"rawRows":raw_rows,"includedRows":sum(x.get("includedRows",0) for x in coverage),"includedGames":sum(x.get("scoreReconciled",0) for x in coverage),"policy":"Only games with both player point sums matching final scores. Complete individual reb/oreb/dreb contradictions quarantine all three disputed rebound metrics while retaining raw rows and unrelated metrics. Per-metric observedGames excludes quarantined slots. A scoring match does not certify other statistics. Historical gaps, defunct franchise omissions and current partial season remain. Null excluded; zero retained. Source team ID is not a verified franchise crosswalk. No official complete career or rate rankings."})
    print("NBA derived rankings",len(ids),"source games",raw_rows,"rows",checks,flush=True)
if __name__=="__main__":
    g=["1","2000-01-01","REG","a","b",3,2]
    assert eligible(g,[["p","a",3],["q","b",2]])
    assert not eligible(g,[["p","a",3],["q","b",1]])
    b=Book();b.add("p",2000,{"pts":0,"reb":None});assert b.totals["pts"]["p"]==[0,1] and "reb" not in b.totals
    main()
