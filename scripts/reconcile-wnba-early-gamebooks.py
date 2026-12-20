#!/usr/bin/env python3
"""Match inaugural WNBA records to ESPN spine without conflating source IDs."""
import collections,datetime,json,pathlib,re
SRC=pathlib.Path("wnba-early-gamebooks")
ESPN=pathlib.Path("historical-data/wnba-gamebook")
OUT=pathlib.Path("wnba-early-reconciliation")
def read(p):return json.loads(p.read_text())
def put(p,d):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(d,ensure_ascii=False,separators=(",",":"))+"\n")
def day(v):
    s=str(v).strip()
    for fmt in ("%Y-%m-%d","%b %d, %Y","%B %d, %Y","%m/%d/%Y","%Y-%m-%dT%H:%M:%S"):
        try:return datetime.datetime.strptime(s,fmt).date().isoformat()
        except ValueError:pass
    return datetime.date.fromisoformat(s[:10]).isoformat()
def normal(v):return " ".join(re.sub(r"[^a-z0-9]+"," ",str(v).lower()).split())
def signature(g):
    # Orientation-independent comparison; matchup identifies home and away separately.
    return (g["year"],g["date"],g["phase"],tuple(sorted((normal(t["name"]),t["points"]) for t in g["teams"])))
def pair(g):
    return (g["year"],g["date"],tuple(sorted(normal(t["name"]) for t in g["teams"])))
def reconcile(first,last,source,out):
    original=read(source/"manifest.json")
    archive=read(ESPN/"manifest.json")
    expected=sum(r["games"] for r in archive["coverage"] if first<=r["year"]<=last)
    old=[];new=[];raws={};counts=collections.Counter()
    for y in range(first,last+1):
        for p in sorted((ESPN/"seasons"/str(y)).glob("*.json")):
            if p.stem=="index":continue
            for r in read(p)["games"]:
                old.append({"id":r["id"],"year":y,"date":day(r["date"]),"phase":r["phase"],"teams":[{"id":r["homeId"],"name":r["home"],"points":r["homeScore"],"side":"home"},{"id":r["awayId"],"name":r["away"],"points":r["awayScore"],"side":"away"}]})
        if not (source/"seasons"/f"{y}.json").exists():
            assert y in {x["year"] for x in original.get("missingSourceYears",[])}
            continue
        for r in read(source/"seasons"/f"{y}.json")["games"]:
            teams=[]
            for tid,t in r["teams"].items():
                matchup=t["matchup"]
                side="away" if " @ " in matchup else "home" if " vs. " in matchup else None
                teams.append({"id":tid,"name":t["name"],"points":t["stats"]["pts"],"side":side})
            g={"id":r["sourceGameId"],"year":y,"date":day(r["dateSource"]),"phase":r["phase"],"teams":teams,"issues":r["issues"]}
            new.append(g);raws[g["id"]]=r
    assert len(old)==expected and len(new)==original["games"]
    assert len({g["id"] for g in old})==len(old)
    if (first,last)==(1997,2001):assert expected==53 and len(new)==1022
    assert len(raws)==len(new)
    bysig=collections.defaultdict(list);bypair=collections.defaultdict(list)
    for g in new:
        if len(g["teams"])==2 and all(t["points"] is not None and t["name"] for t in g["teams"]):
            bysig[signature(g)].append(g);bypair[pair(g)].append(g)
    oldsig=collections.Counter(signature(g) for g in old)
    mappings=[];linked=set();review=set();teamlinks=collections.defaultdict(set)
    for g in old:
        exact=bysig[signature(g)];near=bypair[pair(g)]
        if len(exact)==1 and oldsig[signature(g)]==1 and exact[0]["id"] not in linked:
            n=exact[0];linked.add(n["id"])
            side_conflict=any(t["side"]!=next(x["side"] for x in g["teams"] if normal(x["name"])==normal(t["name"])) for t in n["teams"])
            status="exact_date_names_phase_score_match" if not side_conflict else "home_away_review"
            if side_conflict:review.add(n["id"])
            else:
                for t in n["teams"]:
                    espn=next(x for x in g["teams"] if normal(x["name"])==normal(t["name"]))
                    teamlinks[(g["year"],t["id"])].add(espn["id"])
            mappings.append({"espnGameId":g["id"],"wnbaStatsGameId":n["id"],"status":status,"existing":g,"source":n})
        else:
            review.update(n["id"] for n in near)
            status="ambiguous_match" if len(exact)>1 or oldsig[signature(g)]>1 else "same_date_team_pair_review" if near else "no_exact_match"
            mappings.append({"espnGameId":g["id"],"status":status,"existing":g,"candidateIds":[n["id"] for n in near]})
        counts[status]+=1
    aliases=[]
    for (y,tid),ids in sorted(teamlinks.items()):
        aliases.append({"year":y,"wnbaStatsTeamId":tid,"espnTeamIds":sorted(ids),"status":"unique_game_supported_candidate" if len(ids)==1 else "conflicting_candidate"})
    unmatched=[];source_index=[]
    for g in new:
        ident=g["id"]
        status="identity_review" if ident in review or len(g["teams"])!=2 else "existing_match_candidate" if ident in linked else "outside_matched_spine_candidate"
        if ident not in linked:unmatched.append(ident)
        source_index.append({"sourceGameId":ident,"season":g["year"],"date":g["date"],"phase":g["phase"],"teams":g["teams"],"status":status,"detectedStatisticalIssues":len(g["issues"]),"officialPromotionAllowed":False})
    report={"schema":1,"sourceGames":len(new),"existingGames":len(old),"candidateMatchCounts":dict(counts),"linkedSourceGameIds":len(linked),"unmatchedSourceGameIds":len(unmatched),"teamSeasonMappingCandidates":len(aliases),"conflictingTeamSeasonCandidates":sum(len(x["espnTeamIds"])!=1 for x in aliases),"newPublishedGameResults":0,"productionPromotionAllowed":False,"policy":"Exact names/date/phase/score are cross-provider match candidates, not independent official authentication. Unmatched source IDs are not automatically distinct historical games. Maintain source IDs and quarantine any ambiguous identities. No source modification."}
    report["requestedYears"]=[first,last]
    report["missingSourceYears"]=original.get("missingSourceYears",[])
    report["seasonCoverage"]=[{"year":y,"existingGames":sum(g["year"]==y for g in old),"sourceGames":sum(g["year"]==y for g in new),"exactMatches":sum(m["existing"]["year"]==y and m["status"]=="exact_date_names_phase_score_match" for m in mappings),"sourceGamesWithIssues":sum(g["year"]==y and bool(g["issues"]) for g in new),"identityReview":sum(i["season"]==y and i["status"]=="identity_review" for i in source_index)} for y in range(first,last+1)]
    put(out/"manifest.json",report)
    put(out/"game-matches.json",mappings)
    put(out/"team-season-mapping-candidates.json",aliases)
    put(out/"game-index.json",source_index)
    print("WNBA_RECONCILE",json.dumps(report,sort_keys=True),flush=True)
def main():
    reconcile(1997,2001,SRC,OUT)
    reconcile(2002,2008,SRC/"supplemental-2002-2008",OUT/"supplemental-2002-2008")
    reconcile(2009,2026,SRC/"supplemental-2009-2026",OUT/"supplemental-2009-2026")
if __name__=="__main__":main()
