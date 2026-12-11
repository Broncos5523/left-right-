#!/usr/bin/env python3
"""Create a reproducible provisional NBA overlay and coverage-aware player/team rollups."""
import collections,json,pathlib
ROOT=pathlib.Path("historical-data/nba-gamebook")
REC=pathlib.Path("nba-gap-recovery")
OUT=pathlib.Path("nba-recovered-staging")
FIELDS="pts ast reb oreb dreb stl blk tov pf fgm fga fg3m fg3a ftm fta".split()
def read(p):return json.loads(p.read_text())
def put(p,v):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(v,ensure_ascii=False,separators=(",",":"))+"\n")
def bucket():return {"games":0,"sum":collections.Counter(),"observed":collections.Counter()}
def add(b,s):
    b["games"]+=1
    for k in FIELDS:
        v=s.get(k)
        if type(v) in (int,float):
            b["sum"][k]+=v;b["observed"][k]+=1
def export(d):
    return [{"key":list(k),"gamesWithSelectedRows":b["games"],"stats":{m:{"observedSum":b["sum"][m] if b["observed"][m] else None,"observedGames":b["observed"][m],"missingGames":b["games"]-b["observed"][m]} for m in FIELDS}} for k,b in sorted(d.items())]
def valid_box(game,rows):
    _,date,phase,h,a,hs,away=game
    if not rows:return ["missing_player_rows"]
    issues=[];seen=set()
    for p in rows:
        pid=p["playerId"];tid=p["teamId"];s=p["stats"]
        if not pid or pid in seen or tid not in (h,a):issues.append("duplicate_or_unlinked_identity")
        seen.add(pid)
        if type(s.get("pts")) is not int:issues.append("missing_points")
        if all(type(s.get(k)) is int for k in ("pts","fgm","fg3m","ftm")) and s["pts"]!=2*s["fgm"]+s["fg3m"]+s["ftm"]:issues.append("scoring_identity")
        if all(type(s.get(k)) is int for k in ("pts","fgm","ftm")) and int(date[:4])<1979 and s["pts"]!=2*s["fgm"]+s["ftm"]:issues.append("pre_three_point_scoring_identity")
        if all(type(s.get(k)) is int for k in ("reb","oreb","dreb")) and s["reb"]!=s["oreb"]+s["dreb"]:issues.append("rebound_identity")
        for m,n in (("fgm","fga"),("fg3m","fg3a"),("ftm","fta"),("fg3m","fgm"),("fg3a","fga")):
            if type(s.get(m)) is int and type(s.get(n)) is int and not 0<=s[m]<=s[n]:issues.append("shooting_bounds")
    for tid,score in ((h,hs),(a,away)):
        pts=[p["stats"].get("pts") for p in rows if p["teamId"]==tid]
        if not pts or any(type(v) is not int for v in pts) or sum(pts)!=score:issues.append("team_points_conflict:"+tid)
    return sorted(set(issues))
def isolate_non_scoring_conflicts(game,rows):
    """Mask only mutually inconsistent field groups, preserving the original observations."""
    cleaned=[];withheld=[]
    for p in rows:
        stats=dict(p["stats"]);groups={}
        if all(type(stats.get(k)) is int for k in ("reb","oreb","dreb")) and stats["reb"]!=stats["oreb"]+stats["dreb"]:
            groups["rebound_identity"]={"reb","oreb","dreb"}
        for m,n in (("fgm","fga"),("fg3m","fg3a"),("ftm","fta"),("fg3m","fgm"),("fg3a","fga")):
            if type(stats.get(m)) is int and type(stats.get(n)) is int and not 0<=stats[m]<=stats[n]:
                # Ambiguous conflicting makes/attempts: withhold shooting group rather than choose one value.
                groups["shooting_bounds"]={"fgm","fga","fg3m","fg3a","ftm","fta"}
        if groups:
            keys=set().union(*groups.values())
            withheld.append({"gameId":game[0],"date":game[1],"playerId":p["playerId"],"teamId":p["teamId"],"reasons":sorted(groups),"sourceValues":{k:stats.get(k) for k in sorted(keys)}})
            for k in keys:stats[k]=None
        cleaned.append({**p,"stats":stats})
    return cleaned,withheld
def main():
    baseline=read(ROOT/"manifest.json")
    recovered=read(REC/"manifest.json")
    overlays={}
    for report in recovered["reports"]:
        y=report["year"];data=read(REC/f"{y}.json")
        for r in data["games"]:
            if r["status"] in ("recovered_candidate","replacement_candidate"):
                gid=r["game"][0];assert gid not in overlays
                overlays[gid]={"game":r["game"],"players":r["sourcePlayers"],"status":r["status"],"source":report["source"],"sha256":report["sha256"],"originalPlayerRows":len(r["existingPlayers"])}
    partial_path=REC/"legacy-1963-scoring.json"
    # Manual evidence stays separate until its source transcription has been independently checked.
    partial=read(partial_path) if partial_path.exists() else None
    official_path=REC/"legacy-official/manifest.json"
    if official_path.exists():
        for r in read(official_path)["games"]:
            if r["status"]!="recovered_candidate":continue
            gid=r["game"][0];d=read(REC/"legacy-official"/(gid+".json"))
            assert gid not in overlays
            overlays[gid]={"game":d["game"],"players":d["players"],"status":"official_recovered_candidate","source":d["request"],"sha256":d["sha256"],"originalPlayerRows":0}
    names=read(ROOT/"players-index.json");career=collections.defaultdict(bucket);season=collections.defaultdict(bucket)
    team_season=collections.defaultdict(bucket);team_career=collections.defaultdict(bucket)
    standings=collections.defaultdict(collections.Counter);counts=collections.Counter();coverage=[];used=set();all_ids=set();exceptions=[];field_exceptions=[];reason_counts=collections.Counter();remaining_reasons=collections.Counter();field_counts=collections.Counter()
    for sy,expected in sorted(baseline["coverage"].items(),key=lambda x:int(x[0])):
        y=int(sy);c=collections.Counter();season_overlay=[]
        for p in sorted((ROOT/"seasons"/sy).glob("[0-9][0-9].json")):
            data=read(p);cols=data["playerColumns"];assert cols==["playerId","teamId",*FIELDS]
            for r in data["games"]:
                g=r["game"];gid,date,phase,h,a,hs,away=g
                assert gid not in all_ids;all_ids.add(gid);c["games"]+=1
                old=[{"playerId":p[0],"teamId":p[1],"name":names.get(p[0]),"stats":dict(zip(FIELDS,p[2:]))} for p in r["players"]]
                c["originalPlayerRows"]+=len(old)
                candidate=overlays.get(gid)
                if candidate:
                    assert candidate["game"]==g and candidate["originalPlayerRows"]==len(old)
                    players=candidate["players"];issues=valid_box(g,players)
                    assert not issues,("invalid recovered box",gid,issues)
                    used.add(gid);season_overlay.append(candidate);c[candidate["status"]]+=1
                else:
                    players=old;issues=valid_box(g,players)
                original_issues=list(issues)
                if issues:
                    c["strictFlaggedGames"]+=1
                    for reason in set(x.split(":")[0] for x in issues):reason_counts[reason]+=1
                    if set(issues)<={"rebound_identity","shooting_bounds"}:
                        cleaned,masked=isolate_non_scoring_conflicts(g,players)
                        assert masked
                        assert not valid_box(g,cleaned),("field isolation failed",gid)
                        players=cleaned;issues=[]
                        c["fieldIsolatedGames"]+=1
                        c["fieldIsolatedPlayerRows"]+=len(masked)
                        for m in masked:
                            field_exceptions.append(m)
                            for k,v in m["sourceValues"].items():
                                if v is not None:field_counts[k]+=1
                        season_overlay.append({"game":g,"status":"original_box_field_isolation","source":"existing NBA gamebook","originalPlayerRows":len(old),"players":players,"withheldFields":masked,"originalIssues":original_issues})
                for tid,score,opp in ((h,hs,away),(a,away,hs)):
                    for k in ((tid,sy,phase),(tid,"career",phase)):
                        b=standings[k];b["games"]+=1;b["wins"]+=score>opp;b["losses"]+=score<opp;b["pointsFor"]+=score;b["pointsAgainst"]+=opp
                if issues:
                    c["withheldGames"]+=1;c["withheldPlayerRows"]+=len(players)
                    for reason in set(x.split(":")[0] for x in issues):remaining_reasons[reason]+=1
                    exceptions.append({"year":y,"game":g,"issues":issues,"originalPlayerRows":len(old)})
                    continue
                c["selectedGames"]+=1;c["selectedPlayerRows"]+=len(players)
                for row in players:
                    pid=row["playerId"];s=row["stats"]
                    add(career[(pid,phase)],s);add(season[(pid,sy,phase)],s)
                # Team totals derived only for additive stats; team rebounds/turnovers
                # can differ from player sums, so explicitly retain the player-sum scope.
                for tid in (h,a):
                    side=[r["stats"] for r in players if r["teamId"]==tid]
                    sums={k:sum(s[k] for s in side) if all(type(s.get(k)) in (int,float) for s in side) else None for k in FIELDS}
                    add(team_season[(tid,sy,phase)],sums);add(team_career[(tid,phase)],sums)
        assert c["games"]==expected["games"],("incomplete archive checkout",y,c["games"],expected["games"])
        assert c["originalPlayerRows"]==expected["playerRows"],("original row count mismatch",y)
        assert c["selectedGames"]+c["withheldGames"]==c["games"]
        if season_overlay:put(OUT/"overlays"/(sy+".json"),{"year":y,"games":season_overlay})
        counts.update(c);coverage.append({"year":y,**c})
    assert used==set(overlays)
    assert counts["games"]==baseline["games"]==len(all_ids)
    assert counts["originalPlayerRows"]==baseline["playerRows"]
    assert sum(b["games"] for b in career.values())==sum(b["games"] for b in season.values())==counts["selectedPlayerRows"]
    assert sum(b["games"] for b in team_career.values())==sum(b["games"] for b in team_season.values())==2*counts["selectedGames"]
    assert sum(b["games"] for k,b in standings.items() if k[1]=="career")==2*counts["games"]
    assert sum(b["wins"] for k,b in standings.items() if k[1]=="career")==sum(b["losses"] for k,b in standings.items() if k[1]=="career")==counts["games"]
    for name,data in (("player-career",career),("player-season",season),("team-player-sum-career",team_career),("team-player-sum-season",team_season)):put(OUT/(name+".json"),export(data))
    put(OUT/"team-standings.json",[{"key":list(k),**v} for k,v in sorted(standings.items())])
    put(OUT/"withheld-games.json",exceptions)
    put(OUT/"withheld-player-fields.json",field_exceptions)
    assert counts["strictFlaggedGames"]==counts["withheldGames"]+counts["fieldIsolatedGames"]
    assert len(field_exceptions)==counts["fieldIsolatedPlayerRows"]
    diagnostics={"strictReasonGameCounts":dict(reason_counts),"remainingReasonGameCounts":dict(remaining_reasons),"withheldNonNullFieldCounts":dict(field_counts),"strictFlaggedGames":counts["strictFlaggedGames"],"fieldIsolatedGames":counts["fieldIsolatedGames"],"remainingWithheldGames":counts["withheldGames"],"note":"Reason counts overlap. Game scoring/identity conflicts stay withheld. For otherwise score-reconciled boxes, conflicting rebound or shooting-bound groups are nulled as a group on affected players only. No correction or imputation."}
    put(OUT/"quality-diagnostics.json",diagnostics)
    print("NBA_FIELD_ISOLATION_AUDIT",json.dumps(diagnostics,sort_keys=True),flush=True)
    if partial:put(OUT/"manual-evidence-review.json",partial)
    report={"schema":1,"totals":dict(counts),"coverage":coverage,"playerIdentities":len({k[0] for k in career}),"careerPhaseRows":len(career),"playerSeasonPhaseRows":len(season),"manualEvidenceIncludedInTotals":False,"productionPromotionAllowed":False,"policy":"Original archive plus score-reconciled candidate overlays. Whole-game player boxes withheld on scoring or identity conflicts. For otherwise score-reconciled boxes, inconsistent rebound groups or shooting bounds are masked only on affected player rows; reported points remain observed, not independently authenticated. Original source values preserved in field review records. Original scores retained for team standings. No cross-provider fuzzy joins, no zero filling, no complete official totals claim. Team aggregates are explicitly sums of player rows, not official team totals. Manual 1963 transcription is excluded pending independent evidence review. Source rights and historical completeness require review."}
    put(OUT/"manifest.json",report)
    print("NBA_RECOVERED_STAGING",json.dumps({k:v for k,v in report.items() if k!="coverage"},sort_keys=True),flush=True)
if __name__=="__main__":main()
