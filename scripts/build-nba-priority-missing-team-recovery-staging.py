#!/usr/bin/env python3
"""Recover remaining priority NBA games using established season-specific team identifiers."""
import collections,csv,gzip,hashlib,io,json,pathlib,zipfile
CROSS=pathlib.Path("nba-game-crosswalk-staging")
AUDIT=pathlib.Path("nba-priority-season-audit")
REC=pathlib.Path("nba-priority-recovery-staging")
STATS=pathlib.Path("nba-season-stats-staging")
OUT=pathlib.Path("nba-priority-missing-team-recovery-staging")
def read(p):
    with gzip.open(p,"rt",encoding="utf-8",newline="") as f:yield from csv.DictReader(f)
def write(name,header,rows):
    with gzip.open(OUT/name,"wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(header);w.writerows(rows)
def ident(v):
    s=str(v or "").strip()
    if s.endswith(".0"):s=s[:-2]
    return str(int(s)) if s.isdigit() and int(s)>0 else ""
def records(p):
    if zipfile.is_zipfile(p):
        with zipfile.ZipFile(p) as z:
            names=[n for n in z.namelist() if pathlib.PurePosixPath(n).name=="Games.csv"];assert len(names)==1
            with z.open(names[0]) as f:yield from csv.DictReader(io.TextIOWrapper(f,encoding="utf-8-sig",newline=""))
    else:
        with p.open(encoding="utf-8-sig",newline="") as f:yield from csv.DictReader(f)
def main():
    OUT.mkdir(exist_ok=True)
    c=json.loads((CROSS/"manifest.json").read_text());a=json.loads((AUDIT/"manifest.json").read_text());r=json.loads((REC/"manifest.json").read_text());m=json.loads((STATS/"manifest.json").read_text())
    assert c["sourceVersion"]==a["sourceVersion"]==573 and r["approvedSupplementGames"]==1832 and r["remainingTargets"]==81 and m["league"]=="NBA"
    p=CROSS/"source-games-download";assert hashlib.sha256(p.read_bytes()).hexdigest()==c["gamesDownloadSHA256"]
    recovered={x["nbaGameId"] for x in read(REC/"supplement-game-audit.csv.gz") if x["status"]=="score_reconciled_supplement"}
    targets={x["nbaGameId"]:x for x in read(AUDIT/"game-coverage.csv.gz") if x["season"]=="2022" and x["status"]=="no_numeric_participation" and x["nbaGameId"] not in recovered}
    assert len(targets)==81
    forward=collections.defaultdict(collections.Counter);reverse=collections.defaultdict(collections.Counter);used=set()
    for x in read(CROSS/"game-crosswalk.csv.gz"):
        if x["season"]!="2022" or x["status"]!="exact_one_to_one_candidate":continue
        used.add(x["espnGameId"])
        for side in ("Home","Away"):
            e,n=x["espn"+side+"Team"],x["nba"+side+"Team"]
            forward[e][n]+=1;reverse[n][e]+=1
    teammap={e:next(iter(ns)) for e,ns in forward.items() if len(ns)==1 and sum(ns.values())>=5 and len(reverse[next(iter(ns))])==1}
    dates={}
    for x in records(p):
        g=ident(x["gameId"])
        if g in targets:
            dt=x["gameDate"][:10];assert g not in dates
            dates[g]=dt
    assert set(dates)==set(targets)
    def oldkey(g,x):
        return ("2" if x["seasonType"]=="REG" else "3",dates[g],x["homeTeam"],x["awayTeam"],x["homeScore"],x["awayScore"])
    index=collections.defaultdict(set)
    for g,x in targets.items():index[oldkey(g,x)].add(g)
    # Infer the remaining source team correspondence only from exact date/type/score
    # matches with an already established opponent identity. No name similarity.
    evidence=collections.defaultdict(list);observed_names=collections.defaultdict(set)
    remaining=[x for x in read(CROSS/"unmatched-espn-games.csv.gz") if x["season"]=="2022" and x["espnGameId"] not in used]
    for x in remaining:
        eh,ev=x["espnHomeTeam"],x["espnAwayTeam"];h,v=teammap.get(eh),teammap.get(ev)
        if bool(h)==bool(v):continue
        opts=[]
        for g,z in targets.items():
            k=oldkey(g,z)
            if (k[0],k[1],k[4],k[5])!=(x["sourceSeasonType"],x["date"],x["homeScore"],x["awayScore"]):continue
            if h and h!=z["homeTeam"] or v and v!=z["awayTeam"]:continue
            nt=z["awayTeam"] if h else z["homeTeam"]
            if nt in teammap.values():continue
            opts.append((g,nt))
        if len(opts)!=1:continue
        g,nt=opts[0];et=ev if h else eh
        evidence[(et,nt)].append((x["espnGameId"],g,h or v))
        observed_names[(et,nt)].add(x["awayName"] if h else x["homeName"])
    ef=collections.defaultdict(set);er=collections.defaultdict(set)
    for et,nt in evidence:ef[et].add(nt);er[nt].add(et)
    inferred=[]
    for (et,nt),evs in sorted(evidence.items()):
        # Require multiple unique games, opponents, both orientations and no competing mappings.
        eids={e for e,g,o in evs};gids={g for e,g,o in evs};opps={o for e,g,o in evs}
        orientations={targets[g]["homeTeam"]==nt for g in gids}
        if len(ef[et])!=1 or len(er[nt])!=1 or len(eids)!=len(gids) or len(eids)<5 or len(opps)<3 or len(orientations)!=2:continue
        assert et not in teammap and nt not in teammap.values()
        teammap[et]=nt
        inferred.append({"espnTeamId":et,"nbaTeamId":nt,"espnNames":sorted(observed_names[(et,nt)]),"supportingGames":len(eids),"distinctOpponents":len(opps)})
    write("team-identity-evidence.csv.gz",["espnTeamId","nbaTeamId","espnGameId","nbaGameId","knownOpponentId"],((et,nt,e,g,o) for (et,nt),evs in sorted(evidence.items()) for e,g,o in evs))
    candidates={};rev=collections.defaultdict(set);issues=collections.Counter();unmatched=[]
    for x in read(CROSS/"unmatched-espn-games.csv.gz"):
        if x["season"]!="2022" or x["espnGameId"] in used:continue
        h,v=teammap.get(x["espnHomeTeam"]),teammap.get(x["espnAwayTeam"])
        if not h or not v:issues["unmapped_team_pair"]+=1;continue
        key=(x["sourceSeasonType"],x["date"],h,v,x["homeScore"],x["awayScore"])
        matches=index.get(key,set())
        if len(matches)!=1:
            issues["ambiguous_or_no_exact_id_match"]+=1;continue
        g=next(iter(matches));e=x["espnGameId"]
        assert e not in candidates
        candidates[e]=(g,x,h,v);rev[g].add(e)
    candidates={e:x for e,x in candidates.items() if len(rev[x[0]])==1}
    data=collections.defaultdict(list);seen=set();bad=set();points=collections.Counter();teams=collections.defaultdict(set)
    metrics=sorted(m["metricCounts"]["player_box"])
    for x in read(STATS/"game-box-facts.csv.gz"):
        e=x["gameId"]
        if x["dataset"]!="player_box" or e not in candidates:continue
        g,cx,h,v=candidates[e];t=x["teamId"];pid=x["athleteId"]
        if x["season"]!="2022" or x["sourceSeasonType"]!=cx["sourceSeasonType"] or t not in (cx["espnHomeTeam"],cx["espnAwayTeam"]) or not pid or (e,pid) in seen or not x.get("points","").isdigit():
            bad.add(e);issues["invalid_player_row"]+=1;continue
        seen.add((e,pid));data[e].append(x);points[(e,t)]+=int(x["points"]);teams[e].add(t)
    approved=set();status=collections.Counter()
    def audit():
        for e,(g,x,h,v) in sorted(candidates.items()):
            eh,ev=x["espnHomeTeam"],x["espnAwayTeam"]
            label="score_reconciled" if e not in bad and teams[e]=={eh,ev} and (points[(e,eh)],points[(e,ev)])==(int(x["homeScore"]),int(x["awayScore"])) else "unreconciled"
            status[label]+=1
            if label=="score_reconciled":approved.add(e)
            yield (g,e,x["date"],h,v,eh,ev,x["homeScore"],x["awayScore"],points[(e,eh)],points[(e,ev)],label)
    write("game-audit.csv.gz",["nbaGameId","espnGameId","date","nbaHomeTeam","nbaAwayTeam","espnHomeTeam","espnAwayTeam","homeScore","awayScore","homePlayerPoints","awayPlayerPoints","status"],audit())
    counts=collections.Counter();players=set()
    def facts():
        for e in sorted(approved):
            g,x,h,v=candidates[e]
            for z in sorted(data[e],key=lambda z:(z["teamId"],z["athleteId"])):
                counts["playerRows"]+=1;counts["metricFacts"]+=sum(z.get(k,"")!="" for k in metrics);players.add(z["athleteId"])
                yield ("2022",x["sourceSeasonType"],g,e,teammap[z["teamId"]],z["teamId"],z["athleteId"],*[z.get(k,"") for k in metrics])
    write("supplement-player-facts.csv.gz",["season","sourceSeasonType","nbaGameId","espnGameId","nbaTeamId","espnTeamId","espnAthleteId",*metrics],facts())
    write("remaining-targets.csv.gz",["nbaGameId","date","homeTeam","awayTeam","homeScore","awayScore"],((g,dates[g],x["homeTeam"],x["awayTeam"],x["homeScore"],x["awayScore"]) for g,x in sorted(targets.items()) if g not in {candidates[e][0] for e in approved}))
    report={"sourceCrosswalkRun":48928392920,"sourceRecoveryRun":48929952003,"targetGames":len(targets),"seasonTeamIdentityMappings":len(teammap),"inferredTeamMappings":inferred,"matchedCandidates":len(candidates),"approvedSupplementGames":len(approved),"remainingTargets":len(targets)-len(approved),"sourcePlayerIds":len(players),"counts":dict(counts),"statusCounts":dict(status),"issues":dict(issues),"productionPromotionAllowed":False,"policy":"Prior established team identities plus candidate mapping supported by at least five exact games, three known opponents, both home and away orientations, no competing correspondence; identical date, orientation, type and both scores required. Both player point sums must reconcile. No fuzzy dates, no canonical player merge; already counted ESPN facts not added again."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NBA_PRIORITY_MISSING_TEAM_RECOVERY",json.dumps(report),flush=True)
if __name__=="__main__":main()
