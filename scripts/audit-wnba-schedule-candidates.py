#!/usr/bin/env python3
"""Audit unmatched WNBA games against separately published league schedule, without publishing."""
import collections,csv,datetime,hashlib,io,json,pathlib,re,urllib.request,subprocess,tempfile
ROOT=pathlib.Path("wnba-unified-staging")
OUT=pathlib.Path("wnba-schedule-audit")
BASE="https://github.com/sportsdataverse/sportsdataverse-data/releases/download/wnba_stats_schedules/"
def read(p):return json.loads(p.read_text())
def put(p,d):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(d,ensure_ascii=False,separators=(",",":"))+"\n")
def norm(s):return " ".join(re.sub(r"[^a-z0-9]+"," ",str(s).lower()).split())
def day(s):return datetime.date.fromisoformat(str(s)[:10])
def signature(teams):return tuple(sorted((norm(t[0]),int(t[1])) for t in teams))
def pair(teams):return tuple(sorted(norm(t[0]) for t in teams))
# Independently corroborated distinct consecutive-day games, not duplicate records.
DISTINCT={
"1020000051":{"neighbor":"espn:200614011","date":"2000-06-13","neighborDate":"2000-06-14","references":["https://www.basketball-reference.com/wnba/years/2000_games.html","https://wnba.acrossthetimeline.com/seasons/2000/games/regular/"]},
"1040100015":{"neighbor":"espn:210826006","date":"2001-08-27","neighborDate":"2001-08-26","references":["https://www.basketball-reference.com/wnba/playoffs/2001_games.html","https://www.wnba.com/playoffs/2001"]}}
# This game has independently corroborated final scores; only a team-level
# scoring identity is inconsistent. Player totals must reconcile independently.
TEAM_ONLY_REVIEW={"1029800096":{"date":"1998-07-26","scores":{"Washington Mystics":65,"Sacramento Monarchs":79},"references":["https://www.basketball-reference.com/wnba/boxscores/199807260WAS.html","https://wnba.acrossthetimeline.com/games/1029800096/","https://www.statmuse.com/wnba/game/7-26-1998-sac-at-was-8108"]}}
def main():
    totals=collections.Counter();coverage=[];sources=[];allids=set()
    for y in range(1997,2027):
        data=read(ROOT/"seasons"/f"{y}.json")
        url=BASE+f"wnba_schedule_{y}.rds"
        with urllib.request.urlopen(url,timeout=90) as f:raw=f.read(5_000_001)
        assert len(raw)<=5_000_000
        with tempfile.TemporaryDirectory() as tmp:
            src=pathlib.Path(tmp)/"schedule.rds";dst=pathlib.Path(tmp)/"schedule.csv"
            src.write_bytes(raw)
            subprocess.run(["Rscript","--vanilla","-e",'a<-commandArgs(TRUE); x<-readRDS(a[1]); write.csv(as.data.frame(x),a[2],row.names=FALSE,na="")',str(src),str(dst)],check=True,timeout=60)
            reader=csv.DictReader(io.StringIO(dst.read_text(encoding="utf-8-sig")))
        required=set("game_id season season_type game_date home_team_id home_team_name home_pts away_team_id away_team_name away_pts".split())
        assert required<=set(reader.fieldnames),(y,reader.fieldnames)
        schedule=collections.defaultdict(list);counts=collections.Counter()
        for r in reader:
            phase={"regular-season":"REG","playoffs":"POST"}.get(r["season_type"])
            if not phase:counts["otherPhaseRows"]+=1;continue
            assert int(r["season"])==y
            try:
                score=[int(r[k]) for k in ("home_pts","away_pts")]
                if min(score)<0 or score[0]==score[1]:raise ValueError("invalid final")
                d=day(r["game_date"])
            except (ValueError,TypeError):
                counts["nonFinalOrInvalidRows"]+=1;continue
            schedule[r["game_id"]].append({"date":str(d),"phase":phase,"homeId":r["home_team_id"],"awayId":r["away_team_id"],"home":r["home_team_name"],"away":r["away_team_name"],"homeScore":score[0],"awayScore":score[1],"raw":r})
        counts["scheduleGameIds"]=len(schedule)
        counts["duplicateScheduleIds"]=sum(len(v)!=1 for v in schedule.values())
        assert not allids.intersection(schedule);allids.update(schedule)
        old_by_pair=collections.defaultdict(list)
        linked=set()
        for g in data["existingSpine"]:
            t=g["espnTeams"];teams=[(t["home"],t["homeScore"]),(t["away"],t["awayScore"])]
            old_by_pair[pair(teams)].append((day(g["date"]),signature(teams),g["gameId"]))
            if g["wnbaStatsGameId"]:linked.add(str(g["wnbaStatsGameId"]))
        audited=[]
        for c in data["unmatchedCandidates"]:
            s=c["sourceGame"];sid=str(s["sourceGameId"]);rows=schedule.get(sid,[])
            reasons=[];matches=[];near=[]
            if len(rows)!=1:reasons.append("missing_or_ambiguous_schedule_id")
            if len(s["teams"])!=2:reasons.append("incomplete_team_box")
            if s["issues"]:reasons.append("source_statistical_issues")
            if not s["players"]:reasons.append("missing_player_box")
            if len(rows)==1 and len(s["teams"])==2:
                r=rows[0]
                try:
                    st=signature([(t["name"],t["stats"]["pts"]) for t in s["teams"].values()])
                    rt=signature([(r["home"],r["homeScore"]),(r["away"],r["awayScore"])])
                    if st!=rt or day(s["dateSource"])!=day(r["date"]) or s["phase"]!=r["phase"]:reasons.append("schedule_box_scope_or_score_conflict")
                    if str(r["homeId"]) not in s["teams"] or str(r["awayId"]) not in s["teams"]:reasons.append("schedule_team_id_conflict")
                    else:
                        for side,marker in (("home"," vs. "),("away"," @ ")):
                            if marker not in s["teams"][str(r[side+"Id"])]["matchup"]:reasons.append("schedule_home_away_conflict")
                    for d,sg,eid in old_by_pair[pair([(r["home"],r["homeScore"]),(r["away"],r["awayScore"])])]:
                        if abs((d-day(r["date"])).days)<=1:
                            near.append(eid)
                            if sg==rt:matches.append(eid)
                except (ValueError,TypeError,KeyError):reasons.append("unreadable_game_identity")
            distinct=None
            if sid in DISTINCT:
                d=DISTINCT[sid]
                if len(rows)==1 and near==[d["neighbor"]] and not matches and not reasons and rows[0]["date"]==d["date"]:
                    old=next(g for g in data["existingSpine"] if g["gameId"]==d["neighbor"])
                    assert str(day(old["date"]))==d["neighborDate"]
                    distinct={**d,"reviewedNearbyEspnGameIds":near[:]}
                    near=[]
                    counts["documentedDistinctGames"]+=1
            if near:reasons.append("possible_existing_spine_overlap")
            if c["identityStatus"]=="identity_review":reasons.append("prior_identity_review")
            team_review=None
            if sid in TEAM_ONLY_REVIEW and set(reasons)=={"source_statistical_issues"}:
                review=TEAM_ONLY_REVIEW[sid]
                assert len(rows)==1 and rows[0]["date"]==review["date"] and not near
                assert {t["name"]:t["stats"]["pts"] for t in s["teams"].values()}==review["scores"]
                assert s["issues"] and all(i["kind"]=="scoring_identity_conflict" and i.get("playerId") is None for i in s["issues"])
                for tid,t in s["teams"].items():
                    players=[p for p in s["players"] if str(p["teamId"])==str(tid)]
                    assert players and all(type(p["stats"].get("pts")) is int for p in players)
                    assert sum(p["stats"]["pts"] for p in players)==t["stats"]["pts"]
                    for p in players:
                        st=p["stats"]
                        if all(type(st.get(k)) is int for k in ("fgm","fg3m","ftm")):
                            assert st["pts"]==2*st["fgm"]+st["fg3m"]+st["ftm"]
                team_review={**review,"originalIssues":s["issues"],"policy":"All non-score fields on affected team rows withheld; original evidence retained."}
                reasons=[]
                counts["documentedTeamOnlyExceptions"]+=1
            status="schedule_corroborated_candidate" if not reasons else "review_required"
            counts[status]+=1
            for reason in set(reasons):counts[reason]+=1
            audited.append({"sourceGameId":sid,"status":status,"reasons":sorted(set(reasons)),"nearbyEspnGameIds":near,"nearbyExactScoreEspnGameIds":matches,"distinctGameEvidence":distinct,"teamOnlyReview":team_review,"schedule":rows,"productionPromotionAllowed":False})
        counts["unmatchedCandidates"]=len(audited)
        counts["scheduleOnlyIds"]=len(set(schedule)-linked-{str(c["sourceGame"]["sourceGameId"]) for c in data["unmatchedCandidates"]})
        assert counts["schedule_corroborated_candidate"]+counts["review_required"]==len(audited)
        source={"year":y,"url":url,"sha256":hashlib.sha256(raw).hexdigest()};sources.append(source)
        put(OUT/"seasons"/f"{y}.json",{"year":y,"source":source,"audit":audited,"scheduleOnlyIds":sorted(set(schedule)-linked-{str(c["sourceGame"]["sourceGameId"]) for c in data["unmatchedCandidates"]})})
        report={"year":y,**counts};coverage.append(report);totals.update(counts)
        print("WNBA_SCHEDULE_SEASON",json.dumps(report,sort_keys=True),flush=True)
    assert totals["documentedDistinctGames"]==len(DISTINCT)
    assert totals["documentedTeamOnlyExceptions"]==len(TEAM_ONLY_REVIEW)
    report={"schema":1,"coverage":coverage,"totals":dict(totals),"sources":sources,"productionPromotionAllowed":False,"policy":"Leaguegamefinder schedule corroborates game log identity but shares WNBA Stats upstream; not independent authentication. Possible ESPN overlap within one day and any scope or statistical issue block candidate status. Schedule-only IDs are gap candidates, not automatically new games."}
    put(OUT/"manifest.json",report)
    print("WNBA_SCHEDULE_AUDIT",json.dumps({"totals":dict(totals),"productionPromotionAllowed":False},sort_keys=True),flush=True)
if __name__=="__main__":main()
