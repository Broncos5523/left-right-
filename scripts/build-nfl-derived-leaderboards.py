#!/usr/bin/env python3
"""Build independent NFL career and season counting leaderboards from linked game rows."""
import collections,json,pathlib,math
ROOT=pathlib.Path("historical-data/nfl-gamebook")
OUT=pathlib.Path("nfl-derived-leaderboards")
METRICS="completions attempts passing_yards passing_tds passing_interceptions carries rushing_yards rushing_tds receptions targets receiving_yards receiving_tds def_sacks def_interceptions def_tackles_solo def_fumbles_forced fg_made fg_att pat_made pt_yards punt_return_yards kickoff_return_yards".split()
def load(p):return json.loads(p.read_text(encoding="utf-8"))
def put(p,obj):
    p=OUT/p;p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(obj,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n",encoding="utf-8")
def rank(totals,participants,names,years):
    out={}
    for metric,entries in totals.items():
        rows=sorted(entries.items(),key=lambda r:(-r[1][0],r[0]))
        prev=None;ranked=[];place=0
        for i,(pid,(value,observed)) in enumerate(rows,1):
            if value!=prev:place=i
            prev=value
            ranked.append({"rank":place,"playerId":pid,"name":names[pid],"recordedTotal":value,
                           "observedGames":observed,"sourceParticipantGames":participants[pid],"firstObservedSeason":min(years[pid]),"lastObservedSeason":max(years[pid])})
        out[metric]=ranked
    return out
class Book:
    def __init__(self):
        self.totals=collections.defaultdict(lambda:collections.defaultdict(lambda:[0,0]))
        self.participants=collections.Counter();self.years=collections.defaultdict(set)
    def add(self,pid,year,stats):
        self.participants[pid]+=1;self.years[pid].add(year)
        for metric in METRICS:
            v=stats.get(metric)
            if v is None:continue
            assert isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v),(metric,v)
            t=self.totals[metric][pid];t[0]+=v;t[1]+=1
    def finish(self,names):return rank(self.totals,self.participants,names,self.years)
def player_metric(b,metric,name):
    ids=[pid for pid in b.totals[metric] if NAMES[pid]==name]
    assert len(ids)==1,(name,ids)
    return b.totals[metric][ids[0]][0]
NAMES={}
def main():
    m=load(ROOT/"manifest.json")
    career=collections.defaultdict(Book);seasons=collections.defaultdict(Book)
    source_teams=collections.defaultdict(Book);coverage=[];allrows=0
    for c in m["coverage"]:
        y=c["year"];scheduled=load(ROOT/"seasons"/f"{y}.json")["games"]
        known={g["id"]:g for g in scheduled};ids=set();count=0;phase_counts=collections.Counter()
        for p in sorted((ROOT/"boxscores"/str(y)).glob("*.json")):
            box=load(p);g=box["game"];gid=g["id"]
            assert gid not in ids and gid in known and g==known[gid],gid
            ids.add(gid);phase=g["phase"];assert phase in ("REG","POST")
            phase_counts[phase]+=1;seen=set()
            for row in box["players"]:
                pid=row["id"];team=row["team"]
                assert team in (g["team1"],g["team2"]) and pid not in seen,(gid,pid,team)
                seen.add(pid);count+=1;NAMES[pid]=row["name"]
                stats=row["stats"]
                career[phase].add(pid,y,stats)
                seasons[(phase,y)].add(pid,y,stats)
                # Source team code, not an independently verified historical franchise identity.
                source_teams[(phase,team)].add(pid,y,stats)
        assert count==c["statRows"] and len(ids)==c["boxscores"],(y,count,len(ids),c)
        allrows+=count
        coverage.append({"year":y,"scheduleGames":len(known),"gamesWithPlayerRows":len(ids),"rows":count,"phaseGames":dict(phase_counts)})
    assert allrows==m["linkedStatRows"],(allrows,m["linkedStatRows"])
    checks={"Brady_regular_passYards":player_metric(career["REG"],"passing_yards","Tom Brady"),
            "Brady_regular_passTD":player_metric(career["REG"],"passing_tds","Tom Brady"),
            "Manning_2013_regular_passYards":player_metric(seasons[("REG",2013)],"passing_yards","Peyton Manning"),
            "Manning_2013_regular_passTD":player_metric(seasons[("REG",2013)],"passing_tds","Peyton Manning")}
    # The previously published nflverse season archive documents the exact
    # two-yard discrepancy. Verify against its source record, not an arbitrary tolerance.
    bid=next(pid for pid,name in NAMES.items() if name=="Tom Brady" and pid in career["REG"].totals["passing_yards"])
    prior=load(ROOT.parent/"nfl"/"players"/(bid[-2:]+".json"))[bid]
    discrepancy=next(d for d in prior["sourceDiscrepancies"] if d["stat"]=="passing_yards")
    assert discrepancy["sourceValue"]==checks["Brady_regular_passYards"]==89216 and discrepancy["referenceValue"]==89214,discrepancy
    assert {k:v for k,v in checks.items() if k!="Brady_regular_passYards"}=={"Brady_regular_passTD":649,"Manning_2013_regular_passYards":5477,"Manning_2013_regular_passTD":55},checks
    discrepancies=[{"playerId":bid,"name":"Tom Brady","phase":"REG","metric":"passing_yards","recordedTotal":89216,"referenceTotal":89214,"difference":2,"status":"documentedSourceDiscrepancy","note":"Source-derived total preserved; not an official career record."}]
    put(pathlib.Path("discrepancies.json"),{"discrepancies":discrepancies})
    for phase,b in career.items():put(pathlib.Path("career")/(phase+".json"),{"phase":phase,"rankings":b.finish(NAMES),"sourceDiscrepancies":[d for d in discrepancies if d["phase"]==phase]})
    for (phase,y),b in seasons.items():put(pathlib.Path("seasons")/phase/(str(y)+".json"),{"phase":phase,"year":y,"rankings":b.finish(NAMES)})
    for (phase,team),b in source_teams.items():put(pathlib.Path("source-teams")/phase/(team+".json"),{"phase":phase,"sourceTeam":team,"rankings":b.finish(NAMES)})
    put(pathlib.Path("manifest.json"),{"league":"NFL","scope":"1999–2025 observed game counting totals","source":"nflverse","license":m["license"],"sourceUrls":m["sourceUrls"],"coverage":coverage,"rows":allrows,"metrics":METRICS,"checks":checks,"sourceDiscrepancies":discrepancies,"policy":"No pre-1999 player observations; career totals refer to observed source years only. Source statistical participants are not an independently complete participation log. Null excluded, genuine zero and negative yardage retained. Source team codes are not a franchise crosswalk. Rate rankings not computed."})
    print("NFL derived leaderboards",allrows,"rows",len(NAMES),"players",len(METRICS),"metrics",checks,flush=True)
if __name__=="__main__":
    b=Book();b.add("p",2020,{"passing_yards":-3,"passing_tds":0});b.add("p",2020,{"passing_yards":None,"passing_tds":None})
    assert b.totals["passing_yards"]["p"]==[-3,1] and b.totals["passing_tds"]["p"]==[0,1] and b.participants["p"]==2
    main()
