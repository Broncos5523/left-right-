#!/usr/bin/env python3
"""Calculate NCAA football counting rankings from linked category-level player observations."""
import collections,json,pathlib,math
ROOT=pathlib.Path("historical-data/ncaaf-gamebook")
OUT=pathlib.Path("ncaaf-derived-leaderboards")
FIELDS={"passing":["passing_yards","passing_touchdowns","interceptions"],"rushing":["rushing_attempts","rushing_yards","rushing_touchdowns"],"receiving":["receptions","receiving_yards","receiving_touchdowns"],"defensive":["total_tackles","solo_tackles","sacks","tackles_for_loss","passes_defended"],"interceptions":["interceptions","interception_yards","interception_touchdowns"]}
METRICS=[c+":"+k for c,ks in FIELDS.items() for k in ks]
def load(p):return json.loads(p.read_text(encoding="utf-8"))
def put(p,obj):
    p=OUT/p;p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(obj,ensure_ascii=False,allow_nan=False,separators=(",",":"))+"\n")
class Book:
    def __init__(self):
        self.totals=collections.defaultdict(lambda:collections.defaultdict(lambda:[0,0]))
        self.games=collections.Counter();self.years=collections.defaultdict(set)
    def add(self,pid,y,stats):
        self.games[pid]+=1;self.years[pid].add(y)
        for k in METRICS:
            v=stats.get(k)
            if v is None:continue
            if not isinstance(v,(int,float)) or isinstance(v,bool) or not math.isfinite(v):raise ValueError((k,v))
            # Yardage can be negative. Fractional sacks and TFL are retained.
            if v<0 and not k.endswith("_yards"):raise ValueError((k,v))
            t=self.totals[k][pid];t[0]+=v;t[1]+=1
    def write(self,base,names,meta):
        for metric,entries in self.totals.items():
            rows=[];prev=None;place=0
            for i,(pid,(v,n)) in enumerate(sorted(entries.items(),key=lambda r:(-r[1][0],r[0])),1):
                if v!=prev:place=i
                prev=v
                rows.append([place,pid,names.get(pid,pid),v,n,self.games[pid],min(self.years[pid]),max(self.years[pid])])
            put(base/(metric.replace(":","-")+".json"),{**meta,"metric":metric,"columns":["rank","playerId","name","recordedTotal","observedGames","sourceParticipantGames","firstSeason","lastSeason"],"rows":rows})
def main():
    global METRICS
    m=load(ROOT/"manifest.json")
    assert m.get("sourceFieldMappingVersion")==2,"Corrected source archive required"
    METRICS=m["metrics"]
    assert len(METRICS)==len(set(METRICS)) and len(METRICS)>17
    names={};career=collections.defaultdict(Book);teams=collections.defaultdict(Book);coverage=[];ids=set();checks={}
    for expected in m["coverage"]:
        y=expected["year"];seasons=collections.defaultdict(Book);c=collections.Counter();phases=collections.Counter();category_games=collections.Counter()
        for p in sorted((ROOT/"seasons"/str(y)).glob("*.json")):
            if p.name=="index.json":continue
            for g in load(p)["games"]:
                gid=g["id"];phase=g["phase"];assert gid not in ids and phase in ("REG","POST") and g["year"]==y,gid;ids.add(gid)
                c["games"]+=1;c["rawRows"]+=len(g["players"]);c["gamesWithPlayerRows"]+=bool(g["players"]);phases[phase]+=1
                seen=set();game_categories=set()
                # A source athlete ID assigned to both opponents is ambiguous.
                # Exclude every affected row rather than choosing a side.
                duplicate_ids={pid for pid,n in collections.Counter(r["id"] for r in g["players"]).items() if n>1}
                for row in g["players"]:
                    pid,tid,stats=row["id"],row["teamId"],row["stats"]
                    if pid in duplicate_ids:
                        c["ambiguousPlayerRowsExcluded"]+=1;continue
                    assert pid not in seen and tid in (g["homeId"],g["awayId"]),(gid,pid,tid);seen.add(pid)
                    names[pid]=row["name"];c["includedRows"]+=1
                    game_categories.update(k.split(":")[0] for k,v in stats.items() if v is not None)
                    for scope in (phase,"ALL"):
                        career[scope].add(pid,y,stats);seasons[scope].add(pid,y,stats);teams[(scope,tid)].add(pid,y,stats)
                    if y==2005 and {g["homeId"],g["awayId"]}=={"30","251"} and sorted([g["homeScore"],g["awayScore"]])==[38,41] and row["name"]=="Vince Young":
                        checks["Young_2005_title_rushYards"]=stats.get("rushing:rushing_yards")
                        checks["Young_2005_title_rushTD"]=stats.get("rushing:rushing_touchdowns")
                category_games.update(game_categories)
        assert c["games"]==expected["games"] and c["rawRows"]==expected["playerRows"] and c["gamesWithPlayerRows"]==expected["gamesWithPlayerRows"],(y,dict(c),expected)
        for scope,b in seasons.items():b.write(pathlib.Path("season")/scope/str(y),names,{"scope":scope,"season":y})
        coverage.append({"year":y,**dict(c),"phaseGames":dict(phases),"gamesWithCategoryObservations":dict(category_games)})
        print(y,dict(c),dict(category_games),flush=True)
    assert len(ids)==sum(c["games"] for c in m["coverage"])
    assert checks=={"Young_2005_title_rushYards":200,"Young_2005_title_rushTD":3},checks
    for scope,b in career.items():b.write(pathlib.Path("career")/scope,names,{"scope":scope})
    for (scope,tid),b in teams.items():b.write(pathlib.Path("source-team")/scope/tid,names,{"scope":scope,"sourceTeamId":tid})
    put(pathlib.Path("manifest.json"),{"league":"NCAAF","source":m["source"],"license":m["license"],"coverage":coverage,"missing":m["missing"],"metrics":METRICS,"checks":checks,"games":len(ids),"rows":sum(c["rawRows"] for c in coverage),"policy":"Observed category values only, not complete player participation or complete FBS schedule. REG/POST reflect source classifications. ALL combines both without implying official NCAA counting eligibility. Source school IDs are not verified historical identities. Null excluded; negative yardage and fractional tackles retained. No rate or official all-time ranking claims."})
    print("NCAAF derived rankings",len(ids),"games",len(names),"players",checks,flush=True)
if __name__=="__main__":
    b=Book();b.add("p",2020,{"rushing:rushing_yards":-2,"defensive:sacks":0.5});b.add("p",2020,{"rushing:rushing_yards":None,"defensive:sacks":0})
    assert b.totals["rushing:rushing_yards"]["p"]==[-2,1] and b.totals["defensive:sacks"]["p"]==[0.5,2]
    main()
