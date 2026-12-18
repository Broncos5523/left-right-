#!/usr/bin/env python3
"""Normalize 19th-century Retrosheet EBN records into coverage-bounded gamebooks."""
import argparse, collections, json, pathlib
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

def documentary_fields(game, season):
    """Extract documented lineups/scoring/officials, retaining exact source lines.

    An EBN `event,dpline` is a double-play participant list, not play-by-play.
    Source metadata and unparsed team rows are retained without guessed meanings.
    """
    sp=game["spine"]; teams=[sp["away"],sp["home"]]
    def evidence(index):
        line=game.get("sourceLines",[])
        locator=("#L"+str(line[index])) if len(line)==len(game["rows"]) else "#record="+str(index+1)
        return {"sourceUrl":season["sourceUrl"]+locator,"sourceSha256":season["sha256"],
                "member":game["member"],"sourceGameId":game["id"]}
    result={"startingLineups":[],"inningScoring":[],"officials":[],"historicalNotes":[],
            "sourceMetadata":[],"teamStats":[],"documentaryConflicts":[]}
    lineups=collections.defaultdict(list)
    for index,row in enumerate(game["rows"]):
        if row[0]=="start":
            if len(row)!=6 or row[3] not in ("0","1"):
                raise ValueError((game["id"],"invalid starting lineup",row))
            entry={"playerId":row[1],"teamId":teams[int(row[3])],"name":row[2],
                   "battingOrder":num(row[4]),"fieldingPosition":num(row[5]),"evidence":evidence(index)}
            result["startingLineups"].append(entry);lineups[row[3]].append(entry)
        elif row[0]=="line":
            if len(row)<3 or row[1] not in ("0","1"):
                raise ValueError((game["id"],"invalid inning line",row))
            runs=[num(x) for x in row[2:]]
            expected=sp["awayScore" if row[1]=="0" else "homeScore"]
            reconciled=all(x is not None for x in runs) and sum(runs)==expected
            result["inningScoring"].append({"teamId":teams[int(row[1])],"runs":runs,
                                           "finalScoreReconciled":reconciled,"evidence":evidence(index)})
            if not reconciled:
                result["documentaryConflicts"].append({"kind":"inning_score","teamId":teams[int(row[1])],
                                                       "sourceRuns":runs,"scheduleScore":expected})
        elif row[0]=="info" and len(row)>=3:
            result["sourceMetadata"].append({"key":row[1],"value":row[2],"evidence":evidence(index)})
            if row[1].startswith("ump") and row[2] not in ("","(none)","unknown"):
                result["officials"].append({"role":row[1],"sourceOfficialId":row[2],"evidence":evidence(index)})
        elif row[0]=="com":
            result["historicalNotes"].append({"text":",".join(row[1:]),"evidence":evidence(index)})
        elif row[:2]==["stat","tline"]:
            if len(row)!=7 or row[2] not in ("0","1"):
                raise ValueError((game["id"],"invalid team tline",row))
            # Chadwick cwlib/box.c: lob, er, dp, tp in that order.
            result["teamStats"].append({"teamId":teams[int(row[2])],"category":"team_summary",
                                        "stats":dict(zip(("t_lob","t_er","t_dp","t_tp"),map(num,row[3:]))),
                                        "evidence":evidence(index)})
    full_lineups=all(len(lineups[s])==9 and {x["battingOrder"] for x in lineups[s]}==set(range(1,10))
                     and len({x["playerId"] for x in lineups[s]})==9 for s in ("0","1"))
    result["coverage"]={"result":"source_matched","playerBox":"partial","teamBox":"partial" if result["teamStats"] else "missing",
                        "lineup":"complete" if full_lineups else "partial" if result["startingLineups"] else "missing",
                        "inningScoring":"both_teams" if len(result["inningScoring"])==2 else "partial",
                        "playByPlay":"missing"}
    return result

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input",type=pathlib.Path,default=SRC)
    parser.add_argument("--output",type=pathlib.Path,default=OUT)
    args=parser.parse_args();src,out=args.input,args.output
    source=json.loads((src/"manifest.json").read_text())
    manifest={"league":"NA","source":source["source"],"attribution":source["attribution"],"coverage":[],"policy":"Source-observed EBN values, not official certification. Unknowns are null; no inferred zeros. Batting run reconciliation is reported, not silently repaired. Source team totals separate from player rows."}
    for yr in source["seasons"]:
        y=yr["year"]
        assert yr["exactIdMatches"]==yr["spineGames"]==yr["sourceGames"] and not yr["identityConflicts"]
        data=json.loads((src/f"{y}-records.json").read_text())
        months=collections.defaultdict(list); counts=collections.Counter(); discrepancies=[]; metric_coverage=collections.Counter();documentary=collections.Counter()
        for g in data["games"]:
            assert g["identity"]=="exact_id_match"
            sp=g["spine"]; teams=[sp["away"],sp["home"]]
            obj={"id":g["id"],**sp,"league":"NA","phase":"regular","source":"Retrosheet EBN","sourceStatType":"observed","batting":[],"pitching":[],"fielding":[],"teamSourceRows":[]}
            obj.update(documentary_fields(g,yr))
            obj["sourceSha256"]=yr["sha256"]
            obj["sourceUrl"]=yr["sourceUrl"]
            for key in ("startingLineups","inningScoring","officials","historicalNotes","teamStats","documentaryConflicts"):
                documentary[key]+=len(obj[key])
            documentary["gamesWithCompleteStartingLineups"]+=obj["coverage"]["lineup"]=="complete"
            names={(r[1],r[3]):r[2] for r in g["rows"] if r[0]=="start" and len(r)>=6}
            seen=set()
            for row_index,r in enumerate(g["rows"]):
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
                source_lines=g.get("sourceLines",[])
                locator=("#L"+str(source_lines[row_index])) if len(source_lines)==len(g["rows"]) else "#record="+str(row_index+1)
                obj[category].append({"playerId":pid,"teamId":teams[int(side)],"name":names.get((pid,side)),"stats":stats,
                                      "evidence":{"sourceUrl":yr["sourceUrl"]+locator,"sourceSha256":yr["sha256"],"member":g["member"],"sourceGameId":g["id"]}})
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
            write(out/"seasons"/str(y)/(m+".json"),{"year":y,"month":m,"games":sorted(games,key=lambda x:x["id"]),"attribution":source["attribution"]})
        report={"year":y,"games":sum(map(len,months.values())),"rows":dict(counts),"metricNonNullRows":dict(metric_coverage),"documentaryRows":dict(documentary),"scoreConflicts":discrepancies,"sourceSha256":yr["sha256"],"months":sorted(months)}
        write(out/"seasons"/str(y)/"index.json",report)
        manifest["coverage"].append(report)
        print(json.dumps({"year":y,"games":report["games"],"rows":report["rows"],"scoreConflicts":len(discrepancies),"metricNonNullRows":report["metricNonNullRows"]}),flush=True)
    assert sum(r["games"] for r in manifest["coverage"])==537
    assert sum(r["rows"]["batting"] for r in manifest["coverage"])==9710
    assert sum(r["rows"]["pitching"] for r in manifest["coverage"])==1160
    assert sum(r["rows"]["fielding"] for r in manifest["coverage"])==10298
    manifest["schema"]=2
    manifest["sourceTerms"]=source.get("sourceTerms","https://www.retrosheet.org/notice.txt")
    manifest["limitations"]=["Starting lineups, inning scores and officials are independent coverage dimensions.",
                              "Player and team box-score coverage remains partial; null statistics are not zeros.",
                              "Raw team batting/fielding source rows remain unparsed until their extended schema is independently documented.",
                              "Double-play participant event rows do not constitute play-by-play.",
                              "Source-observed data and source conflicts require database reconciliation before official record use."]
    write(out/"manifest.json",manifest)
if __name__=="__main__":main()
