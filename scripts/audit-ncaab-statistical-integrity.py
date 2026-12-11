#!/usr/bin/env python3
"""Full original NCAA gamebook integrity audit. No source data changed."""
import collections,json,pathlib,hashlib
ROOT=pathlib.Path("historical-data/ncaab-gamebook")
OUT=pathlib.Path("ncaab-integrity-audit")
FIELDS=("pts","reb","oreb","dreb","ast","stl","blk","tov","pf","fgm","fga","fg3m","fg3a","ftm","fta")
SHOOTING=("fgm","fga","fg3m","fg3a","ftm","fta")
REBOUND=("reb","oreb","dreb")
def put(p,v):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(v,ensure_ascii=False,separators=(",",":"))+"\n")
def intstat(v):return type(v) is int and v>=0
def reasons(s):
    out=set()
    for k in FIELDS:
        if s.get(k) is not None and not intstat(s[k]):out.add("invalid_"+k)
    if all(intstat(s.get(k)) for k in ("pts","fgm","fg3m","ftm")) and s["pts"]!=2*s["fgm"]+s["fg3m"]+s["ftm"]:out.add("scoring_identity")
    if all(intstat(s.get(k)) for k in REBOUND) and s["reb"]!=s["oreb"]+s["dreb"]:out.add("rebound_identity")
    for m,a in (("fgm","fga"),("fg3m","fg3a"),("ftm","fta"),("fg3m","fgm"),("fg3a","fga")):
        if intstat(s.get(m)) and intstat(s.get(a)) and s[m]>s[a]:out.add("shooting_bounds")
    return sorted(out)
def main():
    m=json.loads((ROOT/"manifest.json").read_text());total=collections.Counter();seasons=[];seen_games=set();source=[]
    for b in m["coverage"]:
        y=b["year"];c=collections.Counter();metric_observed=collections.Counter();metric_null=collections.Counter();row_reasons=collections.Counter();game_reasons=collections.Counter();review=[];isolated=[]
        for p in sorted((ROOT/"seasons"/str(y)).glob("????-??.json")):
            raw=p.read_bytes();source.append({"path":str(p),"sha256":hashlib.sha256(raw).hexdigest()})
            for g in json.loads(raw)["games"]:
                gid=g["id"];assert gid not in seen_games;seen_games.add(gid);c["games"]+=1
                h,a=g["homeId"],g["awayId"];box=g["players"];c["playerRows"]+=len(box)
                critical=set();row_issues=[];ids=set();score=collections.Counter()
                if not box:critical.add("missing_player_box")
                for row in box:
                    s=row["stats"];pid=row.get("id");tid=row.get("teamId")
                    if not pid or pid in ids or tid not in (h,a):critical.add("player_identity_conflict")
                    ids.add(pid)
                    if intstat(s.get("pts")):score[tid]+=s["pts"]
                    else:critical.add("missing_or_invalid_points")
                    for k in FIELDS:
                        if s.get(k) is None:metric_null[k]+=1
                        else:metric_observed[k]+=1
                    issues=reasons(s)
                    if issues:
                        row_reasons.update(issues);row_issues.append({"playerId":pid,"teamId":tid,"issues":issues,"sourceStats":s})
                        if "scoring_identity" in issues:critical.add("scoring_identity")
                if box and (score[h],score[a])!=(g["homeScore"],g["awayScore"]):critical.add("team_score_conflict")
                if critical:
                    c["wholeGameReview"]+=1
                    game_reasons.update(critical)
                    review.append({"gameId":gid,"date":g["date"],"phase":g["phase"],"homeId":h,"awayId":a,"finalScores":[g["homeScore"],g["awayScore"]],"observedPlayerPointSums":[score[h],score[a]],"issues":sorted(critical),"playerRows":len(box),"rowIssues":row_issues})
                elif row_issues:
                    c["fieldIsolationCandidateGames"]+=1;c["fieldIsolationCandidateRows"]+=len(row_issues)
                    isolated.append({"gameId":gid,"date":g["date"],"rows":row_issues,"policy":"Candidate only: preserve original observations; mask only implicated groups after review."})
                else:c["noDetectedIdentityConflicts"]+=1
        assert c["games"]==b["games"] and c["playerRows"]==b["playerRows"],(y,c,b)
        assert c["games"]==c["wholeGameReview"]+c["fieldIsolationCandidateGames"]+c["noDetectedIdentityConflicts"]
        assert all(metric_observed[k]+metric_null[k]==c["playerRows"] for k in FIELDS)
        for k,v in row_reasons.items():c["rowIssue:"+k]=v
        for k,v in game_reasons.items():c["gameIssue:"+k]=v
        total.update(c)
        report={"year":y,"counts":dict(c),"observedFieldCounts":dict(metric_observed),"missingFieldCounts":dict(metric_null)}
        seasons.append(report)
        put(OUT/"whole-game-review"/f"{y}.json",review)
        put(OUT/"field-review"/f"{y}.json",isolated)
        print("NCAAB_INTEGRITY_YEAR",json.dumps(report,sort_keys=True),flush=True)
    assert total["games"]==m["games"] and total["playerRows"]==m["playerRows"]
    report={"schema":1,"totals":dict(total),"seasons":seasons,"sourceFiles":source,"productionPromotionAllowed":False,"policy":"Audit only. Score/identity failures remain whole-game review candidates. Other inconsistent values remain field-review candidates, not automatic corrections. No missing values filled, no original observations modified, no official completeness claim. No supplemental data mixed into this audit."}
    put(OUT/"manifest.json",report)
    print("NCAAB_INTEGRITY_TOTALS",json.dumps(dict(total),sort_keys=True),flush=True)
if __name__=="__main__":main()
