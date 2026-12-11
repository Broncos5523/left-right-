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
# Published box-score replacement for the inaugural Sacramento/Utah game.
# Source minutes retained to the second; integer minutes are explicitly rounded.
RECOVERY_ID="1029700003"
RECOVERY_REFS=["https://wnba.acrossthetimeline.com/games/1029700003/","https://aces.wnba.com/aces-history-notable-dates-and-transactions","https://www.basketball-reference.com/wnba/boxscores/199706210UTA.html","https://www.wnba.com/player/100020"]
# name, time, FGM,FGA,3PM,3PA,FTM,FTA,OREB,DREB,REB,AST,STL,BLK,TOV,PF,PTS,plus_minus
RECOVERY_ROWS={
"1611661318":[
("Chantel Tremitiere","37:48",[2,7,0,1,3,6,1,2,3,4,0,0,2,2,7,8]),
("Ruthie Bolton","35:25",[5,17,2,8,6,8,3,8,11,2,6,0,5,5,18,11]),
("Bridgette Gordon","32:38",[3,7,0,0,6,8,2,1,3,3,3,0,6,4,12,7]),
("Judy Mosley-McAfee","31:53",[5,7,0,0,0,0,5,2,7,0,1,0,3,3,10,8]),
("Pamela McGee","18:00",[2,6,0,0,2,4,1,2,3,1,1,0,2,6,6,6]),
("Mikiko Hagiwara","16:32",[1,4,1,2,0,0,0,0,0,0,0,0,0,2,3,16]),
("Tajama Abraham","14:23",[1,7,0,0,2,2,5,3,8,0,0,0,3,2,4,-3]),
("Corissa Yasen","6:52",[1,3,0,0,2,2,0,0,0,0,1,1,0,0,4,0]),
("Denique Graves","3:22",[1,3,0,0,0,0,1,2,3,0,0,2,0,0,2,7]),
("Latasha Byears","3:07",[2,2,0,0,0,0,1,1,2,0,0,0,2,3,4,0])],
"1611661319":[
("Tammi Reiss","38:56",[5,14,2,7,2,2,5,2,7,2,1,0,4,3,14,-10]),
("Wendy Palmer","30:15",[2,8,0,0,6,8,2,5,7,0,0,0,2,4,10,-7]),
("Lady Grooms","30:12",[3,11,0,1,0,0,2,2,4,6,1,0,3,4,6,-12]),
("Karen Booker","21:07",[2,4,0,0,2,6,4,1,5,0,1,0,5,3,6,-14]),
("Deborah Carter","15:40",[4,5,0,0,0,0,0,0,0,0,0,0,1,3,8,-5]),
("Elena Baranova","26:21",[3,10,0,0,1,2,3,4,7,2,1,5,2,3,7,-8]),
("Dena Head","17:49",[1,5,0,3,1,1,0,1,1,1,2,0,1,2,3,0]),
("Kim Williams","15:16",[2,9,0,1,2,2,0,3,3,0,1,0,3,6,6,-5]),
("Jessie Hicks","4:24",[0,0,0,0,0,0,0,1,1,0,0,0,0,0,0,1])]}
ALIASES={"Pamela McGee":["Pam McGee"],"Ruthie Bolton":["Ruthie Bolton-Holifield"],"Judy Mosley-McAfee":["Judy Mosley","Judy Mosley McAfee"],"Tajama Abraham":["Tajama Abraham-Ngongba","Tajama Ngongba"],"Wendy Palmer":["Wendy Palmer-Daniel"]}
def namekey(s):
    import unicodedata
    return "".join(c for c in unicodedata.normalize("NFKD",str(s).casefold()) if c.isalnum())
def recover_inaugural(s,rows):
    assert s["sourceGameId"]==RECOVERY_ID and len(rows)==1
    assert rows[0]["date"]=="1997-06-21" and rows[0]["homeScore"]==60 and rows[0]["awayScore"]==70
    assert set(s["teams"])==set(RECOVERY_ROWS)
    fields="fgm fga fg3m fg3a ftm fta oreb dreb reb ast stl blk tov pf pts plus_minus".split()
    recovered=[];unresolved=[]
    for tid,items in RECOVERY_ROWS.items():
        secsum=0
        for name,clock,values in items:
            keys={namekey(n) for n in [name]+ALIASES.get(name,[])}
            candidates=[p for p in s["players"] if str(p["teamId"])==tid and namekey(p["name"]) in keys]
            if len(candidates)!=1:
                unresolved.append({"name":name,"candidateIds":[p["playerId"] for p in candidates]});continue
            m,sec=map(int,clock.split(":"));seconds=60*m+sec;secsum+=seconds
            st=dict(zip(fields,values));st["min"]=int((seconds+30)//60)
            assert st["pts"]==2*st["fgm"]+st["fg3m"]+st["ftm"] and st["reb"]==st["oreb"]+st["dreb"]
            assert st["fg3m"]<=st["fgm"]<=st["fga"] and st["ftm"]<=st["fta"] and st["fg3m"]<=st["fg3a"]<=st["fga"]
            p=candidates[0]
            if name=="Pamela McGee":
                assert str(p["playerId"])=="100020","McGee official WNBA player ID mismatch"
            recovered.append({**p,"name":name,"stats":st,"originalStats":p["stats"],"observedMinutesSeconds":seconds,"recoveryReferences":RECOVERY_REFS,"recoveryMethod":"published_box_score_with_independent_final_score"})
        if unresolved:continue
        # Early play-by-play clock records can have rounding discrepancies.
        assert abs(secsum-12000)<=10,(tid,secsum)
        assert sum(p["stats"]["pts"] for p in recovered if str(p["teamId"])==tid)==s["teams"][tid]["stats"]["pts"]
    if unresolved:
        print("WNBA_INAUGURAL_ID_REVIEW",json.dumps(unresolved,sort_keys=True),flush=True);return None
    assert len(recovered)==len({str(p["playerId"]) for p in recovered})==19
    return {"players":recovered,"references":RECOVERY_REFS,"originalIssues":s["issues"],"withholdTeamIds":list(RECOVERY_ROWS),"policy":"Published replacement box; independently corroborated final score, not independently verified every player field. All disputed team non-score metrics withheld; original raw stats retained."}

# Final-score evidence only; never use as a player-stat correction.
FINAL_SCORE_EVIDENCE={
  "1020000216": {
    "date": "2000-07-31",
    "scores": {
      "New York Liberty": 81,
      "Charlotte Sting": 56
    },
    "references": [
      "https://liberty.wnba.com/new-york-liberty-2000-season",
      "https://www.basketball-reference.com/wnba/teams/NYL/2000_games.html"
    ]
  },
  "1029700007": {
    "date": "1997-06-24",
    "scores": {
      "Houston Comets": 70,
      "Phoenix Mercury": 55
    },
    "references": [
      "https://www.washingtonpost.com/archive/sports/1997/06/25/record-crowd-hails-league-in-houston/41b2ef6e-81c4-4f95-82ab-9a47b2c83faa/",
      "https://basketball.realgm.com/wnba/scores/1997-06-24"
    ],
    "conflictingScore": {
      "Houston Comets": 72,
      "Phoenix Mercury": 55
    },
    "conflictingReferences": [
      "https://wnba.acrossthetimeline.com/games/1029700007/"
    ]
  },
  "1029700019": {
    "date": "1997-07-02",
    "scores": {
      "New York Liberty": 70,
      "Houston Comets": 67
    },
    "references": [
      "https://liberty.wnba.com/new-york-liberty-1997-season",
      "https://www.washingtonpost.com/archive/sports/1997/07/03/lobo-new-york-remain-perfect/cbff2acf-aa1b-46d6-bcea-600bbfe58f9d/"
    ],
    "conflictingScore": {
      "New York Liberty": 72,
      "Houston Comets": 67
    },
    "conflictingReferences": [
      "https://wnba.acrossthetimeline.com/games/1029700019/"
    ]
  },
  "1029700070": {
    "date": "1997-08-02",
    "scores": {
      "New York Liberty": 78,
      "Phoenix Mercury": 70
    },
    "references": [
      "https://liberty.wnba.com/new-york-liberty-1997-season"
    ],
    "conflictingScore": {
      "New York Liberty": 80,
      "Phoenix Mercury": 70
    },
    "conflictingReferences": [
      "https://wnba.acrossthetimeline.com/games/1029700070/"
    ]
  },
  "1029800017": {
    "date": "1998-06-19",
    "scores": {
      "Washington Mystics": 85,
      "Utah Starzz": 76
    },
    "references": [
      "https://www.washingtonpost.com/archive/sports/1998/06/20/mystics-set-mark-at-home/9d673124-a5df-4487-a658-9c7f1b55eee7/",
      "https://www.basketball-reference.com/wnba/teams/WAS/1998_games.html"
    ]
  }
}
def recover_mccray(s,rows):
    assert s["sourceGameId"]=="1029800017" and len(rows)==1
    assert rows[0]["date"]=="1998-06-19" and rows[0]["homeScore"]==85 and rows[0]["awayScore"]==76
    tid="1611661322"
    refs=["https://www.washingtonpost.com/archive/sports/1998/06/20/mystics-set-mark-at-home/9d673124-a5df-4487-a658-9c7f1b55eee7/","https://wnba.acrossthetimeline.com/games/1029800017/"]
    found=[p for p in s["players"] if str(p["teamId"])==tid and namekey(p["name"])=="nikkimccray"]
    if len(found)!=1:return None
    p=found[0];st=p["stats"]
    expected={"pts":27,"fgm":8,"fga":20,"fg3m":3,"fg3a":5,"ftm":8,"fta":11,"reb":5,"ast":6,"tov":8}
    if any(st.get(k)!=v for k,v in expected.items()):
        print("WNBA_MCCRAY_SOURCE_REVIEW",json.dumps({"name":p["name"],"stats":st}),flush=True)
        return None
    updated={**st,"pts":29,"ftm":10,"fta":13}
    players=[{**q,"stats":updated,"originalStats":st,"recoveryReferences":refs,"recoveryMethod":"published_player_field_correction"} if q is p else q for q in s["players"]]
    for team,t in s["teams"].items():
        group=[q for q in players if str(q["teamId"])==str(team)]
        assert group and sum(q["stats"]["pts"] for q in group)==t["stats"]["pts"]
        for q in group:
            a=q["stats"]
            if all(type(a.get(k)) is int for k in ("fgm","fg3m","ftm")):
                assert a["pts"]==2*a["fgm"]+a["fg3m"]+a["ftm"]
    assert len(players)==len({str(q["playerId"]) for q in players})
    return {"players":players,"references":refs,"originalIssues":s["issues"],"withholdTeamIds":list(s["teams"]),"policy":"Nikki McCray scoring corrected from documented 29 points and published 10-of-13 free throws; other player values retained; team non-score fields withheld."}

# Published scoring columns from the July 31, 2000 Liberty box score;
# independently corroborated final result and Johnson/Ferragut scoring lines.
LIBERTY_SCORING={
"Vickie Johnson":[6,9,3,4,5,5,20],
"Teresa Weatherspoon":[4,5,0,1,3,3,11],
"Tari Phillips":[3,9,0,0,1,2,7],
"Becky Hammon":[3,6,2,4,0,0,8],
"Tamika Whitmore":[2,8,0,0,4,6,8],
"Crystal Robinson":[4,10,2,4,2,2,12],
"Sue Wicks":[2,5,0,0,0,0,4],
"Jessica Bibby":[0,1,0,0,2,2,2],
"Olga Firsova":[0,2,0,1,0,0,0],
"Marina Ferragut":[4,4,1,1,0,0,9],
"Shea Mahoney":[0,1,0,0,0,0,0]}
def recover_liberty(s,rows):
    tid="1611661313";other="1611661314"
    refs=["https://wnba.acrossthetimeline.com/games/1020000216/","https://liberty.wnba.com/new-york-liberty-2000-season","https://www.statmuse.com/wnba/player/vickie-johnson-1431/game-log?seasonYear=2000","https://www.statmuse.com/wnba/player/marina-ferragut-1560/game-log?playerStatsBreakdown=perGame&seasonYear=2000"]
    assert s["sourceGameId"]=="1020000216" and len(rows)==1
    assert rows[0]["date"]=="2000-07-31" and rows[0]["homeScore"]==81 and rows[0]["awayScore"]==56
    assert set(s["teams"])=={tid,other}
    names={namekey(n):v for n,v in LIBERTY_SCORING.items()}
    pteam=[p for p in s["players"] if str(p["teamId"])==tid]
    if len(pteam)!=len(names) or {namekey(p["name"]) for p in pteam}!=set(names):
        print("WNBA_LIBERTY_ID_REVIEW",json.dumps([p["name"] for p in pteam]),flush=True);return None
    assert sum(p["stats"]["pts"] for p in pteam)==78
    fields="fgm fga fg3m fg3a ftm fta pts".split()
    recovered=[];changes=[]
    for p in s["players"]:
        st=p["stats"]
        if str(p["teamId"])==tid:
            new={**st,**dict(zip(fields,names[namekey(p["name"])]))}
            if new!=st:
                changes.append({"name":p["name"],"changes":{k:[st.get(k),new[k]] for k in fields if st.get(k)!=new[k]}})
                p={**p,"stats":new,"originalStats":st,"recoveryReferences":refs,"recoveryMethod":"published_scoring_columns"}
        recovered.append(p)
    assert changes
    for t,team in s["teams"].items():
        group=[p["stats"] for p in recovered if str(p["teamId"])==t]
        assert group and sum(st["pts"] for st in group)==team["stats"]["pts"]
        for st in group:
            assert st["pts"]==2*st["fgm"]+st["fg3m"]+st["ftm"]
            assert st["fg3m"]<=st["fgm"]<=st["fga"] and st["ftm"]<=st["fta"] and st["fg3m"]<=st["fg3a"]<=st["fga"]
    assert [sum(p["stats"][k] for p in recovered if str(p["teamId"])==tid) for k in fields]==[28,60,8,15,17,20,81]
    print("WNBA_LIBERTY_SCORING_CHANGES",json.dumps(changes,sort_keys=True),flush=True)
    return {"players":recovered,"references":refs,"originalIssues":s["issues"],"withholdTeamIds":list(s["teams"]),"policy":"Published Liberty scoring columns replace inconsistent source shooting fields; other individual stats retained. Team non-score fields withheld; original source kept."}

# RealGM and Basketball Reference publish a 70-point Houston box, consistent
# with contemporary reporting. Replace only shooting fields, never infer them.
HOUSTON_SCORING={
"Janeth Arcain":[7,11,0,0,9,10,23],
"Cynthia Cooper":[2,11,1,4,8,9,13],
"Tina Thompson":[3,13,0,1,2,2,8],
"Wanda Guyton":[2,2,0,0,0,0,4],
"Kim Perrot":[1,2,0,0,3,4,5],
"Tiffany Woosley":[3,9,1,4,0,1,7],
"Tammy Jackson":[3,4,0,0,0,0,6],
"Catarina Pollini":[1,3,0,0,2,2,4],
"Fran Harris":[0,1,0,0,0,0,0],
"Pietra Gay":[0,0,0,0,0,0,0]}
def recover_houston(s,rows):
    tid="1611661316";other="1611661317"
    refs=["https://basketball.realgm.com/wnba/boxscore/1997-06-24/Phoenix-at-Houston/144801","https://www.basketball-reference.com/wnba/boxscores/199706240HOU.html","https://basketball.realgm.com/wnba/scores/1997-06-24"]
    assert s["sourceGameId"]=="1029700007" and len(rows)==1
    assert rows[0]["date"]=="1997-06-24" and rows[0]["homeScore"]==70 and rows[0]["awayScore"]==55
    assert set(s["teams"])=={tid,other}
    aliases={"cynthiacooperdyke":"cynthiacooper","tiffanywoosley":"tiffanywoosley"}
    def key(p):
        n=namekey(p["name"]);return aliases.get(n,n)
    names={namekey(n):v for n,v in HOUSTON_SCORING.items()}
    pteam=[p for p in s["players"] if str(p["teamId"])==tid]
    if len(pteam)!=len(names) or {key(p) for p in pteam}!=set(names):
        print("WNBA_HOUSTON_ID_REVIEW",json.dumps([{"name":p["name"],"id":p["playerId"],"pts":p["stats"].get("pts")} for p in pteam]),flush=True);return None
    assert sum(p["stats"]["pts"] for p in pteam)==72
    fields="fgm fga fg3m fg3a ftm fta pts".split()
    recovered=[];changes=[]
    for p in s["players"]:
        st=p["stats"]
        if str(p["teamId"])==tid:
            new={**st,**dict(zip(fields,names[key(p)]))}
            if new!=st:
                changes.append({"name":p["name"],"changes":{k:[st.get(k),new[k]] for k in fields if st.get(k)!=new[k]}})
                p={**p,"stats":new,"originalStats":st,"recoveryReferences":refs,"recoveryMethod":"published_scoring_columns"}
        recovered.append(p)
    assert changes
    for t,team in s["teams"].items():
        group=[p["stats"] for p in recovered if str(p["teamId"])==t]
        assert group and sum(st["pts"] for st in group)==team["stats"]["pts"]
        for st in group:
            assert st["pts"]==2*st["fgm"]+st["fg3m"]+st["ftm"]
            assert st["fg3m"]<=st["fgm"]<=st["fga"] and st["ftm"]<=st["fta"] and st["fg3m"]<=st["fg3a"]<=st["fga"]
    assert [sum(p["stats"][k] for p in recovered if str(p["teamId"])==tid) for k in fields]==[22,56,2,9,24,28,70]
    assert len(recovered)==len({str(p["playerId"]) for p in recovered})
    print("WNBA_HOUSTON_SCORING_CHANGES",json.dumps(changes,sort_keys=True),flush=True)
    return {"players":recovered,"references":refs,"originalIssues":s["issues"],"withholdTeamIds":list(s["teams"]),"policy":"Published Houston scoring columns replace inconsistent shooting fields; original source retained and disputed team non-score fields withheld."}

def main():
    totals=collections.Counter();coverage=[];sources=[];allids=set();score_evidence=[]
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
            player_review=None
            if sid==RECOVERY_ID and set(reasons)=={"source_statistical_issues"}:
                player_review=recover_inaugural(s,rows)
                if player_review:
                    reasons=[];counts["documentedPlayerBoxRecoveries"]+=1
                    print("WNBA_INAUGURAL_RECOVERED",json.dumps({"sourceGameId":sid,"players":len(player_review["players"]),"references":RECOVERY_REFS}),flush=True)
            if sid=="1029800017" and set(reasons)=={"source_statistical_issues"}:
                player_review=recover_mccray(s,rows)
                if player_review:
                    reasons=[];counts["documentedPlayerBoxRecoveries"]+=1
                    print("WNBA_MCCRAY_RECOVERED",json.dumps({"sourceGameId":sid,"players":len(player_review["players"]),"references":player_review["references"]}),flush=True)
            if sid=="1020000216" and set(reasons)=={"source_statistical_issues"}:
                player_review=recover_liberty(s,rows)
                if player_review:
                    reasons=[];counts["documentedPlayerBoxRecoveries"]+=1
                    print("WNBA_LIBERTY_RECOVERED",json.dumps({"sourceGameId":sid,"players":len(player_review["players"]),"references":player_review["references"]}),flush=True)
            if sid=="1029700007" and set(reasons)=={"source_statistical_issues"}:
                player_review=recover_houston(s,rows)
                if player_review:
                    reasons=[];counts["documentedPlayerBoxRecoveries"]+=1
                    print("WNBA_HOUSTON_RECOVERED",json.dumps({"sourceGameId":sid,"players":len(player_review["players"]),"references":player_review["references"]}),flush=True)
            status="schedule_corroborated_candidate" if not reasons else "review_required"
            if sid in FINAL_SCORE_EVIDENCE:
                ev=FINAL_SCORE_EVIDENCE[sid]
                assert len(rows)==1 and rows[0]["date"]==ev["date"]
                assert {rows[0]["home"]:rows[0]["homeScore"],rows[0]["away"]:rows[0]["awayScore"]}==ev["scores"]
                assert {t["name"]:t["stats"]["pts"] for t in s["teams"].values()}==ev["scores"]
                assert status in ("review_required","schedule_corroborated_candidate") and not near
                score_evidence.append({"sourceGameId":sid,"year":y,**ev,"boxScoreStatus":status,"playerBoxValidated":status=="schedule_corroborated_candidate","productionPromotionAllowed":False})
                counts["corroboratedFinalScoreWithDisputedBox"]+=1
            counts[status]+=1
            for reason in set(reasons):counts[reason]+=1
            audited.append({"sourceGameId":sid,"status":status,"reasons":sorted(set(reasons)),"nearbyEspnGameIds":near,"nearbyExactScoreEspnGameIds":matches,"distinctGameEvidence":distinct,"teamOnlyReview":team_review,"playerBoxReview":player_review,"schedule":rows,"productionPromotionAllowed":False})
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
    assert len(score_evidence)==len(FINAL_SCORE_EVIDENCE)
    put(OUT/"final-score-evidence.json",{"policy":"Independent score evidence only. Disputed player and team box scores not promoted; no guessed stats.","games":score_evidence})
    print("WNBA_FINAL_SCORE_EVIDENCE",json.dumps({"games":len(score_evidence),"sourceGameIds":[g["sourceGameId"] for g in score_evidence]},sort_keys=True),flush=True)
    put(OUT/"manifest.json",report)
    print("WNBA_SCHEDULE_AUDIT",json.dumps({"totals":dict(totals),"productionPromotionAllowed":False},sort_keys=True),flush=True)
if __name__=="__main__":main()
