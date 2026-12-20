#!/usr/bin/env python3
"""Derive NHL modern counting leaderboards, preserving goalie participation uncertainty."""
import collections,json,pathlib,math,re
ROOT=pathlib.Path("historical-data/nhl-gamebook")
OUT=pathlib.Path("nhl-derived-leaderboards")
FIELDS={"skaters":"goals assists points plus_minus pim hits power_play_goals shots_on_goal blocked_shots shifts giveaways takeaways".split(),"goalies":"even_strength_shots_against power_play_shots_against shorthanded_shots_against even_strength_goals_against power_play_goals_against shorthanded_goals_against pim goals_against shots_against saves".split()}
def load(p):return json.loads(p.read_text(encoding="utf-8"))
def put(p,obj):
    p=OUT/p;p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(obj,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n")
def num(v):
    if v is None or v=="":return None
    try:n=float(v)
    except (ValueError,TypeError):return None
    return int(n) if math.isfinite(n) and n.is_integer() else None
def toi_seconds(v):
    if v is None:return None
    if not re.fullmatch(r"\d+:[0-5]\d",str(v)):return None
    m,s=map(int,v.split(":"));return 60*m+s
class Book:
    def __init__(self):
        self.totals=collections.defaultdict(lambda:collections.defaultdict(lambda:[0,0]))
        self.participants=collections.Counter();self.years=collections.defaultdict(set)
    def add(self,pid,year,values):
        self.participants[pid]+=1;self.years[pid].add(year)
        for metric,v in values.items():
            if v is None:continue
            assert isinstance(v,int) and (v>=0 or metric=="plus_minus"),(metric,v)
            t=self.totals[metric][pid];t[0]+=v;t[1]+=1
    def write(self,base,names,meta):
        for metric,entries in self.totals.items():
            rows=[];prev=None;rank=0
            for i,(pid,(value,n)) in enumerate(sorted(entries.items(),key=lambda r:(-r[1][0],r[0])),1):
                if value!=prev:rank=i
                prev=value
                rows.append([rank,pid,names.get(pid,pid),value,n,self.participants[pid],min(self.years[pid]),max(self.years[pid])])
            put(base/(metric+".json"),{**meta,"metric":metric,"columns":["rank","playerId","name","recordedTotal","observedGames","sourceParticipantGames","firstEndingYear","lastEndingYear"],"rows":rows})
def goalie_played(r):
    seconds=toi_seconds(r.get("toi"))
    if seconds is not None:return seconds>0
    # A positive shot count is affirmative evidence; zero/unknown is not.
    return any((num(r.get(k)) or 0)>0 for k in ("shots_against","saves","goals_against"))
def values(family,r):
    vals={k:num(r.get(k)) for k in FIELDS[family]}
    vals["toi_seconds"]=toi_seconds(r.get("toi"))
    if family=="goalies":
        d=r.get("decision")
        vals["wins"]=int(d=="W") if d in ("W","L","O","OTL","T") else None
    return vals
def main():
    m=load(ROOT/"manifest.json");names=load(ROOT/"players-index.json")
    career=collections.defaultdict(Book);teams=collections.defaultdict(Book);coverage=[];ids=set();checks={}
    for expected in m["coverage"]:
        y=expected["year"];seasons=collections.defaultdict(Book);c=collections.Counter()
        for p in sorted((ROOT/"seasons"/str(y)).glob("????-??.json")):
            for g in load(p)["games"]:
                gid=g["id"];phase=g["phase"]
                assert gid not in ids and phase in ("REG","POST"),gid;ids.add(gid);c["games"]+=1
                for family in FIELDS:
                    seen=set()
                    for row in g[family]:
                        pid,tid,r=row["id"],row["teamId"],row["sourceStats"]
                        assert pid not in seen and tid in (g["homeId"],g["awayId"]),(gid,pid)
                        seen.add(pid);c[family+"RawRows"]+=1
                        if family=="goalies" and not goalie_played(r):
                            c["goaliesNoConfirmedParticipation"]+=1;continue
                        vals=values(family,r)
                        c[family+"IncludedRows"]+=1
                        career[(phase,family)].add(pid,y,vals)
                        seasons[(phase,family)].add(pid,y,vals)
                        teams[(phase,family,tid)].add(pid,y,vals)
                        if pid=="8471214" and g["date"]=="2025-04-06" and family=="skaters":
                            checks["Ovechkin_record_game_goals"]=vals["goals"]
        assert c["games"]==expected["games"] and c["skatersRawRows"]==expected["skaterRows"] and c["goaliesRawRows"]==expected["goalieRows"],(y,dict(c),expected)
        if y==2024:
            # Nikita Kucherov led the NHL with 144 regular-season points in 2023–24.
            checks["Kucherov_2023_24_points"]=seasons[("REG","skaters")].totals["points"]["8476453"][0]
        if y==2023:checks["McDavid_2022_23_points"]=seasons[("REG","skaters")].totals["points"]["8478402"][0]
        for (phase,fam),b in seasons.items():b.write(pathlib.Path("season")/phase/fam/str(y),names,{"phase":phase,"family":fam,"endingYear":y})
        coverage.append({"endingYear":y,**dict(c)});print(y,dict(c),flush=True)
    assert len(ids)==m["games"]
    assert checks=={"Ovechkin_record_game_goals":1,"Kucherov_2023_24_points":144,"McDavid_2022_23_points":153},checks
    for (phase,fam),b in career.items():b.write(pathlib.Path("career")/phase/fam,names,{"phase":phase,"family":fam})
    for (phase,fam,tid),b in teams.items():b.write(pathlib.Path("source-team")/phase/fam/tid,names,{"phase":phase,"family":fam,"sourceTeamId":tid})
    put(pathlib.Path("manifest.json"),{"league":"NHL","source":m["source"],"license":m["license"],"attribution":m["attribution"],"coverage":coverage,"checks":checks,"games":len(ids),"policy":"Observed 2009–10 onward only; no automatic merge with legacy career data. Goalie rows without affirmative participation excluded. Missing values excluded, genuine zeros and negative plus/minus retained. No rate rankings or official all-time claims."})
    print("NHL derived rankings",len(ids),"games",checks,flush=True)
if __name__=="__main__":
    assert toi_seconds("60:00")==3600 and toi_seconds("0:00")==0 and toi_seconds(None) is None
    assert not goalie_played({"toi":"0:00","shots_against":"0"})
    assert goalie_played({"toi":"0:30","shots_against":"0"})
    assert values("skaters",{"goals":"0","plus_minus":"-2"})["plus_minus"]==-2
    main()
