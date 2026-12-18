#!/usr/bin/env python3
"""Catalog played game identities independently of box-score eligibility."""
import json,pathlib,collections
ROOT=pathlib.Path("wnba-expanded-staging")
AUDIT=pathlib.Path("wnba-schedule-audit")
OUT=pathlib.Path("wnba-game-identity-catalog")
# Evidence documents both variants. No statistical fields are synthesized.
EVIDENCE={
"1029700019":{"date":"1997-07-02","home":"New York Liberty","away":"Houston Comets","scores":[[70,67],[72,67]],"preferredReportedScore":[70,67],"references":["https://www.washingtonpost.com/archive/sports/1997/07/03/lobo-new-york-remain-perfect/cbff2acf-aa1b-46d6-bcea-600bbfe58f9d/","https://liberty.wnba.com/new-york-liberty-1997-season","https://wnba.acrossthetimeline.com/games/1029700019/"]},
"1029700070":{"date":"1997-08-02","home":"New York Liberty","away":"Phoenix Mercury","scores":[[78,70],[80,70]],"preferredReportedScore":[78,70],"references":["https://liberty.wnba.com/new-york-liberty-1997-season","https://wnba.acrossthetimeline.com/games/1029700070/"]},
"1029800015":{"date":"1998-06-18","home":"Houston Comets","away":"Cleveland Rockers","scores":[[87,73],[87,69]],"preferredReportedScore":[87,73],"references":["https://www.washingtonpost.com/archive/sports/1998/06/19/mapp-points-way-for-sting-in-71-67-victory/8c9d6f82-935d-4d84-abed-4541be9b033c/","https://basketball.realgm.com/wnba/boxscore/1998-06-18/Cleveland-at-Houston/144924"]},
"1020000131":{"date":"2000-07-06","home":"Phoenix Mercury","away":"Detroit Shock","scores":[[81,69],[83,69]],"preferredReportedScore":None,"references":["https://wnba.acrossthetimeline.com/games/1020000131/","https://www.basketball-reference.com/wnba/boxscores/pbp/200007060PHO.html","https://basketball.realgm.com/wnba/boxscore/2000-07-06/Detroit-at-Phoenix/145401"]}
}
def read(p):return json.loads(p.read_text())
def put(p,v):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(v,ensure_ascii=False,separators=(",",":"))+"\n")
def main():
    ids=set();keys=set();totals=collections.Counter();rows_by_year=[]
    for y in range(1997,2027):
        data=read(ROOT/"seasons"/f"{y}.json")
        audit={str(a["sourceGameId"]):a for a in read(AUDIT/"seasons"/f"{y}.json")["audit"]}
        rows=[]
        def add(row):
            gid=row["gameId"];assert gid not in ids;ids.add(gid)
            key=(row["date"][:10],row["phase"],row["home"],row["away"])
            # Same-day rematches are not automatically duplicates; report them.
            if key in keys:totals["sameDayIdentityReview"]+=1
            keys.add(key);rows.append(row);totals[row["phase"]]+=1
        for r in data["games"]:
            g=r["game"];phase=g["phase"]
            t=g["espnTeams"] if r["kind"]=="existing_spine" else r["scheduleEvidence"]
            add({"gameId":r["gameId"],"date":g.get("date",t.get("date",g.get("dateSource"))),"phase":phase,"home":t["home"],"away":t["away"],"homeScore":t["homeScore"],"awayScore":t["awayScore"],"winner":t["home"] if t["homeScore"]>t["awayScore"] else t["away"],"identityStatus":"staged","boxScoreStatus":"selected" if g["players"] else "missing","countsInStatisticalArchive":True})
            totals["stagedGames"]+=1
        for r in data["deferredCandidates"]:
            g=r["sourceGame"];sid=str(g["sourceGameId"])
            if sid not in EVIDENCE:totals["otherDeferredCandidates"]+=1;continue
            a=audit[sid];ev=EVIDENCE[sid]
            assert a["reasons"]==["source_statistical_issues"] and not a["nearbyEspnGameIds"] and len(a["schedule"])==1
            t=a["schedule"][0];assert (t["date"],t["home"],t["away"])==(ev["date"],ev["home"],ev["away"])
            assert [t["homeScore"],t["awayScore"]] in ev["scores"]
            assert all(h>a for h,a in ev["scores"])
            add({"gameId":"wnba_stats:"+sid,"date":ev["date"],"phase":g["phase"],"home":ev["home"],"away":ev["away"],"homeScore":None,"awayScore":None,"winner":ev["home"],"reportedScoreVariants":ev["scores"],"preferredReportedScore":ev["preferredReportedScore"],"references":ev["references"],"identityStatus":"corroborated_result_score_disputed","boxScoreStatus":"withheld","countsInStatisticalArchive":False})
            totals["identityOnlyGames"]+=1
        rows_by_year.append({"year":y,"games":len(rows)})
        put(OUT/"seasons"/f"{y}.json",{"year":y,"games":rows,"productionPromotionAllowed":False})
    totals["catalogGames"]=len(ids);totals["leagueGameIdentities"]=totals["REG"]+totals["POST"]
    assert totals["catalogGames"]==totals["stagedGames"]+totals["identityOnlyGames"]
    report={"schema":1,"totals":dict(totals),"coverage":rows_by_year,"productionPromotionAllowed":False,"policy":"Game identity and winner corroboration only for disputed scores. Null exact scores and withheld player boxes excluded from statistical aggregation. Preferred reported score is evidence, not a resolved final score. Count matching does not prove universe completeness."}
    put(OUT/"manifest.json",report)
    print("WNBA_GAME_IDENTITY_CATALOG",json.dumps({k:v for k,v in report.items() if k!="coverage"},sort_keys=True),flush=True)
if __name__=="__main__":main()
