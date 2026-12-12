#!/usr/bin/env python3
"""Corroborate NBA identity candidates with overlapping games and stage priority supplements."""
import collections,csv,gzip,hashlib,io,json,pathlib,re,zipfile
CROSS=pathlib.Path("nba-game-crosswalk-staging")
CAND=pathlib.Path("nba-cross-source-coverage-audit")
OLD=pathlib.Path("nba-missing-player-games-staging")
ESPN=pathlib.Path("nba-season-stats-staging")
REC=pathlib.Path("nba-priority-recovery-staging")
EXTRA=pathlib.Path("nba-priority-missing-team-recovery-staging")
OUT=pathlib.Path("nba-priority-player-identity-staging")
FIELDS={"points":"points","assists":"assists","rebounds":"reboundsTotal","offRebounds":"reboundsOffensive","defRebounds":"reboundsDefensive","steals":"steals","blocks":"blocks","turnovers":"turnovers","fouls":"foulsPersonal","fgMade":"fieldGoalsMade","fgAttempts":"fieldGoalsAttempted","threeMade":"threePointersMade","threeAttempts":"threePointersAttempted","ftMade":"freeThrowsMade","ftAttempts":"freeThrowsAttempted"}
def read(p):
    with gzip.open(p,"rt",encoding="utf-8",newline="") as f:yield from csv.DictReader(f)
def write(name,header,rows):
    with gzip.open(OUT/name,"wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(header);w.writerows(rows)
def number(v):
    s=str(v if v is not None else "").strip()
    return int(s.split(".")[0]) if re.fullmatch(r"\d+(?:\.0+)?",s) else None
def ident(v):
    x=number(v);return str(x) if x else ""
def sha(p):
    h=hashlib.sha256()
    with p.open("rb") as f:
        for chunk in iter(lambda:f.read(1024*1024),b""):h.update(chunk)
    return h.hexdigest()
def records(p):
    if zipfile.is_zipfile(p):
        with zipfile.ZipFile(p) as z:
            ns=[n for n in z.namelist() if pathlib.PurePosixPath(n).name=="PlayerStatistics.csv"];assert len(ns)==1
            assert z.getinfo(ns[0]).file_size<=2_500_000_000
            with z.open(ns[0]) as f:yield from csv.DictReader(io.TextIOWrapper(f,encoding="utf-8-sig",newline=""))
    else:
        with p.open(encoding="utf-8-sig",newline="") as f:yield from csv.DictReader(f)
def main():
    OUT.mkdir(exist_ok=True)
    c=json.loads((CROSS/"manifest.json").read_text());a=json.loads((CAND/"manifest.json").read_text())
    o=json.loads((OLD/"manifest.json").read_text());m=json.loads((ESPN/"manifest.json").read_text())
    r=json.loads((REC/"manifest.json").read_text());x=json.loads((EXTRA/"manifest.json").read_text())
    assert c["sourceVersion"]==o["sourceVersion"]==573 and a["oneToOneNameSeasonCandidates"]==2901 and m["league"]=="NBA"
    assert r["approvedSupplementGames"]==1832 and x["approvedSupplementGames"]==81
    p=OLD/"source-player-download";assert sha(p)==o["sourcePlayerDownloadSHA256"]
    candidates={};reverse={}
    for z in read(CAND/"identity-candidates.csv.gz"):
        e,n=z["espnAthleteId"],z["nbaPersonIdCandidate"]
        assert e not in candidates and n not in reverse
        candidates[e]=(n,z["nbaName"]);reverse[n]=e
    assert len(candidates)==2901
    links={};oldgames=set()
    for z in read(CROSS/"game-crosswalk.csv.gz"):
        if z["status"]!="exact_one_to_one_candidate":continue
        e,n=z["espnGameId"],z["nbaGameId"];assert e not in links and n not in oldgames
        links[e]=z;oldgames.add(n)
    # Keep only original observed numeric player rows; no use of staged supplement as identity evidence.
    observed={};bad=set();issues=collections.Counter()
    for z in records(p):
        g,n,t=ident(z.get("gameId")),ident(z.get("personId")),ident(z.get("playerteamId"))
        if g not in oldgames or n not in reverse or not t:continue
        comment=str(z.get("comment") or "").lower()
        if any(k in comment for k in ("dnp","did not play","did not dress","inactive","not with team","suspended")):continue
        if number(z.get("points")) is None:continue
        key=(g,n)
        if key in observed:bad.add(key);continue
        observed[key]=(t,tuple(number(z.get(v)) for v in FIELDS.values()))
    for key in bad:observed.pop(key,None)
    issues["duplicate_old_keys"]=len(bad)
    evidence=collections.defaultdict(collections.Counter);seasons=collections.defaultdict(set)
    seen=set()
    for z in read(ESPN/"game-box-facts.csv.gz"):
        e,pid=z["gameId"],z["athleteId"]
        if z["dataset"]!="player_box" or e not in links or pid not in candidates:continue
        g=links[e];n=candidates[pid][0];k=(g["nbaGameId"],n)
        if k not in observed:continue
        assert (e,pid) not in seen;seen.add((e,pid))
        t,vals=observed[k];expected=g["nbaHomeTeam"] if z["teamId"]==g["espnHomeTeam"] else g["nbaAwayTeam"] if z["teamId"]==g["espnAwayTeam"] else ""
        ev=evidence[pid]
        if (z["season"],z["sourceSeasonType"])!=(g["season"],g["sourceSeasonType"]) or t!=expected:
            ev["team_or_game_conflicts"]+=1;continue
        pairs=[(v,number(z.get(metric))) for metric,v in zip(FIELDS,vals) if v is not None and number(z.get(metric)) is not None]
        if len(pairs)<8:ev["insufficient_metrics"]+=1;continue
        eq=sum(a==b for a,b in pairs);ev["compared_games"]+=1;ev["compared_metrics"]+=len(pairs);ev["equal_metrics"]+=eq
        # Require meaningful nonzero line, not merely coincidentally matching zeros.
        if eq==len(pairs) and sum(a>0 for a,b in pairs)>=3:
            ev["exact_informative_games"]+=1;seasons[pid].add(z["season"])
    strong={};status=collections.Counter()
    def identity_rows():
        for e,(n,name) in sorted(candidates.items()):
            v=evidence[e]
            label="corroborated_candidate" if v["exact_informative_games"]>=3 and not v["team_or_game_conflicts"] and v["equal_metrics"]*100>=95*v["compared_metrics"] else "insufficient_or_conflicting_evidence"
            status[label]+=1
            if label=="corroborated_candidate":strong[e]=n
            yield (e,n,name,v["compared_games"],v["exact_informative_games"],v["compared_metrics"],v["equal_metrics"],v["team_or_game_conflicts"],"|".join(sorted(seasons[e])),label)
    write("player-identity-audit.csv.gz",["espnAthleteId","nbaPersonIdCandidate","name","comparedGames","exactInformativeGames","comparedMetrics","equalMetrics","teamOrGameConflicts","corroboratingSeasons","status"],identity_rows())
    assert strong
    counts=collections.Counter();gameids=set();keys=set();unresolved=set();canonical=set();byyear=collections.Counter()
    def supplement_rows():
        for folder,filename in ((REC,"score-reconciled-supplement.csv.gz"),(EXTRA,"supplement-player-facts.csv.gz")):
            for z in read(folder/filename):
                e,n,pid=z["espnGameId"],z["nbaGameId"],z["espnAthleteId"]
                key=(n,pid);assert key not in keys;keys.add(key);gameids.add(n)
                person=strong.get(pid,"")
                label="corroborated_candidate" if person else "unresolved_identity"
                if person:canonical.add(person)
                else:unresolved.add(pid)
                counts[label+"_rows"]+=1;counts[label+"_facts"]+=sum(z.get(k,"")!="" for k in FIELDS)
                byyear[(z["season"],label)]+=1
                yield (z["season"],z["sourceSeasonType"],e,n,z["espnTeamId"],z["nbaTeamId"],pid,person,*[z.get(k,"") for k in FIELDS],label)
    write("identity-reconciled-supplements.csv.gz",["season","sourceSeasonType","espnGameId","nbaGameId","espnTeamId","nbaTeamId","espnAthleteId","nbaPersonIdCandidate",*FIELDS,"identityStatus"],supplement_rows())
    assert len(gameids)==1913 and len(keys)==40052 and sum(v for k,v in counts.items() if k.endswith("_facts"))==600780
    report={"sourceVersion":573,"identityCandidateRun":48927832430,"gameCrosswalkRun":48928392920,"priorityRecoveryRuns":[48929952003,48930306684],"identityStatusCounts":dict(status),"recoveredGames":len(gameids),"supplementPlayerRows":len(keys),"corroboratedSupplementPlayerIds":len(canonical),"unresolvedSupplementSourceIds":len(unresolved),"counts":dict(counts),"byYear":{y:{s:n for (yy,s),n in byyear.items() if yy==y} for y in sorted({y for y,s in byyear})},"issues":dict(issues),"productionPromotionAllowed":False,"policy":"Exact name and overlapping season candidate from prior audit; at least three informative same-game exact stat lines with eight or more comparable metrics, no team/game conflict and at least 95% metric agreement. Corroboration is not official identity certification. No automatic production career changes. Unresolved IDs retained separately. Supplements already counted in ESPN facts."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NBA_PRIORITY_PLAYER_IDENTITY",json.dumps(report),flush=True)
if __name__=="__main__":main()
