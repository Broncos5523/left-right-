#!/usr/bin/env python3
"""Investigate unresolved NBA supplement identities with exact game signatures and normalized names."""
import collections,csv,gzip,hashlib,importlib.util,json,pathlib,re,unicodedata
import pyarrow.parquet as pq
spec=importlib.util.spec_from_file_location("prior",pathlib.Path(__file__).with_name("build-nba-priority-player-identity-staging.py"))
prior=importlib.util.module_from_spec(spec);spec.loader.exec_module(prior)
ID=pathlib.Path("nba-priority-player-identity-staging")
RAW=pathlib.Path("nba-espn-box-history-staging")
OUT=pathlib.Path("nba-unresolved-player-identity-staging")
FIELDS=prior.FIELDS
read=prior.read
number=prior.number
def norm(s):
    return "".join(c for c in unicodedata.normalize("NFKD",str(s or "")).casefold() if c.isalnum())
def write(name,header,rows):
    with gzip.open(OUT/name,"wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(header);w.writerows(rows)
def main():
    OUT.mkdir(exist_ok=True)
    m=json.loads((ID/"manifest.json").read_text());r=json.loads((RAW/"manifest.json").read_text());o=json.loads((prior.OLD/"manifest.json").read_text())
    assert m["unresolvedSupplementSourceIds"]==65 and m["counts"]["unresolved_identity_rows"]==728 and o["sourceVersion"]==573
    unresolved={z["espnAthleteId"] for z in read(ID/"identity-reconciled-supplements.csv.gz") if z["identityStatus"]=="unresolved_identity"}
    existing={z["espnAthleteId"]:z["nbaPersonIdCandidate"] for z in read(ID/"player-identity-audit.csv.gz") if z["status"]=="corroborated_candidate"}
    reserved=set(existing.values());assert len(unresolved)==65 and len(existing)==len(reserved)==2749
    names=collections.defaultdict(set);issues=collections.Counter()
    for a in r["assets"]:
        if a["dataset"]!="player_box":continue
        p=RAW/f'player_box_{a["season"]}.parquet';assert prior.sha(p)==a["sha256"]
        pf=pq.ParquetFile(p);nc=[k for k in ("athlete_display_name","athlete_full_name","athlete_name") if k in pf.schema_arrow.names]
        if not nc:continue
        for b in pf.iter_batches(columns=["athlete_id",*nc]):
            for z in b.to_pylist():
                e=prior.ident(z["athlete_id"])
                if e in unresolved:names[e].update(norm(z[k]) for k in nc if z[k] and norm(z[k]))
    links={}
    for z in read(prior.CROSS/"game-crosswalk.csv.gz"):
        if z["status"]=="exact_one_to_one_candidate":links[z["espnGameId"]]=z
    signatures=collections.defaultdict(list);seen=set()
    for z in read(prior.ESPN/"game-box-facts.csv.gz"):
        e,g=z["athleteId"],z["gameId"]
        if z["dataset"]!="player_box" or e not in unresolved or g not in links:continue
        link=links[g];t=z["teamId"]
        nt=link["nbaHomeTeam"] if t==link["espnHomeTeam"] else link["nbaAwayTeam"] if t==link["espnAwayTeam"] else ""
        vals=tuple(number(z.get(k)) for k in FIELDS)
        if not nt or any(v is None for v in vals) or sum(v>0 for v in vals)<3:continue
        if (z["season"],z["sourceSeasonType"])!=(link["season"],link["sourceSeasonType"]):continue
        key=(g,e);assert key not in seen;seen.add(key)
        signatures[(link["nbaGameId"],nt,vals)].append((e,g,z["season"]))
    raw=prior.OLD/"source-player-download";assert prior.sha(raw)==o["sourcePlayerDownloadSHA256"]
    evidence=collections.defaultdict(set);nameevidence=collections.defaultdict(set);old_names=collections.defaultdict(set)
    matching_games={g for g,t,v in signatures}
    for z in prior.records(raw):
        g,n,t=prior.ident(z.get("gameId")),prior.ident(z.get("personId")),prior.ident(z.get("playerteamId"))
        if g not in matching_games or not n or n in reserved or not t:continue
        comment=str(z.get("comment") or "").lower()
        if any(x in comment for x in ("dnp","did not play","did not dress","inactive","not with team","suspended")):continue
        vals=tuple(number(z.get(col)) for col in FIELDS.values())
        matches=signatures.get((g,t,vals),[])
        if not matches:continue
        nm=" ".join(filter(None,(z.get("firstName"),z.get("lastName")))).strip()
        if nm:old_names[n].add(nm)
        for e,eg,y in matches:
            evidence[(e,n)].add((g,eg,y))
            if norm(nm) in names[e] and norm(nm):nameevidence[(e,n)].add(g)
    eligible={k for k,ev in evidence.items() if len({g for g,eg,y in ev})>=2 and len(nameevidence[k])>=2}
    fw=collections.defaultdict(set);rv=collections.defaultdict(set)
    for e,n in eligible:fw[e].add(n);rv[n].add(e)
    recovered={e:n for e,n in eligible if len(fw[e])==len(rv[n])==1}
    assert not set(recovered.values())&reserved and len(recovered)==len(set(recovered.values()))
    write("identity-evidence.csv.gz",["espnAthleteId","nbaPersonIdCandidate","nbaNames","exactGameSignatures","nameCorroboratedGames","status"],((e,n,"|".join(sorted(old_names[n])),len(ev),len(nameevidence[(e,n)]),"corroborated_candidate" if recovered.get(e)==n else "review_only") for (e,n),ev in sorted(evidence.items())))
    counts=collections.Counter();remain=set();fields=None
    with gzip.open(ID/"identity-reconciled-supplements.csv.gz","rt",encoding="utf-8",newline="") as f,gzip.open(OUT/"identity-reconciled-supplements.csv.gz","wt",encoding="utf-8",newline="") as out:
        reader=csv.DictReader(f);fields=reader.fieldnames;w=csv.DictWriter(out,fieldnames=fields);w.writeheader()
        for z in reader:
            e=z["espnAthleteId"]
            if z["identityStatus"]=="unresolved_identity" and e in recovered:
                z["nbaPersonIdCandidate"]=recovered[e];z["identityStatus"]="corroborated_candidate";counts["newlyCorroboratedRows"]+=1
            if z["identityStatus"]=="unresolved_identity":remain.add(e);counts["unresolvedRows"]+=1
            else:counts["corroboratedRows"]+=1
            w.writerow(z)
    assert counts["corroboratedRows"]+counts["unresolvedRows"]==40052
    report={"sourceIdentityRun":48930493039,"sourceVersion":573,"targetSourceIds":len(unresolved),"targetIdsWithNames":len(names),"exactSignatureCandidatePairs":len(evidence),"newCorroboratedSourceIds":len(recovered),"remainingUnresolvedSourceIds":len(remain),"counts":dict(counts),"issues":dict(issues),"productionPromotionAllowed":False,"policy":"New candidates require two distinct exact matched game/team signatures across all 15 metrics with three nonzero metrics, normalized full-name agreement in both games, no competing eligible mapping, and no reuse of already corroborated NBA IDs. Accent and punctuation differences normalized only. Unresolved rows preserved, no guessed identities or new game facts."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NBA_UNRESOLVED_IDENTITY",json.dumps(report),flush=True)
if __name__=="__main__":main()
