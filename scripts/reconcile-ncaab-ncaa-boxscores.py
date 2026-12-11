#!/usr/bin/env python3
"""Audit NCAA-origin contests against ESPN archive and stage exact, score-reconciled recovery candidates."""
import collections,csv,datetime,gzip,hashlib,io,json,pathlib,decimal,urllib.request,unicodedata
ROOT=pathlib.Path("historical-data/ncaab-gamebook")
OUT=pathlib.Path("ncaab-ncaa-reconciliation")
BASE="https://github.com/sportsdataverse/sportsdataverse-data/releases/download/"
YEARS=tuple(range(2010,2028))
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
def validate_players(rows,g,source_team_map=None):
    issues=set();selected=[];seen=set()
    for r in rows:
        pid=str(r.get("player_id") or "").strip();tid=ident(r.get("team_espn_team_id"));ncaa_tid=ident(r.get("team_ncaa_team_id"))
        if source_team_map is not None:tid=source_team_map.get(team_key(r.get("team")))
        if not pid or pid.lower() in ("na","null","nan","none","0"):issues.add("missing_source_player_identity");continue
        if tid not in (g["homeId"],g["awayId"]) or (source_team_map is None and not ncaa_tid):issues.add("player_team_identity_conflict");continue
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
        selected.append({"playerId":"ncaa_source:"+pid,"sourcePlayerId":pid,"name":source_display_name(r),"sourceRawName":r.get("player"),"sourceCleanName":r.get("clean_name"),"teamId":tid,"ncaaTeamId":ncaa_tid,"stats":stats,"derivedFields":["reb"] if stats["reb"] is not None else [],"minutesReported":r.get("mins"),"sourceMinutesUnitUnverified":True})
    for tid,score in ((g["homeId"],g["homeScore"]),(g["awayId"],g["awayScore"])):
        values=[r["stats"]["pts"] for r in selected if r["teamId"]==tid]
        if not values or any(v is None for v in values) or sum(values)!=score:issues.add("player_points_conflict:"+tid)
    return sorted(issues),selected
def team_key(v):
    if v is None:return None
    value=" ".join(str(v).casefold().split())
    return value if value and value not in ("na","nan","none","null") else None

def source_display_name(row):
    clean=str(row.get("clean_name") or "").strip()
    if clean and clean.casefold() not in ("na","nan","null","none","."):
        return clean
    raw=str(row.get("player") or "").strip()
    # No fuzzy matching or guessing punctuation for absent clean names.
    return raw if raw and raw.casefold() not in ("na","nan","null","none",".") else None

def player_name(v):
    if not v:return None
    # Keep punctuation, suffixes and token order; normalize accents and whitespace only.
    normalized=" ".join("".join(c for c in unicodedata.normalize("NFKD",str(v).casefold()) if not unicodedata.combining(c)).split())
    # Explicit Last, First source formatting; do not reorder unpunctuated names.
    if normalized.count(",")==1:
        last,first=(x.strip() for x in normalized.split(","))
        if first and last and first not in ("jr.","sr.","jr","sr","ii","iii","iv"):
            normalized=first+" "+last
    return normalized or None

class PlayerCrosswalk:
    def __init__(self):
        self.forward=collections.defaultdict(lambda:collections.defaultdict(set))
        self.reverse=collections.defaultdict(lambda:collections.defaultdict(set))
        self.names=collections.defaultdict(set)
        self.espn_names=collections.defaultdict(set)
        self.observations=collections.Counter()
        self.diagnostics=collections.Counter()
        self.examples={}
        self.metric_disagreements=collections.Counter()
        self.diagnostics_by_year=collections.defaultdict(collections.Counter)
    def observe(self,y,g,rows,team_map=None):
        # Only score-reconciled original games provide identity evidence.
        if not points_match(g):return
        d=self.diagnostics_by_year[y]
        d["observed_games"]+=1
        original=collections.defaultdict(list);alternate=collections.defaultdict(list)
        d["original_player_rows"]+=len(g["players"])
        d["alternate_player_rows"]+=len(rows)
        if y not in self.examples and rows and g["players"]:
            self.examples[y]={"gameId":g["id"],"originalNames":[p.get("name") for p in g["players"][:3]],"sourceNames":[{"player":r.get("player"),"cleanName":r.get("clean_name"),"sourcePlayerId":r.get("player_id"),"team":r.get("team"),"gameDate":r.get("game_date")} for r in rows[:3]]}
        for p in g["players"]:
            name=player_name(p.get("name"))
            if name:original[(p["teamId"],name)].append(p)
        for r in rows:
            pid=str(r.get("player_id") or "").strip()
            if not pid or pid.lower() in ("na","null","nan","none","0"):
                d["missing_source_id"]+=1;continue
            tid=team_map.get(team_key(r.get("team"))) if team_map is not None else ident(r.get("team_espn_team_id"))
            name=player_name(source_display_name(r))
            if tid not in (g["homeId"],g["awayId"]):d["source_team_mismatch"]+=1;continue
            if not name:d["missing_source_name"]+=1;continue
            if dateval(r.get("game_date"))!=g["date"]:d["source_date_mismatch"]+=1;continue
            if tid in (g["homeId"],g["awayId"]) and name and dateval(r.get("game_date"))==g["date"]:
                d["eligible_source_rows"]+=1
                alternate[(tid,name)].append(r)
                self.names[pid].add(name)
        for key,src in alternate.items():
            dest=original.get(key,[])
            if not dest:d["name_not_found_same_team"]+=len(src);continue
            if len(src)!=1 or len(dest)!=1:d["ambiguous_name_match"]+=len(src);continue
            d["unique_name_match"]+=1
            r,p=src[0],dest[0];pid=str(r["player_id"]).strip();eid=ident(p.get("id"))
            if not eid:continue
            self.espn_names[eid].add(key[1])
            common=[]
            for metric in ("pts","fgm","fga","ftm","fta","fg3m","fg3a","ast","oreb","dreb","pf"):
                a=integer(r.get(FIELDS[metric]));b=integer(p.get("stats",{}).get(metric))
                if a is not None and b is not None:common.append((metric,a,b))
            if len(common)<6 or not any(k=="pts" for k,a,b in common):d["insufficient_shared_metrics"]+=1;continue
            if any(a!=b for k,a,b in common):
                d["stat_fingerprint_conflict"]+=1
                for k,a,b in common:
                    if a!=b:self.metric_disagreements[k]+=1
                continue
            # Avoid all-zero stat lines as identity evidence.
            if not any(a>0 for k,a,b in common):d["zero_only_fingerprint"]+=1;continue
            d["exact_fingerprint_match"]+=1
            key_game=(y,g["id"])
            self.forward[pid][eid].add(key_game);self.reverse[eid][pid].add(key_game)
            self.observations[y]+=1
    def accepted(self,pid):
        edges=self.forward.get(pid,{})
        if len(edges)!=1:return None
        eid,fixtures=next(iter(edges.items()))
        if len(fixtures)<3 or set(self.reverse[eid])!={pid}:return None
        # A provider ID appearing with multiple normalized names is held for review.
        if len(self.names[pid])!=1 or len(self.espn_names[eid])!=1:return None
        if self.names[pid]!=self.espn_names[eid]:return None
        return eid,fixtures
    def finish(self,candidates):
        linked=[];unlinked=[];totals=collections.Counter();by_year=collections.defaultdict(collections.Counter);seen=set()
        for game in candidates:
            gid=game["espnGameId"];assert gid not in seen;seen.add(gid)
            output=[];ids=set();complete=True
            for p in game["players"]:
                pid=p["sourcePlayerId"];match=self.accepted(pid)
                if match and player_name(p.get("name")) not in self.names[pid]:match=None
                if match:
                    eid,fixtures=match
                    # No target game may be its own identity evidence.
                    assert (game["year"],gid) not in fixtures
                    if eid in ids:complete=False
                    ids.add(eid)
                    output.append({**p,"espnPlayerIdCandidate":eid,"identitySupportGames":len(fixtures),"identityStatus":"cross_validated_candidate"})
                    totals["linkedPlayerRows"]+=1;by_year[game["year"]]["linkedPlayerRows"]+=1
                else:
                    complete=False;output.append({**p,"espnPlayerIdCandidate":None,"identityStatus":"source_only_review"})
                    totals["unlinkedPlayerRows"]+=1;by_year[game["year"]]["unlinkedPlayerRows"]+=1
            rec={**game,"players":output,"allPlayerIdentitiesCrossValidated":complete,"productionPromotionAllowed":False}
            if complete:
                linked.append(rec);totals["allPlayersLinkedGames"]+=1;by_year[game["year"]]["allPlayersLinkedGames"]+=1
            else:
                unlinked.append(rec);totals["gamesWithUnlinkedPlayers"]+=1;by_year[game["year"]]["gamesWithUnlinkedPlayers"]+=1
        assert len(linked)+len(unlinked)==len(candidates)
        assert totals["linkedPlayerRows"]+totals["unlinkedPlayerRows"]==sum(len(g["players"]) for g in candidates)
        mappings=[]
        for pid in sorted(self.forward):
            result=self.accepted(pid)
            if result:
                eid,fixtures=result
                mappings.append({"sourcePlayerId":pid,"espnPlayerIdCandidate":eid,"supportGames":len(fixtures),"supportSeasons":sorted({y for y,gid in fixtures}),"status":"cross_validated_candidate"})
        put(OUT/"player-crosswalk.json",{"mappings":mappings,"productionPromotionAllowed":False})
        put(OUT/"fully-linked-box-review.json",linked)
        put(OUT/"partially-linked-box-review.json",unlinked)
        for d in self.diagnostics_by_year.values():self.diagnostics.update(d)
        diagnostic={"totals":dict(self.diagnostics),"metricDisagreements":dict(self.metric_disagreements),"byYear":[{"year":y,**d} for y,d in sorted(self.diagnostics_by_year.items())],"examples":self.examples,"productionPromotionAllowed":False}
        put(OUT/"player-crosswalk-diagnostics.json",diagnostic)
        print("NCAAB_PLAYER_IDENTITY_DIAGNOSTICS",json.dumps({k:v for k,v in diagnostic.items() if k!="examples"},sort_keys=True),flush=True)
        print("NCAAB_PLAYER_IDENTITY_NAME_FORMATS",json.dumps(self.examples,sort_keys=True),flush=True)
        report={"candidateGames":len(candidates),"crossValidatedIdentityLinks":len(mappings),"observedSourceIdentities":len(self.forward),"identityEvidenceRowsByYear":dict(self.observations),"totals":dict(totals),"coverage":[{"year":y,**v} for y,v in sorted(by_year.items())],"productionPromotionAllowed":False,"policy":"Exact normalized same-game same-team names using the source-provided clean_name when present (raw name retained), at least six agreeing observed box fields including points, nonzero evidence, at least three distinct already score-reconciled games, bidirectional unique IDs and no competing name variants. Candidate games never supply identity evidence. No official player identity merge; unmatched identities remain source-native. No synthetic statistics."}
        put(OUT/"player-crosswalk-report.json",report)
        print("NCAAB_PLAYER_CROSSWALK",json.dumps(report,sort_keys=True),flush=True)

def held_out_fallback(y,games,schedule,players,teams,mapped,crosswalk):
    """Separate review pool: date and oriented scores + held-out team name identity.
    Never override a contradictory embedded game or team ID.
    """
    old=collections.defaultdict(list);new=collections.defaultdict(list)
    for gid,g in games.items():
        old[(g["date"],g["homeScore"],g["awayScore"])].append(gid)
    for cid,rs in schedule.items():
        if len(rs)!=1:continue
        r=rs[0]
        if not dateval(r.get("game_date")):continue
        new[(dateval(r["game_date"]),integer(r.get("home_score")),integer(r.get("away_score")))].append(cid)
    matches={};forward=collections.defaultdict(lambda:collections.defaultdict(set));reverse=collections.defaultdict(lambda:collections.defaultdict(set))
    for key,cids in new.items():
        gids=old.get(key,[])
        if len(cids)!=1 or len(gids)!=1:continue
        cid=cids[0];gid=gids[0];g=games[gid];r=schedule[cid][0]
        h,a=team_key(r.get("home")),team_key(r.get("away"))
        if not h or not a or h==a:continue
        rows=players.get(cid,[])+teams.get(cid,[])
        if not rows:continue
        if any(ident(x.get("espn_game_id")) not in (None,gid) for x in rows):continue
        if any(ident(x.get("home_espn_team_id")) not in (None,g["homeId"]) or ident(x.get("away_espn_team_id")) not in (None,g["awayId"]) for x in rows):continue
        pairs={h:g["homeId"],a:g["awayId"]}
        if any(team_key(x.get("team")) not in pairs or ident(x.get("team_espn_team_id")) not in (None,pairs.get(team_key(x.get("team")))) for x in rows):continue
        matches[cid]=(gid,pairs)
        for name,tid in pairs.items():
            forward[name][tid].add(cid);reverse[tid][name].add(cid)
    def support(name,tid,cid):
        a={k:v-{cid} for k,v in forward[name].items() if v-{cid}}
        b={k:v-{cid} for k,v in reverse[tid].items() if v-{cid}}
        n=len(a.get(tid,set()))
        return set(a)=={tid} and set(b)=={name} and n>=5,n
    counts=collections.Counter();candidates=[];review=[]
    counts["unique_date_oriented_score_matches"]=len(matches)
    for cid,(gid,pairs) in sorted(matches.items()):
        if gid in mapped:
            counts["embedded_link_exists_not_replaced"]+=1;continue
        g=games[gid]
        checks=[support(name,tid,cid) for name,tid in pairs.items()]
        if not all(ok for ok,n in checks):
            counts["insufficient_held_out_team_mapping"]+=1;continue
        counts["held_out_team_mapping_pass"]+=1
        if points_match(g):
            counts["existing_score_reconciled_retained"]+=1
            crosswalk.observe(y,g,players.get(cid,[]),pairs)
            continue
        reason="missing_player_box" if not g["players"] else "original_score_conflict"
        counts["target_"+reason]+=1
        ts=teams.get(cid,[]);ps=players.get(cid,[]);issues=[]
        if len(ts)!=2 or {pairs.get(team_key(x.get("team"))) for x in ts}!={g["homeId"],g["awayId"]}:issues.append("team_box_identity_conflict")
        else:
            for r in ts:
                tid=pairs[team_key(r.get("team"))];own,opp=(g["homeScore"],g["awayScore"]) if tid==g["homeId"] else (g["awayScore"],g["homeScore"])
                if (integer(r.get("pts")),integer(r.get("d_pts")))!=(own,opp):issues.append("team_box_score_conflict")
        player_issues,selected=validate_players(ps,g,source_team_map=pairs);issues+=player_issues
        evidence={"espnGameId":gid,"ncaaContestId":cid,"year":y,"reason":reason,"teamNameToEspnId":pairs,"heldOutSupport":[{"sourceTeamName":name,"espnTeamId":tid,"otherFixtures":support(name,tid,cid)[1]} for name,tid in pairs.items()],"game":{k:g[k] for k in ("id","date","phase","homeId","awayId","home","away","homeScore","awayScore")},"phaseProvenance":"inherited_original_archive","productionPromotionAllowed":False}
        if issues:
            counts["player_or_team_review"]+=1
            for issue in set(issues):counts["review_issue:"+issue.split(":")[0]]+=1
            review.append({**evidence,"issues":sorted(set(issues)),"sourcePlayerRows":len(ps)});continue
        counts["held_out_recovery_candidate"]+=1;counts["candidate_player_rows"]+=len(selected)
        counts["accepted_candidate_reason:"+reason]+=1
        candidates.append({**evidence,"players":selected,"sourceTeamRows":ts,"playerIdNamespace":"ncaa_source_not_ESPN","status":"cross_validated_review_candidate_not_independent"})
    assert len({r["espnGameId"] for r in candidates})==len(candidates)
    return dict(counts),candidates,review

def main():
    baseline={r["year"]:r for r in read(ROOT/"manifest.json")["coverage"]}
    total=collections.Counter();fallback_total=collections.Counter();reports=[];crosswalk=PlayerCrosswalk();all_candidates=[]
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
                status["existing_score_reconciled_retained"]+=1
                crosswalk.observe(y,g,ps)
                continue
            reason="missing_player_box" if not g["players"] else "original_score_conflict"
            status["target_"+reason]+=1
            issues,selected=validate_players(ps,g)
            if issues:
                status["candidate_player_review"]+=1
                for issue in set(issues):status["review_issue:"+issue.split(":")[0]]+=1
                exceptions.append({"espnGameId":gid,"ncaaContestId":cid,"reason":reason,"issues":issues,"sourcePlayerRows":len(ps)})
                continue
            status["recovered_candidate" if reason=="missing_player_box" else "replacement_candidate"]+=1
            status["candidate_player_rows"]+=len(selected)
            candidates.append({"espnGameId":gid,"ncaaContestId":cid,"year":y,"game":{k:g[k] for k in ("id","date","homeId","awayId","home","away","homeScore","awayScore","phase")},"phaseProvenance":"inherited_existing_ESPN_archive_not_independently_verified","reason":reason,"originalPlayerRows":len(g["players"]),"players":selected,"sourceTeamRows":ts,"playerIdNamespace":"ncaa_source_not_ESPN","productionPromotionAllowed":False})
        assert status["exact_game_match"]==status["existing_score_reconciled_retained"]+status["target_missing_player_box"]+status["target_original_score_conflict"]
        assert len(candidates)==status["recovered_candidate"]+status["replacement_candidate"]
        assert len({g["espnGameId"] for g in candidates})==len(candidates)
        fallback,fc,fr=held_out_fallback(y,games,schedule,players,teams,mapped,crosswalk)
        all_candidates.extend(candidates+fc)
        fallback_total.update(fallback)
        put(OUT/"held-out-review"/f"{y}.json",{"year":y,"counts":fallback,"candidates":fc,"exceptions":fr,"productionPromotionAllowed":False})
        print("NCAAB_HELD_OUT_RECONCILIATION",json.dumps({"year":y,"counts":fallback},sort_keys=True),flush=True)
        report={"year":y,"sourceContests":len(all_contests),"existingGames":len(games),"counts":dict(status),"heldOutReview":fallback,"sources":[sm,pm,tm]}
        reports.append(report);total.update(status)
        put(OUT/"seasons"/f"{y}.json",{"report":report,"candidates":candidates,"exceptions":exceptions})
        print("NCAAB_NCAA_RECONCILIATION",json.dumps({"year":y,"sourceContests":len(all_contests),"counts":dict(status)},sort_keys=True),flush=True)
    crosswalk.finish(all_candidates)
    result={"schema":1,"totals":dict(total),"heldOutReviewTotals":dict(fallback_total),"seasons":reports,"productionPromotionAllowed":False,"sourceAttribution":"SportsDataverse ncaa-mbb-hoops-data, sourced from stats.ncaa.org; producer repository CC BY 4.0","policy":"Stage candidates only for unique embedded ESPN game IDs, exact oriented ESPN team IDs, schedule date, both final scores, reciprocal team box scores and individually reconciled player rows. NCAA player identities remain source-native; no career merge. Existing valid scoring boxes retained. Total rebounds derived only from both observed components. Missing metrics remain null. Competition phase inherited from original ESPN archive. Separate held-out review pool requires reciprocal unique date/oriented-score matches and at least five other distinct fixtures supporting each exact source team name mapping in both directions; existing embedded links are never replaced. These are not independent verification or accepted career rows. Source rights and completeness remain subject to review."}
    put(OUT/"manifest.json",result)
    print("NCAAB_HELD_OUT_TOTALS",json.dumps(dict(fallback_total),sort_keys=True),flush=True)
    print("NCAAB_NCAA_RECONCILIATION_TOTALS",json.dumps(dict(total),sort_keys=True),flush=True)
if __name__=="__main__":main()
