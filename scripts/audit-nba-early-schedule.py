#!/usr/bin/env python3
"""Compare early NBA/BAA candidate IDs to an alternate historical final-score schedule."""
import collections,csv,datetime,gzip,hashlib,io,json,pathlib,urllib.request
ROOT=pathlib.Path("historical-data/nba-gamebook")
OUT=pathlib.Path("nba-early-schedule-audit")
SCHEDULE="https://raw.githubusercontent.com/fivethirtyeight/data/4c1ff5e3aef1816ae04af63218015066e186c147/nba-elo/nbaallelo.csv"
PLAYER="https://raw.githubusercontent.com/DrewHoo/nba-comparator/77df095a8d083a18b8ab53747ab787fba3938928/data/history/player_games.csv.gz"
def fetch(url,limit):
    with urllib.request.urlopen(url,timeout=120) as f:raw=f.read(limit+1)
    assert len(raw)<=limit
    return raw,hashlib.sha256(raw).hexdigest()
def key(y,date,phase,scores):return (y,date,phase,tuple(sorted(scores)))
def main():
    old={};old_keys=collections.defaultdict(list)
    for y in range(1947,1955):
        for p in sorted((ROOT/"seasons"/str(y)).glob("[0-9][0-9].json")):
            for row in json.loads(p.read_text())["games"]:
                g=row["game"];gid,date,phase,h,a,hs,away=g
                assert gid not in old
                old[gid]=g;old_keys[key(y,date,phase,(hs,away))].append(gid)
    baseline=json.loads((ROOT/"manifest.json").read_text())["coverage"]
    assert len(old)==sum(baseline[str(y)]["games"] for y in range(1947,1955))
    raw,sh=fetch(SCHEDULE,25000000)
    schedule=collections.defaultdict(list)
    for r in csv.DictReader(io.StringIO(raw.decode("utf-8-sig"))):
        y=int(r["year_id"])
        if not 1947<=y<=1954:continue
        if r["lg_id"] not in ("NBA","BAA"):continue
        date=datetime.datetime.strptime(r["date_game"],"%m/%d/%Y").date().isoformat()
        schedule[r["game_id"]].append({"year":y,"date":date,"phase":"POST" if r["is_playoffs"]=="1" else "REG","team":r["team_id"],"opp":r["opp_id"],"score":int(r["pts"]),"oppScore":int(r["opp_pts"]),"location":r["game_location"]})
    fixtures={};idx=collections.defaultdict(list);counts=collections.Counter()
    for sid,rs in schedule.items():
        assert len(rs)==2,(sid,len(rs))
        a,b=rs
        assert (a["year"],a["date"],a["phase"],a["team"],a["opp"],a["score"],a["oppScore"])==(b["year"],b["date"],b["phase"],b["opp"],b["team"],b["oppScore"],b["score"])
        assert a["score"]!=b["score"]
        fixture={"scheduleId":sid,"year":a["year"],"date":a["date"],"phase":a["phase"],"sides":rs}
        fixtures[sid]=fixture
        idx[key(a["year"],a["date"],a["phase"],(a["score"],b["score"]))].append(fixture)
    raw,ph=fetch(PLAYER,20000000)
    source=collections.defaultdict(list)
    for r in csv.DictReader(io.TextIOWrapper(gzip.GzipFile(fileobj=io.BytesIO(raw)),encoding="utf-8-sig")):
        y=int(r["season"])
        if not 1947<=y<=1954:continue
        source[str(int(r["game"]))].append(r)
    # Learn only unambiguous season-specific team-code correspondences from
    # exact final-score/date/phase matches, never infer from city names.
    code_evidence=collections.defaultdict(collections.Counter)
    eligible={};unmatched=[]
    for gid,rows in source.items():
        first=rows[0];y=int(first["season"]);date=first["date"][:10];phase="POST" if first["post"]=="1" else "REG"
        if len({r["pid"] for r in rows})!=len(rows) or any((int(r["season"]),r["date"][:10],r["post"])!=(y,date,first["post"]) for r in rows):
            counts["sourceScopeOrDuplicateConflict"]+=1;continue
        sides=collections.defaultdict(list)
        for r in rows:sides[r["team"]].append(r)
        if len(sides)!=2 or any(not r["pts"] for r in rows):
            counts["sourceIncomplete"]+=1;continue
        t1,t2=sides
        if any(r["opp"]!=t2 for r in sides[t1]) or any(r["opp"]!=t1 for r in sides[t2]):
            counts["sourceOpponentConflict"]+=1;continue
        scores={t:sum(int(r["pts"]) for r in rr) for t,rr in sides.items()}
        if len(set(scores.values()))!=2:counts["sourceTiedSum"]+=1;continue
        k=key(y,date,phase,scores.values());matches=idx.get(k,[])
        if len(matches)!=1:
            counts["ambiguousOrUnmatchedSchedule"]+=1;continue
        f=matches[0];map_score={r["score"]:r["team"] for r in f["sides"]}
        pairs=[(t,map_score[s]) for t,s in scores.items()]
        eligible[gid]=(f,k,pairs)
        # Require at least two distinct prior archived game matches for mapping;
        # use only already-present game IDs, not the candidate being admitted.
        if gid in old and old_keys[k]==[gid]:
            for src,dst in pairs:code_evidence[(y,src)][dst]+=1
    mapped={k:next(iter(v)) for k,v in code_evidence.items() if len(v)==1 and sum(v.values())>=2}
    # Reverse uniqueness avoids conflating two provider codes for distinct teams.
    reverse=collections.defaultdict(set)
    for (y,src),dst in mapped.items():reverse[(y,dst)].add(src)
    mapped={k:v for k,v in mapped.items() if len(reverse[(k[0],v)])==1}
    # Additional mapping evidence from distinct fixtures. Exclude every fixture
    # with ambiguous source identity and evaluate each target on held-out evidence.
    fixture_frequency=collections.Counter(f['scheduleId'] for f,k,pairs in eligible.values())
    broad_forward=collections.defaultdict(dict)
    broad_reverse=collections.defaultdict(collections.defaultdict)
    for gid,(f,k,pairs) in eligible.items():
        sid=f['scheduleId'];y=f['year']
        if fixture_frequency[sid]!=1:continue
        for src,dst in pairs:
            broad_forward[(y,src)].setdefault(dst,set()).add(sid)
            broad_reverse[(y,dst)].setdefault(src,set()).add(sid)
    def held_out_mapping(y,src,dst,sid):
        forward={k:v-{sid} for k,v in broad_forward[(y,src)].items() if v-{sid}}
        reverse={k:v-{sid} for k,v in broad_reverse[(y,dst)].items() if v-{sid}}
        n=len(forward.get(dst,set()))
        return set(forward)=={dst} and set(reverse)=={src} and n>=5,n
    by_year=collections.defaultdict(collections.Counter);candidates=[];review=[];held_out=[]
    candidate_schedule=collections.Counter(f["scheduleId"] for gid,(f,k,pairs) in eligible.items())
    for gid,rows in source.items():
        if gid in old:continue
        y=int(rows[0]["season"]);c=by_year[y];c["sourceOnlyIds"]+=1
        if gid not in eligible:
            c["unmatchedOrConflicted"]+=1;continue
        f,k,pairs=eligible[gid];reasons=[]
        if old_keys.get(k):reasons.append("possible_existing_archive_overlap")
        if candidate_schedule[f["scheduleId"]]!=1:reasons.append("multiple_source_game_ids_for_schedule")
        prior_ok=all(mapped.get((y,src))==dst for src,dst in pairs)
        held_checks=[held_out_mapping(y,src,dst,f["scheduleId"]) for src,dst in pairs]
        if not prior_ok:reasons.append("insufficient_team_code_crosswalk")
        record={"sourceGameId":gid,"scheduleId":f["scheduleId"],"year":y,"date":f["date"],"phase":f["phase"],"teams":[{"sourceTeamCode":src,"scheduleTeamCode":dst} for src,dst in pairs],"scoreAndLocation":[{"teamCode":r["team"],"points":r["score"],"location":r["location"]} for r in f["sides"]],"reasons":reasons}
        if reasons==["insufficient_team_code_crosswalk"] and all(ok for ok,n in held_checks):
            held_out.append({**record,"heldOutDistinctFixtureSupport":[n for ok,n in held_checks],"status":"cross_validation_candidate_not_independent","productionPromotionAllowed":False})
            c["heldOutMappingReviewCandidates"]+=1
        if reasons:
            review.append(record);c["identityReview"]+=1
            for reason in reasons:c[reason]+=1
        else:
            candidates.append(record);c["scheduleCorroboratedCandidate"]+=1
    totals=collections.Counter()
    for c in by_year.values():totals.update(c)
    assert totals["sourceOnlyIds"]==totals["unmatchedOrConflicted"]+totals["identityReview"]+totals["scheduleCorroboratedCandidate"]
    assert len({r["scheduleId"] for r in candidates})==len(candidates)
    report={"schema":1,"scheduleSource":SCHEDULE,"scheduleSha256":sh,"scheduleAttribution":"FiveThirtyEight historical NBA Elo; game information from Basketball-Reference.com; repository CC BY 4.0","playerSource":PLAYER,"playerSha256":ph,"scheduleGames":len(fixtures),"existingGames":len(old),"sourceGameIds":len(source),"teamSeasonCodeMappings":len(mapped),"heldOutMappingCandidates":len(held_out),"sourceDiagnostics":dict(counts),"totals":dict(totals),"coverage":[{"year":y,**c} for y,c in sorted(by_year.items())],"productionPromotionAllowed":False,"policy":"Historical schedule corroboration only. Candidate game identity requires unique date, phase, scores, team codes supported by at least two existing game matches, and no possible original archive overlap. Held-out mappings require five other distinct unique schedule fixtures and bidirectional code uniqueness; these are separate review candidates, not independent evidence or approved additions. No player rows copied from unlicensed supplemental repository. Neutral site labels preserved. No new game publication or official completeness claim."}
    OUT.mkdir(exist_ok=True)
    for name,obj in (("manifest",report),("schedule-candidates",candidates),("identity-review",review),("held-out-mapping-review",held_out)):
        (OUT/(name+".json")).write_text(json.dumps(obj,ensure_ascii=False,separators=(",",":"))+"\n")
    print("NBA_EARLY_SCHEDULE_AUDIT",json.dumps(report,sort_keys=True),flush=True)
if __name__=="__main__":main()
