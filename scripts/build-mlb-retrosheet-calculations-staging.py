#!/usr/bin/env python3
"""Calculate observed Retrosheet batting, pitching, fielding and team stats."""
import argparse,collections,csv,gzip,hashlib,io,json,pathlib,re,zipfile
from decimal import Decimal,ROUND_HALF_UP
SRC=pathlib.Path("mlb-retrosheet-daily-staging")
NOTICE="The information used here was obtained free of charge from and is copyrighted by Retrosheet. Interested parties may contact Retrosheet at 20 Sunset Rd., Newark, DE 19711."
STATUS="retrosheet-value-observed-not-certified"
B="b_pa b_ab b_r b_h b_d b_t b_hr b_rbi b_sh b_sf b_hbp b_w b_iw b_k b_sb b_cs b_gdp b_xi b_roe".split()
P="p_ipouts p_noout p_bfp p_h p_d p_t p_hr p_r p_er p_w p_iw p_k p_hbp p_wp p_bk p_sh p_sf p_sb p_cs p_pb".split()
F="d_ifouts d_po d_a d_e d_dp d_tp d_pb d_wp d_sb d_cs d_gs".split()
CONFIG={"batting":B,"pitching":P,"fielding":F,"teamstats":B+P+F+["lob"]}
def integer(v):
    s=str(v or "").strip()
    return int(s.split(".")[0]) if re.fullmatch(r"\d+(?:\.0+)?",s) else None
def rows(dataset,m):
    a=next(x for x in m["assets"] if x["dataset"]==dataset)
    p=SRC/f"{dataset}.zip";h=hashlib.sha256()
    with p.open("rb") as f:
        for chunk in iter(lambda:f.read(1024*1024),b""):h.update(chunk)
    assert h.hexdigest()==a["sha256"],dataset
    with zipfile.ZipFile(p) as z:
        matches=[x for x in z.namelist() if pathlib.PurePosixPath(x).name.lower()==dataset+".csv"]
        assert len(matches)==1
        with z.open(matches[0]) as f:yield from csv.DictReader(io.TextIOWrapper(f,encoding="utf-8-sig",newline=""))
def write(out,name,header,records):
    with gzip.open(out/name,"wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(header);w.writerows(records)
def main():
    ap=argparse.ArgumentParser();ap.add_argument("dataset",choices=sorted(CONFIG));d=ap.parse_args().dataset
    out=pathlib.Path(f"mlb-{d}-calculated-staging");out.mkdir(exist_ok=True)
    (out/"RETROSHEET-NOTICE.txt").write_text(NOTICE+"\n")
    m=json.loads((SRC/"manifest.json").read_text());assert not m["gaps"]
    info={};issues=collections.Counter()
    for r in rows("gameinfo",m):
        g=r["gid"];y=integer(r.get("season"));kind=r.get("gametype","").strip()
        h,v=r.get("hometeam"),r.get("visteam")
        if not g or not y or not kind or not h or not v or h==v:
            issues["invalid_gameinfo"]+=1;continue
        k=(y,kind,h,v)
        if g in info:assert info[g]==k
        info[g]=k
    totals=collections.defaultdict(lambda:[0,0]);rates=collections.defaultdict(lambda:[0,0,0]);counts=collections.Counter();metrics=collections.Counter();kinds=collections.Counter();players=set();games=set();seen=set()
    def rate(keys,name,n,den):
        if n<0 or den<0:issues["invalid_rate_inputs"]+=1;return
        for key in keys:
            a=rates[(*key,name)];a[0]+=n;a[1]+=den;a[2]+=1
    def calculate(keys,s):
        for key in keys:
            for k,v in s.items():
                a=totals[(*key,k)];a[0]+=v;a[1]+=1
        if {"b_h","b_ab"}<=s.keys() and s["b_h"]<=s["b_ab"]:
            rate(keys,"battingAvg",s["b_h"],s["b_ab"])
        if {"b_h","b_w","b_hbp","b_ab","b_sf"}<=s.keys() and s["b_h"]<=s["b_ab"]:
            rate(keys,"onBasePct",s["b_h"]+s["b_w"]+s["b_hbp"],s["b_ab"]+s["b_w"]+s["b_hbp"]+s["b_sf"])
        if {"b_h","b_d","b_t","b_hr","b_ab"}<=s.keys() and s["b_d"]+s["b_t"]+s["b_hr"]<=s["b_h"]<=s["b_ab"]:
            rate(keys,"sluggingPct",s["b_h"]+s["b_d"]+2*s["b_t"]+3*s["b_hr"],s["b_ab"])
        if {"p_er","p_ipouts"}<=s.keys():rate(keys,"era",27*s["p_er"],s["p_ipouts"])
        if {"p_h","p_w","p_ipouts"}<=s.keys():rate(keys,"whip",3*(s["p_h"]+s["p_w"]),s["p_ipouts"])
        if {"p_k","p_ipouts"}<=s.keys():rate(keys,"strikeoutsPer9",27*s["p_k"],s["p_ipouts"])
        if {"p_w","p_ipouts"}<=s.keys():rate(keys,"walksPer9",27*s["p_w"],s["p_ipouts"])
        if {"d_po","d_a","d_e"}<=s.keys():rate(keys,"fieldingPct",s["d_po"]+s["d_a"],s["d_po"]+s["d_a"]+s["d_e"])
    # Two-pass primary-key audit: exclude every occurrence of ambiguous duplicate keys.
    # Preserve raw files and duplicate-key report for later stint-level reconciliation.
    def primary_key(r):
        return (r["gid"],r["team"],r.get("id","") if d!="teamstats" else "",r.get("d_pos","") if d=="fielding" else "",r.get("d_seq","") if d=="fielding" else "")
    repeated=collections.Counter()
    for r in rows(d,m):
        if r.get("stattype")!="value":continue
        k=primary_key(r)
        if k in seen:repeated[k]+=1
        else:seen.add(k)
    seen.clear()
    write(out,"duplicate-primary-keys.csv.gz",["gameId","teamId","playerId","position","positionSequence","sourceRows"],((*k,v+1) for k,v in sorted(repeated.items())))
    def factrows():
        for r in rows(d,m):
            counts["rawRows"]+=1
            kind=r.get("stattype","");kinds[kind]+=1
            if kind!="value":continue
            g,t,p=r["gid"],r["team"],r.get("id","") if d!="teamstats" else ""
            if g not in info:issues["unknown_game"]+=1;continue
            y,gt,h,v=info[g]
            if not 1871<=y<=2026 or t not in (h,v) or (d!="teamstats" and not p):
                issues["identity_or_date_conflict"]+=1;continue
            if r.get("gametype") and r["gametype"]!=gt:issues["game_type_conflict"]+=1;continue
            pos=r.get("d_pos","") if d=="fielding" else ""
            seq=r.get("d_seq","") if d=="fielding" else ""
            if d=="fielding" and not pos:issues["missing_fielding_position"]+=1;continue
            # Key by player/game/position stint. Do not sum repeated source keys silently.
            key=(g,t,p,pos,seq)
            if key in repeated:
                issues["ambiguous_duplicate_primary_rows"]+=1;continue
            assert key==primary_key(r)
            s={k:n for k in CONFIG[d] if (n:=integer(r.get(k))) is not None}
            if not s:issues["no_numeric_fields"]+=1;continue
            games.add(g)
            if p:players.add(p)
            counts["numericRows"]+=1;metrics.update(s.keys())
            # Keep raw game types and team codes: no combination across unverified league/franchise identity.
            keys=[("team-season" if not p else "player-team-season",y,gt,t,p,pos),("team-history" if not p else "player-team-history",0,gt,t,p,pos)]
            calculate(keys,s)
            if d=="teamstats":calculate([("opponent-season",y,gt,v if t==h else h,"","")],s)
            yield (y,gt,g,t,p,pos,seq,r.get("box",""),r.get("pbp",""),*[s.get(k,"") for k in CONFIG[d]])
    write(out,"game-facts.csv.gz",["season","sourceGameType","gameId","teamId","playerId","position","positionSequence","boxSource","pbpSource",*CONFIG[d]],factrows())
    assert counts["numericRows"]>0 and metrics
    assert counts["rawRows"]==next(a["rows"] for a in m["assets"] if a["dataset"]==d)
    header=["scope","season","sourceGameType","teamId","playerId","position","metric"]
    write(out,"observed-totals.csv.gz",header+["observedTotal","sourceRowsWithMetric","coverageStatus"],((*k,v[0],v[1],STATUS) for k,v in sorted(totals.items())))
    def rate_rows():
        for k,(n,den,c) in sorted(rates.items()):
            if den<=0:continue
            counts["rateRows"]+=1
            yield (*k,(Decimal(n)/den).quantize(Decimal(".0001"),rounding=ROUND_HALF_UP),c,n,den,STATUS)
    write(out,"observed-rates.csv.gz",header+["value","matchedSourceRows","numerator","denominator","coverageStatus"],rate_rows())
    report={"dataset":d,"sourceRun":48923912823,"sourceArtifact":16595305021,"counts":dict(counts),"sourceStatTypes":dict(kinds),"gameFacts":sum(metrics.values()),"metricCounts":dict(metrics),"games":len(games),"playerIds":len(players),"totalRows":len(totals),"issues":dict(issues),"duplicatePrimaryKeys":len(repeated),"productionPromotionAllowed":False,"attribution":NOTICE,"policy":"Primary value rows only; every occurrence of a repeated primary key is excluded pending stint-level reconciliation; official/upper/lower records preserved in original archives, never summed together. Keep raw game type and team code separate; no cross-league career or canonical franchise rollup yet. Fielding stays position-specific and counts source stints, not unique appearances. Deduced values not official certification. Rates use matched inputs; no OPS from mismatched denominators. Missing fields remain missing."}
    (out/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("RETROSHEET_CALCULATED",json.dumps(report),flush=True)
if __name__=="__main__":main()
