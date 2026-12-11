#!/usr/bin/env python3
"""Normalize 19th-century Retrosheet EBN records into coverage-bounded gamebooks."""
import collections, json, pathlib
SRC=pathlib.Path("national-association-acquisition")
OUT=pathlib.Path("national-association-normalized")
# Mapping verified against Chadwick cwlib/box.c EBN parser.
SCHEMAS={
 "bline": ("batting", "b_lp b_seq b_ab b_r b_h b_d b_t b_hr b_rbi b_sh b_sf b_hbp b_w b_iw b_k b_sb b_cs b_gdp b_xi".split()),
 "pline": ("pitching", "p_seq p_ipouts p_noout p_bfp p_h p_d p_t p_hr p_r p_er p_w p_iw p_k p_hbp p_wp p_bk p_sh p_sf".split()),
 "dline": ("fielding", "d_seq d_pos d_ifouts d_po d_a d_e d_dp d_tp d_pb".split()),
}
def num(s):
    if s in ("","-1"):return None
    n=int(s)
    if n<0:raise ValueError(("unexpected negative",s))
    return n
def write(path,data):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(data,separators=(",",":"),ensure_ascii=False)+"\n",encoding="utf-8")
def strict_sum(rows,k):
    vals=[r["stats"].get(k) for r in rows]
    return sum(vals) if vals and all(v is not None for v in vals) else None
def main():
    source=json.loads((SRC/"manifest.json").read_text())
    manifest={"league":"NA","source":source["source"],"attribution":source["attribution"],"coverage":[],"policy":"Source-observed EBN values, not official certification. Unknowns are null; no inferred zeros. Batting run reconciliation is reported, not silently repaired. Source team totals separate from player rows."}
    for yr in source["seasons"]:
        y=yr["year"]
        assert yr["exactIdMatches"]==yr["spineGames"]==yr["sourceGames"] and not yr["identityConflicts"]
        data=json.loads((SRC/f"{y}-records.json").read_text())
        months=collections.defaultdict(list); counts=collections.Counter(); discrepancies=[]; metric_coverage=collections.Counter()
        for g in data["games"]:
            assert g["identity"]=="exact_id_match"
            sp=g["spine"]; teams=[sp["away"],sp["home"]]
            obj={"id":g["id"],**sp,"league":"NA","phase":"regular","source":"Retrosheet EBN","sourceStatType":"observed","batting":[],"pitching":[],"fielding":[],"teamSourceRows":[]}
            names={(r[1],r[3]):r[2] for r in g["rows"] if r[0]=="start" and len(r)>=6}
            seen=set()
            for r in g["rows"]:
                if r[0]!="stat":continue
                typ=r[1]
                if typ not in SCHEMAS:
                    obj["teamSourceRows"].append(r)
                    continue
                category,fields=SCHEMAS[typ]
                assert len(r)==4+len(fields),(g["id"],typ,len(r),len(fields))
                pid,side=r[2],r[3]
                assert side in ("0","1") and pid
                stats=dict(zip(fields,map(num,r[4:])))
                identity=(typ,pid,side,tuple(stats[k] for k in fields[:2 if typ!="pline" else 1]))
                assert identity not in seen,(g["id"],identity)
                seen.add(identity)
                obj[category].append({"playerId":pid,"teamId":teams[int(side)],"name":names.get((pid,side)),"stats":stats})
                counts[category]+=1
                for k,v in stats.items():
                    if v is not None:metric_coverage[k]+=1
            assert all(obj[k] for k in ("batting","pitching","fielding"))
            for i,team in enumerate(teams):
                runs=strict_sum([r for r in obj["batting"] if r["teamId"]==team],"b_r")
                expected=sp["awayScore" if i==0 else "homeScore"]
                if runs!=expected:discrepancies.append({"id":g["id"],"team":team,"playerRuns":runs,"gameRuns":expected})
            obj["scoreReconciled"]=not any(x["id"]==g["id"] for x in discrepancies)
            months[sp["date"][:7]].append(obj)
        for m,games in sorted(months.items()):
            write(OUT/"seasons"/str(y)/(m+".json"),{"year":y,"month":m,"games":sorted(games,key=lambda x:x["id"]),"attribution":source["attribution"]})
        report={"year":y,"games":sum(map(len,months.values())),"rows":dict(counts),"metricNonNullRows":dict(metric_coverage),"scoreConflicts":discrepancies,"sourceSha256":yr["sha256"],"months":sorted(months)}
        write(OUT/"seasons"/str(y)/"index.json",report)
        manifest["coverage"].append(report)
        print(json.dumps({"year":y,"games":report["games"],"rows":report["rows"],"scoreConflicts":len(discrepancies),"metricNonNullRows":report["metricNonNullRows"]}),flush=True)
    assert sum(r["games"] for r in manifest["coverage"])==537
    assert sum(r["rows"]["batting"] for r in manifest["coverage"])==9710
    assert sum(r["rows"]["pitching"] for r in manifest["coverage"])==1160
    assert sum(r["rows"]["fielding"] for r in manifest["coverage"])==10298
    write(OUT/"manifest.json",manifest)
if __name__=="__main__":main()
