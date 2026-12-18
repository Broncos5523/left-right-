#!/usr/bin/env python3
"""Expanded MLB player and team counting metric registry.
Retrosheet value rows only. Keep position credits separate from official team totals.
"""
import collections,json,pathlib,runpy
ROOT=pathlib.Path("historical-data")
OUT=pathlib.Path("mlb-expanded-leaderboards")
BASE=runpy.run_path("scripts/build-mlb-derived-leaderboards.py")
# Retain the existing batting identifiers for the UI and namespace all other fields.
BAT={**BASE["METRICS"],"PA":"b_pa","2B":"b_d","3B":"b_t","SH":"b_sh","SF":"b_sf","HBP":"b_hbp","IBB":"b_iw","CS":"b_cs","GDP":"b_gdp","XI":"b_xi","ROE":"b_roe"}
PITCH={k:k for k in "p_ipouts p_noout p_bfp p_h p_d p_t p_hr p_r p_er p_w p_iw p_k p_hbp p_wp p_bk p_sh p_sf p_sb p_cs p_pb wp lp save p_gs p_gf p_cg".split()}
FIELD={k:k for k in "d_ifouts d_po d_a d_e d_dp d_tp d_pb d_wp d_sb d_cs d_gs".split()}
REGISTRY={"batting":BAT,"pitching":PITCH,"fielding":FIELD}
TEAM_FIELDS={k:v for k,v in {**BAT,**PITCH,**FIELD}.items() if v not in ("wp","lp","save","p_gs","p_gf","p_cg","d_ifouts","d_gs")}
def load(p):return json.loads(p.read_text(encoding="utf-8"))
def put(p,obj):
    p=OUT/p;p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(obj,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n")
def known(v):return v if type(v) is int and v>=0 else None
def project(row,mapping):return {k:known(row.get(v)) for k,v in mapping.items()}
def player_rows(g,columns,family):
    grouped=collections.defaultdict(list)
    for row in g[family]:
        r=dict(zip(columns[family],row))
        if r["statType"]=="value":grouped[r["playerId"]].append(r)
    for pid,rows in grouped.items():
        tids={r["teamId"] for r in rows}
        if len(tids)!=1:continue
        if len(rows)==1:stats=project(rows[0],REGISTRY[family])
        elif family=="fielding":
            # Distinct known fielding positions can contribute individual credits.
            # Never combine an aggregate/unknown position or duplicate position.
            pos=[known(r.get("d_pos")) for r in rows]
            if any(p not in range(1,10) for p in pos) or len(set(pos))!=len(pos):continue
            projected=[project(r,FIELD) for r in rows]
            stats={k:sum(r[k] for r in projected) if all(r[k] is not None for r in projected) else None for k in FIELD}
        else:continue
        yield {"id":pid,"team":next(iter(tids)),"stats":stats}
def team_rows(g,columns):
    groups=collections.defaultdict(list)
    for row in g["teamstats"]:
        r=dict(zip(columns["teamstats"],row))
        if r["statType"]=="value":groups[r["teamId"]].append(r)
    for tid,rs in groups.items():
        if len(rs)==1:yield {"id":tid,"team":tid,"stats":project(rs[0],TEAM_FIELDS)}
def game_iter(y):
    spine={}
    for p in (ROOT/"mlb-gamebook/seasons"/str(y)).glob("[0-9][0-9].json"):
        for g in load(p)["games"]:spine[g["id"]]=g
    for p in sorted((ROOT/"mlb-player-gamebook/seasons"/str(y)).glob("??????.json")):
        o=load(p)
        for g in o["games"]:
            b=g["game"];gid=b["gid"];typ=b["gametype"]
            if b.get("box")!="y":continue
            if typ=="regular":
                if gid not in spine or not BASE["match"](spine[gid],b):continue
                phase="REG"
            elif typ in ("wildcard","divisionseries","lcs","worldseries"):
                # Postseason identity preserved from source, not independently
                # reconciled against regular-season schedule.
                phase="POST"
            else:continue
            teams=[b.get("hometeam",b.get("hteam")),b.get("visteam",b.get("vteam"))]
            if len(set(teams))!=2 or not all(teams):continue
            yield g,o["columns"],phase,teams
class Book:
    def __init__(self):
        self.totals=collections.defaultdict(lambda:collections.defaultdict(lambda:[0,0]))
        self.games=collections.Counter();self.first={};self.last={}
    def add(self,pid,y,stats):
        self.games[pid]+=1;self.first.setdefault(pid,y);self.last[pid]=y
        for k,v in stats.items():
            if v is None:continue
            t=self.totals[k][pid];t[0]+=v;t[1]+=1
    def write(self,base,meta):
        for metric,entries in self.totals.items():
            rows=[];prev=None;rank=0
            for i,(pid,(v,n)) in enumerate(sorted(entries.items(),key=lambda r:(-r[1][0],r[0])),1):
                if v!=prev:rank=i
                prev=v;rows.append([rank,pid,v,n,self.games[pid],self.first[pid],self.last[pid]])
            put(base/(metric+".json"),{**meta,"metric":metric,"columns":["rank","playerId","recordedTotal","observedGames","sourceParticipantGames","firstSeason","lastSeason"],"rows":rows})
def main():
    m=load(ROOT/"mlb-player-gamebook/manifest.json");career=collections.defaultdict(Book);coverage=[];seen=set();checks={}
    for y in m["years"]:
        seasons=collections.defaultdict(Book);c=collections.Counter()
        for g,columns,phase,teams in game_iter(y):
            gid=g["game"]["gid"];assert gid not in seen,gid;seen.add(gid);c[phase+"Games"]+=1
            for family in REGISTRY:
                for r in player_rows(g,columns,family):
                    assert r["team"] in teams,(gid,family,r["team"],teams)
                    career[(phase,family)].add(r["id"],y,r["stats"]);seasons[(phase,family)].add(r["id"],y,r["stats"]);c[family+"Rows"]+=1
        if y==2025:
            b=seasons[("REG","batting")];p=seasons[("REG","pitching")]
            checks["Judge_HR"]=b.totals["HR"]["judga001"][0]
            # Source-identified pitcher benchmark; test official 2025 Skubal strikeouts.
            checks["Skubal_K"]=p.totals["p_k"]["skubt001"][0]
            assert checks["Judge_HR"]==53 and checks["Skubal_K"]==241,checks
        for (phase,family),b in seasons.items():b.write(pathlib.Path("season")/phase/family/str(y),{"phase":phase,"family":family,"season":y})
        coverage.append({"year":y,**dict(c)});print(y,dict(c),flush=True)
    for (phase,family),b in career.items():b.write(pathlib.Path("career")/phase/family,{"phase":phase,"family":family})
    put(pathlib.Path("manifest.json"),{"league":"MLB","source":m["source"],"attribution":m["attribution"],"coverage":coverage,"metrics":REGISTRY,"teamMetricFields":TEAM_FIELDS,"checks":checks,"policy":"Observed value rows only. Regular games reconciled to schedule; postseason source-identified and not independently reconciled. Excludes exhibitions and ambiguous postseason play-in classifications. No bounds or official/value row mixing. Fielding position credits are individual credits, not official team event counts. No missing-to-zero or rates; historical gaps remain."})
if __name__=="__main__":
    g={"fielding":[["p","A","value",3,2],["p","A","value",4,3]]};cols={"fielding":["playerId","teamId","statType","d_pos","d_po"]}
    assert next(player_rows(g,cols,"fielding"))["stats"]["d_po"]==5
    g["fielding"].append(["p","A","value",4,4]);assert not list(player_rows(g,cols,"fielding"))
    main()
