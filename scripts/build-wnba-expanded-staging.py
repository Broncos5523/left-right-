#!/usr/bin/env python3
"""Integrate schedule-corroborated candidates into a separate provisional recordbook."""
import collections,importlib.util,json,pathlib,re
spec=importlib.util.spec_from_file_location("recordbook",pathlib.Path(__file__).with_name("build-wnba-recordbook-staging.py"))
rb=importlib.util.module_from_spec(spec);spec.loader.exec_module(rb)
ROOT=pathlib.Path("wnba-unified-staging")
AUDIT=pathlib.Path("wnba-schedule-audit")
CROSS=pathlib.Path("wnba-player-crosswalk")
OUT=pathlib.Path("wnba-expanded-staging")
def norm(v):return " ".join(re.sub(r"[^a-z0-9]+"," ",str(v).lower()).split())
# Explicit observed event matchups; do not infer from generic team-name prefixes.
EVENTS={
2002:("east","west"),2003:("east","west"),2004:("team usa","team wnba"),
2005:("east","west"),2006:("east","west"),2007:("east","west"),
2009:("east","west"),2010:("team usa","team wnba"),2011:("east","west"),
2013:("east","west"),2014:("east","west"),2015:("east","west"),2017:("east","west"),
2018:("team delle donne","team parker"),2019:("team delle donne","team wilson"),
2021:("team usa","team wnba"),2022:("team stewart","team wilson"),2023:("team stewart","team wilson"),
2024:("team usa","team wnba"),2025:("team clark","team collier"),2026:("team coop","team spoon")}
# Explicit Cup championship games only; qualifying games stay REG.
CUP_FINALS={
"401353913":(2021,"2021-08-12","Seattle Storm","Connecticut Sun",79,57),
"401430112":(2022,"2022-07-26","Chicago Sky","Las Vegas Aces",83,93),
"401507376":(2023,"2023-08-15","Las Vegas Aces","New York Liberty",63,82),
"401677672":(2024,"2024-06-25","New York Liberty","Minnesota Lynx",89,94),
"401736430":(2025,"2025-07-01","Minnesota Lynx","Indiana Fever",59,74),
"401857321":(2026,"2026-06-30","New York Liberty","Las Vegas Aces",93,85)}
CUP_REFS=["https://developer.sportradar.com/basketball/docs/wnba-ig-playoffs","https://www.wnba.com/commissioners-cup/2023/about-the-cup","https://www.wnba.com/game/lva-vs-nyl-1052600001"]
def main():
    links={str(r["espnPlayerId"]):str(r["wnbaStatsPlayerId"]) for r in rb.read(CROSS/"player-crosswalk.json") if r["status"]in ("repeated_game_stat_match","official_profile_game_match","reviewed_collision_primary")}
    assert len(links)==len(set(links.values()))
    career=collections.defaultdict(rb.bucket);season=collections.defaultdict(rb.bucket)
    team_season=collections.defaultdict(rb.bucket);team_history=collections.defaultdict(rb.bucket)
    unresolved=collections.defaultdict(rb.bucket);totals=collections.Counter();coverage=[]
    games_seen=set();source_seen=set();player_seen=set();events=[];cup=[]
    def player(gid,y,phase,p,provider,c):
        raw=str(p["playerId"] if provider=="wnba_stats" else p["id"])
        pid=raw if provider=="wnba_stats" else links.get(raw)
        ident="wnba_stats:"+pid if pid else "espn:"+raw
        grain=(gid,ident);assert grain not in player_seen,grain;player_seen.add(grain)
        c["playerRows"]+=1
        if pid:
            rb.add(career[(ident,phase)],p,provider)
            rb.add(season[(ident,str(y),phase)],p,provider);c["canonicalRows"]+=1
        else:
            rb.add(unresolved[(ident,str(y),phase)],p,provider);c["unresolvedRows"]+=1
    def team(y,phase,tid,p,provider,c):
        rb.add(team_season[(tid,str(y),phase)],p,provider)
        rb.add(team_history[(tid,phase)],p,provider);c["teamRows"]+=1
    for y in range(1997,2027):
        data=rb.read(ROOT/"seasons"/f"{y}.json")
        audit=rb.read(AUDIT/"seasons"/f"{y}.json")["audit"]
        eligible={str(a["sourceGameId"]):a for a in audit if a["status"]=="schedule_corroborated_candidate"}
        assert len(eligible)==sum(a["status"]=="schedule_corroborated_candidate" for a in audit)
        c=collections.Counter();rows=[];deferred=[]
        forward=collections.defaultdict(set);reverse=collections.defaultdict(set)
        for g in data["existingSpine"]:
            if not g["wnbaStatsGameId"] or not g["wnbaStatsTeams"]:continue
            for side in ("home","away"):
                t=g["espnTeams"];eid=str(t[side+"Id"])
                ids=[str(sid) for sid,s in g["wnbaStatsTeams"].items() if norm(s["name"])==norm(t[side])]
                if len(ids)==1:forward[eid].add(ids[0]);reverse[ids[0]].add(eid)
        mapping={e:next(iter(w)) for e,w in forward.items() if len(w)==1 and len(reverse[next(iter(w))])==1}
        for g in data["existingSpine"]:
            gid=g["gameId"];assert gid not in games_seen;games_seen.add(gid)
            sid=g["wnbaStatsGameId"]
            if sid:
                assert sid not in source_seen;source_seen.add(sid)
            c["existingGames"]+=1
            t=g["espnTeams"]
            if g["espnGameId"] in CUP_FINALS:
                expected=CUP_FINALS[g["espnGameId"]]
                assert (y,g["date"][:10],t["home"],t["away"],t["homeScore"],t["awayScore"])==expected
                assert g["phase"]=="REG"
                g={**g,"originalPhase":g["phase"],"phase":"CUP","eventCategory":"commissioners_cup_championship","classificationReferences":CUP_REFS}
                cup.append({"year":y,"gameId":gid,"date":g["date"],"teams":t,"originalPhase":"REG","phase":"CUP","hasSelectedPlayerBox":bool(g["playerProvider"]),"references":CUP_REFS})
                c["cupFinalGames"]+=1
                c["cupFinalPlayerRows"]+=len(g["players"])
                if not g["playerProvider"]:c["cupFinalsMissingPlayerBox"]+=1
            elif y in EVENTS and {norm(t["home"]),norm(t["away"])}==set(EVENTS[y]):
                assert not sid,("event unexpectedly matched league schedule",gid)
                g={**g,"originalPhase":g["phase"],"phase":"SPECIAL","eventCategory":"non_league_special_event"}
                events.append({"year":y,"gameId":gid,"date":g["date"],"teams":t,"originalPhase":g["originalPhase"],"phase":"SPECIAL","hasSelectedPlayerBox":bool(g["playerProvider"])})
                c["specialEventGames"]+=1
                c["specialEventPlayerRows"]+=len(g["players"])
                if not g["playerProvider"]:c["specialEventsMissingPlayerBox"]+=1
            else:c["leagueGames"]+=1
            if not g["playerProvider"]:c["gamesMissingPlayerBox"]+=1
            for p in g["players"]:player(gid,y,g["phase"],p,g["playerProvider"],c)
            for side in ("home","away"):
                t=g["espnTeams"];eid=str(t[side+"Id"]);wid=mapping.get(eid)
                st=dict((g.get("espnTeamStats") or {}).get(eid) or {})
                st["pts"]=t[side+"Score"];provider="espn"
                source=(g.get("wnbaStatsTeams") or {}).get(wid)
                if source and not g["sourceIssues"] and source["stats"].get("pts")==st["pts"]:
                    st=source["stats"];provider="wnba_stats"
                tid="wnba_stats:"+wid if wid else "espn:"+eid
                team(y,g["phase"],tid,{"name":t[side],"stats":st},provider,c)
                if not wid:c["unmappedTeamRows"]+=1
            rows.append({"gameId":gid,"kind":"existing_spine","game":g})
        for candidate in data["unmatchedCandidates"]:
            g=candidate["sourceGame"];sid=str(g["sourceGameId"])
            if sid not in eligible:
                deferred.append(candidate);c["deferredCandidates"]+=1;continue
            a=eligible[sid];assert not a["reasons"] and not a["nearbyEspnGameIds"]
            player_review=a.get("playerBoxReview")
            if player_review:
                assert g["issues"]==player_review["originalIssues"]
                assert player_review["players"] and len(player_review["players"])==len({str(p["playerId"]) for p in player_review["players"]})
                if sid=="1029700003":assert len(player_review["players"])==19
                if sid=="1029800017":assert len(player_review["players"])==len(g["players"])
                affected=set(player_review["withholdTeamIds"])
                assert affected==set(g["teams"])
                corrected_teams={}
                for tid,t in g["teams"].items():
                    st={k:(v if k=="pts" else None) for k,v in t["stats"].items()}
                    corrected_teams[tid]={**t,"stats":st,"originalStats":t["stats"],"recoveryReferences":player_review["references"]}
                    assert sum(p["stats"]["pts"] for p in player_review["players"] if str(p["teamId"])==tid)==st["pts"]
                g={**g,"teams":corrected_teams,"players":player_review["players"],"originalPlayers":g["players"],"originalIssues":g["issues"],"issues":[],"playerBoxReview":{"references":player_review["references"],"policy":player_review["policy"]}}
                c["documentedPlayerBoxRecoveries"]+=1
                c["teamRowsWithheldFields"]+=len(affected)
            team_review=a.get("teamOnlyReview")
            if team_review:
                assert g["issues"]==team_review["originalIssues"]
                affected={str(i["teamId"]) for i in g["issues"]}
                corrected_teams={}
                for tid,t in g["teams"].items():
                    if str(tid) in affected:
                        st={k:(v if k=="pts" else None) for k,v in t["stats"].items()}
                        corrected_teams[tid]={**t,"stats":st,"originalStats":t["stats"],"statisticalReview":team_review}
                    else:corrected_teams[tid]=t
                g={**g,"teams":corrected_teams,"originalIssues":g["issues"],"issues":[],"teamStatReview":team_review}
                c["documentedTeamOnlyExceptions"]+=1
                c["teamRowsWithheldFields"]+=len(affected)
            assert not g["issues"] and len(g["teams"])==2 and g["players"] and len(a["schedule"])==1
            assert sid not in source_seen;source_seen.add(sid)
            gid="wnba_stats:"+sid;assert gid not in games_seen;games_seen.add(gid)
            c["addedScheduleCorroboratedGames"]+=1
            c["leagueGames"]+=1
            for p in g["players"]:player(gid,y,g["phase"],p,"wnba_stats",c)
            for tid,t in g["teams"].items():team(y,g["phase"],"wnba_stats:"+str(tid),t,"wnba_stats",c)
            rows.append({"gameId":gid,"kind":"schedule_corroborated_candidate","game":g,"scheduleEvidence":a["schedule"][0],"teamOnlyReview":a.get("teamOnlyReview"),"playerBoxReview":g.get("playerBoxReview")})
        assert c["addedScheduleCorroboratedGames"]==len(eligible)
        assert c["teamRows"]==2*len(rows)
        assert len(rows)==c["existingGames"]+c["addedScheduleCorroboratedGames"]
        rb.put(OUT/"seasons"/f"{y}.json",{"year":y,"games":rows,"deferredCandidates":deferred,"productionPromotionAllowed":False})
        totals.update(c);coverage.append({"year":y,**c})
    assert len(games_seen)==totals["existingGames"]+totals["addedScheduleCorroboratedGames"]
    assert totals["canonicalRows"]+totals["unresolvedRows"]==len(player_seen)==totals["playerRows"]
    assert sum(b["games"] for b in career.values())==totals["canonicalRows"]
    assert sum(b["games"] for b in team_season.values())==totals["teamRows"]
    for name,values in [("player-career",career),("player-season",season),("unresolved-player-season",unresolved),("team-season",team_season),("team-provider-id-history",team_history)]:
        rb.write_buckets(OUT/(name+".json"),values)
    assert len(events)==totals["specialEventGames"] and totals["leagueGames"]+len(events)+len(cup)==len(games_seen)
    assert len({e["year"] for e in events})==len(events)==len(EVENTS)
    assert len(cup)==totals["cupFinalGames"]==len(CUP_FINALS)
    rb.put(OUT/"cup-finals.json",cup)
    rb.put(OUT/"special-events.json",events)
    report={"schema":2,"expandedGames":len(games_seen),"totals":dict(totals),"coverage":coverage,"canonicalPlayerIds":len({k[0] for k in career}),"playerCareerPhaseRows":len(career),"playerSeasonPhaseRows":len(season),"teamSeasonPhaseRows":len(team_season),"productionPromotionAllowed":False,"policy":"Expanded provisional archive, not official publication. Added games are schedule-corrobated by the same upstream provider, not independently authenticated. Team links are season-specific one-to-one candidate mappings; provider ID history is not verified franchise history. One team-stat provider per team-game. Unknown metrics remain null; unresolved players remain separate. SPECIAL and CUP event phases are isolated from REG and POST for player and team aggregates; raw original phase retained."}
    rb.put(OUT/"manifest.json",report)
    print("WNBA_EXPANDED_STAGE",json.dumps({k:v for k,v in report.items() if k!="coverage"},sort_keys=True),flush=True)
if __name__=="__main__":main()
