#!/usr/bin/env python3
"""Staged WNBA game-level box-score selection; never mix provider player IDs."""
import collections,json,pathlib,hashlib,datetime,re
SRC=pathlib.Path("wnba-early-gamebooks")
REC=pathlib.Path("wnba-early-reconciliation")
ESPN=pathlib.Path("historical-data/wnba-gamebook")
OUT=pathlib.Path("wnba-unified-staging")
BATCHES=[(1997,2001,""),(2002,2008,"supplemental-2002-2008"),(2009,2026,"supplemental-2009-2026")]
# Reviewed game-specific score corrections; original ESPN values retained.
CORRECTIONS={
"220708005":{"year":2002,"date":"2002-07-08","sourceId":"1020200133","home":"Indiana Fever","away":"Cleveland Rockers","original":[68,59],"corrected":[68,57],"references":["https://basketball.realgm.com/wnba/boxscore/2002-07-08/Cleveland-at-Indiana/145947","https://www.basketball-reference.com/wnba/years/2002-schedule.html"]},
"250811017":{"year":2005,"date":"2005-08-11","sourceId":"1020500177","home":"San Antonio Silver Stars","away":"Indiana Fever","original":[48,57],"corrected":[50,57],"references":["https://herhoopstats.com/stats/wnba/box_score/2005/08/11/indiana-fever-vs-san-antonio-silver-stars/","https://www.basketball-reference.com/wnba/years/2005-schedule.html"]},
"260728019":{"year":2006,"date":"2006-07-28","sourceId":"1020600182","home":"Chicago Sky","away":"Minnesota Lynx","original":[83,65],"corrected":[79,65],"references":["https://www.basketball-reference.com/wnba/years/2006-schedule.html","https://www.statmuse.com/wnba/game/7-28-2006-min-at-chi-5604"]}}
def day(v):
    s=str(v).strip()
    for fmt in ("%Y-%m-%d","%b %d, %Y","%B %d, %Y","%m/%d/%Y"):
        try:return datetime.datetime.strptime(s,fmt).date().isoformat()
        except ValueError:pass
    return datetime.date.fromisoformat(s[:10]).isoformat()
def norm(v):return " ".join(re.sub(r"[^a-z0-9]+"," ",str(v).lower()).split())
def read(p):return json.loads(p.read_text())
def put(p,d):
    p.parent.mkdir(parents=True,exist_ok=True)
    raw=(json.dumps(d,ensure_ascii=False,separators=(",",":"))+"\n").encode()
    p.write_bytes(raw)
    return hashlib.sha256(raw).hexdigest()
def espn_valid(g):
    players=g.get("players",[])
    teams={str(g["homeId"]):g["homeScore"],str(g["awayId"]):g["awayScore"]}
    if len(teams)!=2 or not players:return False
    keys=[(str(p.get("teamId")),str(p.get("id"))) for p in players]
    if len(set(keys))!=len(keys) or any(t not in teams or p in ("None","") for t,p in keys):return False
    for t,score in teams.items():
        rows=[p["stats"] for p in players if str(p["teamId"])==t]
        if not rows or not isinstance(score,int) or any(not isinstance(r.get("pts"),int) or r["pts"]<0 for r in rows):return False
        if sum(r["pts"] for r in rows)!=score:return False
        for r in rows:
            if all(isinstance(r.get(k),int) for k in ("fgm","fg3m","ftm")) and r["pts"]!=2*r["fgm"]+r["fg3m"]+r["ftm"]:return False
    return True
def source_valid(g):
    return not g["issues"] and len(g["teams"])==2 and bool(g["players"])
def main():
    totals=collections.Counter();coverage=[];seen=set();all_old=set();all_new=set()
    for first,last,sub in BATCHES:
        source=SRC/sub;rec=REC/sub
        matches=read(rec/"game-matches.json")
        index={str(x["sourceGameId"]):x for x in read(rec/"game-index.json")}
        exact={str(m["espnGameId"]):str(m["wnbaStatsGameId"]) for m in matches if m["status"]=="exact_date_names_phase_score_match"}
        assert len(set(exact.values()))==len(exact)
        for y in range(first,last+1):
            sp=source/"seasons"/f"{y}.json"
            new={str(g["sourceGameId"]):g for g in read(sp)["games"]} if sp.exists() else {}
            old={}
            for p in sorted((ESPN/"seasons"/str(y)).glob("*.json")):
                if p.stem=="index":continue
                for g in read(p)["games"]:
                    k=str(g["id"]);assert k not in old;old[k]=g
            assert not (all_old&old.keys() or all_new&new.keys())
            all_old.update(old);all_new.update(new)
            counts=collections.Counter();rows=[];candidates=[];used=set()
            for eid,g in old.items():
                sid=exact.get(eid);correction=CORRECTIONS.get(eid)
                if correction:
                    assert y==correction["year"] and day(g["date"])==correction["date"] and g["phase"]=="REG"
                    assert [g["home"],g["away"]]==[correction["home"],correction["away"]]
                    assert [g["homeScore"],g["awayScore"]]==correction["original"] and sid is None
                    sid=correction["sourceId"];candidate=new[sid]
                    assert sid not in exact.values() and source_valid(candidate)
                    assert day(candidate["dateSource"])==correction["date"] and candidate["phase"]=="REG"
                    for side,marker,score in zip(("home","away"),(" vs. "," @ "),correction["corrected"]):
                        matching=[t for t in candidate["teams"].values() if norm(t["name"])==norm(correction[side])]
                        assert len(matching)==1 and marker in matching[0]["matchup"] and matching[0]["stats"]["pts"]==score
                    g={**g,"homeScore":correction["corrected"][0],"awayScore":correction["corrected"][1]}
                    counts["documentedScoreCorrections"]+=1
                    print("WNBA_SCORE_CORRECTION",eid,json.dumps(correction,sort_keys=True),flush=True)
                s=new.get(sid)
                if sid is not None:assert s is not None and sid not in used;used.add(sid)
                canonical="espn:"+eid
                assert canonical not in seen;seen.add(canonical)
                selection="wnba_stats" if s is not None and source_valid(s) else "espn" if espn_valid(g) else None
                counts["existingGames"]+=1
                counts["exactMatches"]+=s is not None and not correction
                counts["sourceSelected" if selection=="wnba_stats" else "espnSelected" if selection=="espn" else "noValidatedPlayerBox"]+=1
                if s is not None and not s["players"] and selection=="espn":counts["emptySourcePlayerBoxRecovered"]+=1
                if s is not None and s["issues"] and selection=="espn":counts["sourceIssueFallback"]+=1
                chosen=s["players"] if selection=="wnba_stats" else g["players"] if selection=="espn" else []
                counts["selectedPlayerRows"]+=len(chosen)
                rows.append({"gameId":canonical,"year":y,"date":g["date"],"phase":g["phase"],"espnGameId":eid,"wnbaStatsGameId":sid,"playerProvider":selection,"playerIdNamespace":selection,"players":chosen,"espnTeams":{"homeId":g["homeId"],"awayId":g["awayId"],"home":g["home"],"away":g["away"],"homeScore":g["homeScore"],"awayScore":g["awayScore"]},"espnTeamStats":g.get("teamStats"),"wnbaStatsTeams":s["teams"] if s else None,"sourceIssues":s["issues"] if s else [],"scoreCorrection":{**correction,"originalEspnScores":correction["original"]} if correction else None,"productionPromotionAllowed":False})
            for sid,s in new.items():
                if sid in used:continue
                ix=index[sid]
                counts["unmatchedSourceGames"]+=1
                counts["unmatchedSourceStatChecksPassed"]+=source_valid(s)
                candidates.append({"gameId":"wnba_stats:"+sid,"year":y,"identityStatus":ix["status"],"sourceGame":s,"productionPromotionAllowed":False})
            assert len(rows)==len(old) and len(candidates)+len(used)==len(new)
            assert counts["sourceSelected"]+counts["espnSelected"]+counts["noValidatedPlayerBox"]==len(old)
            report={"year":y,**counts,"sourceGames":len(new),"seasonFileSha256":put(OUT/"seasons"/f"{y}.json",{"year":y,"existingSpine":rows,"unmatchedCandidates":candidates})}
            totals.update(counts);coverage.append(report)
            print("WNBA_STAGE_SEASON",json.dumps(report,sort_keys=True),flush=True)
    assert len(coverage)==30 and len(seen)==len(all_old)
    assert totals["documentedScoreCorrections"]==len(CORRECTIONS)
    report={"schema":1,"coverage":coverage,"totals":dict(totals),"sourceGames":len(all_new),"existingGames":len(all_old),"productionPromotionAllowed":False,"policy":"One selected player provider per existing game. Unmatched source games remain candidates. Provider player IDs are not interchangeable; career aggregation requires a validated crosswalk. Statistical checks do not guarantee all metrics or participants. ESPN and WNBA Stats team rows remain separate. Explicit reviewed score corrections retain original scores, corroborating references and source IDs; corrected matches counted separately."}
    put(OUT/"manifest.json",report)
    print("WNBA_STAGE_TOTAL",json.dumps({k:v for k,v in report.items() if k!="coverage"},sort_keys=True),flush=True)
if __name__=="__main__":main()
