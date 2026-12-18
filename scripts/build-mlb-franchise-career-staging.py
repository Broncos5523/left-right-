#!/usr/bin/env python3
"""Reconcile Retrosheet observed game statistics to Lahman franchise and league scopes."""
import argparse,collections,csv,gzip,json,pathlib
from decimal import Decimal,ROUND_HALF_UP
CROSS=pathlib.Path("mlb-historical-identity-staging")
NOTICE="Retrosheet: The information used here was obtained free of charge from and is copyrighted by Retrosheet. Interested parties may contact Retrosheet at 20 Sunset Rd., Newark, DE 19711.\nLahman Baseball Database: SABR and contributors; CC BY-SA 3.0, https://creativecommons.org/licenses/by-sa/3.0/ ; source https://sabr.org/lahman-database/ . Transformed by team-season crosswalk."
STATUS="observed-source-not-certified"
def read(p):
    with gzip.open(p,"rt",encoding="utf-8",newline="") as f:yield from csv.DictReader(f)
def write(p,header,rows):
    with gzip.open(p,"wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(header);w.writerows(rows)
def main():
    ap=argparse.ArgumentParser();ap.add_argument("dataset",choices=["batting","pitching","fielding","teamstats"]);d=ap.parse_args().dataset
    src=pathlib.Path(f"mlb-{d}-calculated-staging");out=pathlib.Path(f"mlb-{d}-franchise-career-staging");out.mkdir(exist_ok=True)
    (out/"SOURCE-NOTICES.txt").write_text(NOTICE+"\n")
    m=json.loads((src/"manifest.json").read_text());c=json.loads((CROSS/"manifest.json").read_text())
    assert m["sourceRun"]==48923912823 and c["sourceOutcomeRun"]==48926369112
    index={}
    for r in read(CROSS/"game-team-crosswalk.csv.gz"):
        key=(r["gameId"],r["teamId"]);assert key not in index
        index[key]=(int(r["season"]),r["sourceGameType"],r["lahmanLeagueId"],r["lahmanFranchiseId"],r["matchStatus"],r["gameClassification"])
    assert len(index)==2*c["games"]
    fields=sorted(m["metricCounts"]);issues=collections.Counter();included=collections.Counter();excluded=collections.Counter();metriccounts=collections.Counter()
    # Store a compact vector per scope, rather than a dict for each metric.
    totals={};rates={};identities=set();franchises=set();games=set();nfields=len(fields)
    def add(key,vs,rr):
        a=totals.get(key)
        if a is None:a=totals[key]=[0]*(2*nfields)
        for i,v in enumerate(vs):
            if v is not None:a[2*i]+=v;a[2*i+1]+=1
        for k,n,den in rr:
            t=rates.setdefault((*key,k),[0,0,0]);t[0]+=n;t[1]+=den;t[2]+=1
    def ratio(s):
        def has(*keys):return all(k in s for k in keys)
        def get(k):return s[k]
        if has("b_h","b_ab") and get("b_h")<=get("b_ab"):
            yield "battingAvg",get("b_h"),get("b_ab")
        if has("b_h","b_w","b_hbp","b_ab","b_sf") and get("b_h")<=get("b_ab"):
            yield "onBasePct",get("b_h")+get("b_w")+get("b_hbp"),get("b_ab")+get("b_w")+get("b_hbp")+get("b_sf")
        if has("b_h","b_d","b_t","b_hr","b_ab") and get("b_d")+get("b_t")+get("b_hr")<=get("b_h")<=get("b_ab"):
            yield "sluggingPct",get("b_h")+get("b_d")+2*get("b_t")+3*get("b_hr"),get("b_ab")
        if has("p_er","p_ipouts"):yield "era",27*get("p_er"),get("p_ipouts")
        if has("p_h","p_w","p_ipouts"):yield "whip",3*(get("p_h")+get("p_w")),get("p_ipouts")
        if has("p_k","p_ipouts"):yield "strikeoutsPer9",27*get("p_k"),get("p_ipouts")
        if has("p_w","p_ipouts"):yield "walksPer9",27*get("p_w"),get("p_ipouts")
        if has("d_po","d_a","d_e"):yield "fieldingPct",get("d_po")+get("d_a"),get("d_po")+get("d_a")+get("d_e")
    raw=0
    for r in read(src/"game-facts.csv.gz"):
        raw+=1
        g,t,p=r["gameId"],r["teamId"],r["playerId"];y=int(r["season"]);k=r["sourceGameType"];pos=r["position"]
        if (g,t) not in index:issues["unmatched_game_team"]+=1;continue
        iy,ik,lg,fid,status,cls=index[(g,t)]
        assert (y,k)==(iy,ik)
        if status!="exact-team-season" or not fid:excluded["unresolved_team"]+=1;continue
        if cls=="AL-NL-regular-candidate":group="AL-NL-regular-observed"
        elif cls=="same-source-league-regular-candidate":group="league-"+lg+"-regular-observed"
        elif cls=="mapped-nonregular":group="nonregular-"+k+"-observed"
        else:excluded[cls]+=1;continue
        vs=[int(r[k]) if r.get(k) not in (None,"") else None for k in fields];s={k:v for k,v in zip(fields,vs) if v is not None}
        assert s and all(v>=0 for v in s.values())
        rr=list(ratio(s));included[group]+=1;metriccounts.update(s.keys());games.add(g);franchises.add(fid)
        if p:
            identities.add(p)
            keys=[(group,"player-career",0,"",p,pos),(group,"player-season",y,"",p,pos),(group,"player-franchise-career",0,fid,p,pos),(group,"player-franchise-season",y,fid,p,pos)]
        else:keys=[(group,"franchise-career",0,fid,"",pos),(group,"franchise-season",y,fid,"",pos)]
        for key in keys:add(key,vs,rr)
    assert raw==m["counts"]["numericRows"] and sum(included.values())+sum(excluded.values())+sum(issues.values())==raw
    header=["leagueGameScope","scope","season","franchiseId","playerId","position","metric"]
    counts=collections.Counter()
    def aggregate():
        for key,vs in sorted(totals.items()):
            for i,k in enumerate(fields):
                if vs[2*i+1]:
                    counts["totalRows"]+=1
                    yield (*key,k,vs[2*i],vs[2*i+1],STATUS)
    write(out/"observed-totals.csv.gz",header+["total","sourceRowsWithMetric","coverageStatus"],aggregate())
    def efficiencies():
        for key,(n,den,count) in sorted(rates.items()):
            if den>0:
                counts["rateRows"]+=1
                yield (*key,(Decimal(n)/den).quantize(Decimal(".0001"),rounding=ROUND_HALF_UP),n,den,count,STATUS)
    write(out/"observed-rates.csv.gz",header+["value","numerator","denominator","matchedSourceRows","coverageStatus"],efficiencies())
    # Counting metrics only; fielding position kept separate and no official minimum qualification implied.
    allowed={"b_h","b_hr","b_rbi","b_r","b_sb","p_k","p_ipouts","d_po","d_a"}
    groups=collections.defaultdict(list)
    for (group,scope,y,fid,p,pos),vs in totals.items():
        if scope not in ("player-career","player-franchise-career","player-franchise-season"):continue
        for i,k in enumerate(fields):
            if k in allowed and vs[2*i+1] and vs[2*i]>0:groups[(group,scope,y,fid,pos,k)].append((p,vs[2*i],vs[2*i+1]))
    def leaders():
        for key,rs in sorted(groups.items()):
            prev=None;rank=0
            for i,(p,v,n) in enumerate(sorted(rs,key=lambda x:(-x[1],x[0])),1):
                if v!=prev:rank=i;prev=v
                if rank>25:break
                counts["leaderRows"]+=1;yield (*key,rank,p,v,n,STATUS)
    write(out/"observed-leaders.csv.gz",["leagueGameScope","scope","season","franchiseId","position","metric","rank","playerId","total","sourceRowsWithMetric","coverageStatus"],leaders())
    report={"dataset":d,"sourceCalculationRun":48925582657,"identityRun":48926581014,"inputRows":raw,"includedRowsByScope":dict(included),"excludedRows":dict(excluded),"issues":dict(issues),"includedMetricFacts":sum(metriccounts.values()),"playerIds":len(identities),"franchiseIds":len(franchises),"games":len(games),"counts":dict(counts),"leaderboardGroups":len(groups),"productionPromotionAllowed":False,"policy":"Derived totals, not additional unique game facts. AL/NL regular candidate rollup distinct from other league groups and each nonregular type. No mixed official Negro League career claim. Source player ID retained. Fielding position not collapsed into appearances. Unmapped team-season and cross-league candidates excluded. Missing inputs never zero-filled. Counting ranks top 25 with ties, no official all-time rank claim; no rate leaderboards."}
    (out/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("MLB_FRANCHISE_CAREER",json.dumps(report),flush=True)
if __name__=="__main__":main()
