#!/usr/bin/env python3
"""Audit NCAA-origin contests against ESPN archive and stage exact, score-reconciled recovery candidates."""
import collections,csv,datetime,gzip,hashlib,io,json,pathlib,decimal,urllib.request
ROOT=pathlib.Path("historical-data/ncaab-gamebook")
OUT=pathlib.Path("ncaab-ncaa-reconciliation")
BASE="https://github.com/sportsdataverse/sportsdataverse-data/releases/download/"
YEARS=(2010,2011,2013,2017,2022,2025,2026)
FIELDS={"pts":"pts","oreb":"orb","dreb":"drb","ast":"ast","stl":"stl","blk":"blk","tov":"tov","pf":"pf","fgm":"fgm","fga":"fga","fg3m":"tpm","fg3a":"tpa","ftm":"ftm","fta":"fta"}
def read(p):return json.loads(p.read_text())
def put(p,v):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(v,ensure_ascii=False,separators=(",",":"))+"\n")
def integer(v):
    if v is None or str(v).strip().lower() in ("","na","nan","null","none"):return None
    try:
        n=decimal.Decimal(str(v))
        if n.is_finite() and n==n.to_integral_value():return int(n)
    except decimal.InvalidOperation:pass
    return None
def ident(v):
    n=integer(v)
    return str(n) if n is not None and n>0 else None
def dateval(v):
    for fmt in ("%m/%d/%Y","%Y-%m-%d"):
        try:return datetime.datetime.strptime(str(v),fmt).date().isoformat()
        except ValueError:pass
    return None
def download(y,kind):
    tag="ncaa_mbb_"+kind;url=BASE+tag+"/"+tag+"_"+str(y)+".csv.gz"
    with urllib.request.urlopen(url,timeout=120) as resp:raw=resp.read(20000001)
    assert len(raw)<=20000000
    r=csv.DictReader(io.TextIOWrapper(gzip.GzipFile(fileobj=io.BytesIO(raw)),encoding="utf-8-sig"))
    columns=r.fieldnames or []
    required={"contest_id","season"}
    if kind=="schedule":required|={"game_date","home_score","away_score"}
    if kind in ("player_box","team_box"):
        required|={"espn_game_id","home_espn_team_id","away_espn_team_id","team_espn_team_id","team_ncaa_team_id","pts"}
    if kind=="player_box":required|={"player_id","player","game_date"}|set(FIELDS.values())
    if kind=="team_box":required|={"d_pts"}
    assert required<=set(columns),(y,kind,required-set(columns))
    groups=collections.defaultdict(list);n=0
    for row in r:
        assert None not in row and integer(row["season"])==y,(y,kind,"invalid row")
        cid=str(row["contest_id"]).strip();assert cid
        groups[cid].append(row);n+=1
    return groups,{"kind":kind,"source":url,"sha256":hashlib.sha256(raw).hexdigest(),"rows":n,"contests":len(groups)}
def base_archive(y,baseline):
    games={};n=0
    for p in sorted((ROOT/"seasons"/str(y)).glob("????-??.json")):
        for g in read(p)["games"]:
            assert g["id"] not in games;games[g["id"]]=g;n+=len(g["players"])
    assert len(games)==baseline["games"] and n==baseline["playerRows"],(y,len(games),n)
    return games
def points_match(g):
    if not g["players"]:return False
    return all(sum(p["stats"]["pts"] for p in g["players"] if p["teamId"]==tid)==score for tid,score in ((g["homeId"],g["homeScore"]),(g["awayId"],g["awayScore"])))
def validate_players(rows,g):
    issues=set();selected=[];seen=set()
    for r in rows:
        pid=str(r.get("player_id") or "").strip();tid=ident(r.get("team_espn_team_id"));ncaa_tid=ident(r.get("team_ncaa_team_id"))
        if not pid or pid.lower() in ("na","null","nan","none","0"):issues.add("missing_source_player_identity");continue
        if tid not in (g["homeId"],g["awayId"]) or not ncaa_tid:issues.add("player_team_identity_conflict");continue
        if pid in seen:issues.add("duplicate_source_player");continue
        seen.add(pid)
        stats={k:integer(r.get(v)) for k,v in FIELDS.items()}
        if dateval(r.get("game_date"))!=g["date"]:issues.add("player_date_conflict")
        if any(v is not None and v<0 for v in stats.values()):issues.add("negative_stat")
        if any(stats[k] is None for k in ("pts","fgm","fga","fg3m","fg3a","ftm","fta")):issues.add("missing_scoring_fields")
        else:
            if stats["pts"]!=2*stats["fgm"]+stats["fg3m"]+stats["ftm"]:issues.add("player_scoring_identity")
            if any(not 0<=stats[m]<=stats[a] for m,a in (("fgm","fga"),("fg3m","fg3a"),("fg3m","fgm"),("fg3a","fga"),("ftm","fta"))):issues.add("shooting_bounds")
        # This source supplies rebound components, not a separately observed total.
        stats["reb"]=stats["oreb"]+stats["dreb"] if all(stats[k] is not None for k in ("oreb","dreb")) else None
        selected.append({"playerId":"ncaa_source:"+pid,"sourcePlayerId":pid,"name":r.get("player"),"teamId":tid,"ncaaTeamId":ncaa_tid,"stats":stats,"derivedFields":["reb"] if stats["reb"] is not None else [],"minutesReported":r.get("mins"),"sourceMinutesUnitUnverified":True})
    for tid,score in ((g["homeId"],g["homeScore"]),(g["awayId"],g["awayScore"])):
        values=[r["stats"]["pts"] for r in selected if r["teamId"]==tid]
        if not values or any(v is None for v in values) or sum(values)!=score:issues.add("player_points_conflict:"+tid)
    return sorted(issues),selected
def main():
    baseline={r["year"]:r for r in read(ROOT/"manifest.json")["coverage"]}
    total=collections.Counter();reports=[]
    for y in YEARS:
        games=base_archive(y,baseline[y])
        schedule,sm=download(y,"schedule");players,pm=download(y,"player_box");teams,tm=download(y,"team_box")
        all_contests=set(schedule)|set(players)|set(teams)
        links={};mapped=collections.defaultdict(list);status=collections.Counter();candidates=[];exceptions=[]
        for cid in all_contests:
            rows=players.get(cid,[])+teams.get(cid,[])
            ids={ident(r.get("espn_game_id")) for r in rows}
            if len(ids)==1 and None not in ids:
                gid=next(iter(ids));links[cid]=gid;mapped[gid].append(cid)
            else:status["unlinked_or_conflicting_embedded_id"]+=1
        for cid in sorted(all_contests):
            gid=links.get(cid)
            if not gid:continue
            if len(mapped[gid])!=1:status["duplicate_espn_game_link"]+=1;continue
            if gid not in games:status["embedded_id_not_in_original_season"]+=1;continue
            g=games[gid];sc=schedule.get(cid,[]);ps=players.get(cid,[]);ts=teams.get(cid,[])
            reasons=[]
            if len(sc)!=1:reasons.append("schedule_row_count")
            else:
                r=sc[0]
                if dateval(r.get("game_date"))!=g["date"]:reasons.append("schedule_date_conflict")
                if (integer(r.get("home_score")),integer(r.get("away_score")))!=(g["homeScore"],g["awayScore"]):reasons.append("schedule_score_conflict")
            if any((ident(r.get("home_espn_team_id")),ident(r.get("away_espn_team_id")))!=(g["homeId"],g["awayId"]) for r in ps+ts):reasons.append("orientation_conflict")
            if len(ts)!=2 or {ident(r.get("team_espn_team_id")) for r in ts}!={g["homeId"],g["awayId"]}:reasons.append("team_box_identity_conflict")
            else:
                for r in ts:
                    tid=ident(r["team_espn_team_id"]);own,opp=(g["homeScore"],g["awayScore"]) if tid==g["homeId"] else (g["awayScore"],g["homeScore"])
                    if (integer(r.get("pts")),integer(r.get("d_pts")))!=(own,opp):reasons.append("team_box_score_conflict")
            if reasons:
                status["game_identity_review"]+=1
                if not points_match(g):exceptions.append({"espnGameId":gid,"ncaaContestId":cid,"issues":sorted(set(reasons))})
                continue
            status["exact_game_match"]+=1
            if points_match(g):
                status["existing_score_reconciled_retained"]+=1;continue
            reason="missing_player_box" if not g["players"] else "original_score_conflict"
            status["target_"+reason]+=1
            issues,selected=validate_players(ps,g)
            if issues:
                status["candidate_player_review"]+=1;exceptions.append({"espnGameId":gid,"ncaaContestId":cid,"reason":reason,"issues":issues,"sourcePlayerRows":len(ps)})
                continue
            status["recovered_candidate" if reason=="missing_player_box" else "replacement_candidate"]+=1
            status["candidate_player_rows"]+=len(selected)
            candidates.append({"espnGameId":gid,"ncaaContestId":cid,"year":y,"game":{k:g[k] for k in ("id","date","homeId","awayId","home","away","homeScore","awayScore","phase")},"phaseProvenance":"inherited_existing_ESPN_archive_not_independently_verified","reason":reason,"originalPlayerRows":len(g["players"]),"players":selected,"sourceTeamRows":ts,"playerIdNamespace":"ncaa_source_not_ESPN","productionPromotionAllowed":False})
        assert status["exact_game_match"]==status["existing_score_reconciled_retained"]+status["target_missing_player_box"]+status["target_original_score_conflict"]
        assert len(candidates)==status["recovered_candidate"]+status["replacement_candidate"]
        assert len({g["espnGameId"] for g in candidates})==len(candidates)
        report={"year":y,"sourceContests":len(all_contests),"existingGames":len(games),"counts":dict(status),"sources":[sm,pm,tm]}
        reports.append(report);total.update(status)
        put(OUT/"seasons"/f"{y}.json",{"report":report,"candidates":candidates,"exceptions":exceptions})
        print("NCAAB_NCAA_RECONCILIATION",json.dumps({"year":y,"sourceContests":len(all_contests),"counts":dict(status)},sort_keys=True),flush=True)
    result={"schema":1,"totals":dict(total),"seasons":reports,"productionPromotionAllowed":False,"sourceAttribution":"SportsDataverse ncaa-mbb-hoops-data, sourced from stats.ncaa.org; producer repository CC BY 4.0","policy":"Stage candidates only for unique embedded ESPN game IDs, exact oriented ESPN team IDs, schedule date, both final scores, reciprocal team box scores and individually reconciled player rows. NCAA player identities remain source-native; no career merge. Existing valid scoring boxes retained. Total rebounds derived only from both observed components. Missing metrics remain null. Competition phase inherited from original ESPN archive. Source rights and completeness remain subject to review."}
    put(OUT/"manifest.json",result)
    print("NCAAB_NCAA_RECONCILIATION_TOTALS",json.dumps(dict(total),sort_keys=True),flush=True)
if __name__=="__main__":main()
