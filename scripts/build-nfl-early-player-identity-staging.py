#!/usr/bin/env python3
"""Audit early football roster identities against the published nflverse player registry."""
import collections,csv,datetime,gzip,hashlib,io,json,pathlib,unicodedata,urllib.request,urllib.robotparser
SRC=pathlib.Path("nfl-early-rosters-staging")
OUT=pathlib.Path("nfl-early-player-identity-staging")
URL="https://github.com/nflverse/nflverse-data/releases/download/players/players.csv"
UA="ManCaveSportsBookHistoryAudit/1.0"
def clean(x):
    s=str(x or "").strip();return "" if s.casefold() in ("na","nan","none","null") else s
def norm(x):
    return " ".join(unicodedata.normalize("NFC",clean(x)).casefold().split())
def dob(x):
    try:return datetime.date.fromisoformat(clean(x)).isoformat()
    except ValueError:return ""
def write(name,header,rows):
    with gzip.open(OUT/name,"wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(header);w.writerows(rows)
def main():
    OUT.mkdir(exist_ok=True)
    m=json.loads((SRC/"manifest.json").read_text());assert m["downloadedSeasons"]==79 and m["rawRosterRows"]==73205
    robot=urllib.robotparser.RobotFileParser()
    with urllib.request.urlopen(urllib.request.Request("https://github.com/robots.txt",headers={"User-Agent":UA}),timeout=30) as f:robot.parse(f.read().decode().splitlines())
    assert robot.can_fetch(UA,URL)
    with urllib.request.urlopen(urllib.request.Request(URL,headers={"User-Agent":UA}),timeout=120) as f:b=f.read(40_000_001)
    assert len(b)<=40_000_000
    (OUT/"players.csv").write_bytes(b)
    reader=csv.DictReader(io.StringIO(b.decode("utf-8-sig")));cols=set(reader.fieldnames or [])
    assert {"gsis_id","birth_date"}<=cols and ({"display_name","first_name","last_name"}&cols)
    print("NFL_PLAYER_MASTER_SCHEMA",json.dumps(sorted(cols)),flush=True)
    players={};idx=collections.defaultdict(set);byname=collections.defaultdict(set);sourceids=collections.defaultdict(set);issues=collections.Counter()
    idmap={"gsisId":"gsis_id","pfrId":"pfr_id","nflId":"nfl_id","esbId":"esb_id","espnId":"espn_id"}
    for i,r in enumerate(reader,1):
        # Registry row key, not a fabricated provider identity.
        key=str(i);players[key]=r
        for f in idmap.values():
            v=clean(r.get(f))
            if v:sourceids[(f,v)].add(key)
        names={norm(r.get(k)) for k in ("display_name","full_name","football_name") if clean(r.get(k))}
        full=norm(" ".join(filter(None,(clean(r.get("first_name")),clean(r.get("last_name"))))))
        if full:names.add(full)
        d=dob(r.get("birth_date"))
        for n in names:
            byname[n].add(key)
            if d:idx[(n,d)].add(key)
    assert players
    roster=[]
    with gzip.open(SRC/"source-roster-rows.csv.gz","rt",encoding="utf-8",newline="") as f:roster=list(csv.DictReader(f))
    assert len(roster)==m["rawRosterRows"]
    # Learn observed exact name+date pair cohorts independently of master file.
    groups=collections.defaultdict(list)
    for z in roster:
        n,d=norm(z["name"]),dob(z["birthDate"])
        if n and d:groups[(n,d)].append(z)
    groupid={};groupconflicts=set()
    for key,rs in groups.items():
        ids=collections.defaultdict(set)
        for z in rs:
            for f in idmap:
                if clean(z[f]):ids[f].add(clean(z[f]))
        if any(len(v)>1 for v in ids.values()):groupconflicts.add(key);continue
        groupid[key]="hist-namedob-"+hashlib.sha256(("|".join(key)).encode()).hexdigest()[:24]
    counts=collections.Counter();registry_keys=set();historical_ids=set();years=collections.Counter()
    def rows():
        for z in roster:
            n,d=norm(z["name"]),dob(z["birthDate"]);key=(n,d);published=[(idmap[k],clean(z[k])) for k in idmap if clean(z[k])]
            sets=[sourceids[(f,v)] for f,v in published if sourceids[(f,v)]]
            matches=set.intersection(*sets) if sets else set()
            candidate="";hist="";status="unresolved"
            if sets:
                if len(matches)==1:
                    x=next(iter(matches));p=players[x]
                    pd=dob(p.get("birth_date"))
                    if d and pd and d!=pd:status="published_id_birthdate_conflict"
                    elif any(sourceids[(f,v)] and x not in sourceids[(f,v)] for f,v in published):status="published_id_conflict"
                    else:candidate=x;status="published_id_match"
                else:status="published_id_conflict_or_ambiguous"
            elif published:
                status="published_id_not_in_master"
            elif n and d and len(idx[key])==1:
                candidate=next(iter(idx[key]));status="exact_name_birthdate_candidate"
            elif n and d and len(idx[key])>1:status="ambiguous_master_name_birthdate"
            elif key in groupconflicts:status="conflicting_roster_cohort"
            elif key in groupid:
                hist=groupid[key];status="local_name_birthdate_cohort"
            else:status="missing_stable_identity"
            p=players.get(candidate,{})
            if candidate:registry_keys.add(candidate)
            if hist:historical_ids.add(hist)
            counts[status]+=1;years[(z["season"],status)]+=1
            yield (z["season"],z["sourceRow"],z["sourceTeam"],z["name"],z["birthDate"],z["position"],*[z[k] for k in idmap],candidate,*[clean(p.get(f)) for f in idmap.values()],hist,status)
    write("roster-identity-crosswalk.csv.gz",["season","sourceRow","sourceTeam","name","birthDate","position",*idmap,"masterSourceRow",*["master"+k[0].upper()+k[1:] for k in idmap],"localCandidateCohort","identityStatus"],rows())
    assert sum(counts.values())==73205
    report={"sourceRosterRun":48931481357,"masterSource":URL,"masterSHA256":hashlib.sha256(b).hexdigest(),"masterRows":len(players),"sourceRosterRows":len(roster),"matchedMasterRows":len(registry_keys),"localNameBirthdateCohorts":len(historical_ids),"identityStatusCounts":dict(counts),"conflictingNameBirthdateCohorts":len(groupconflicts),"yearCounts":{str(y):{s:n for (yy,s),n in years.items() if yy==str(y)} for y in range(1920,1999)},"productionPromotionAllowed":False,"policy":"Exact published IDs take priority, conflicting evidence is quarantined. Unique normalized full name and exact birthdate are candidates only, never official identity proof. Local cohorts are explicit provisional identifiers, not source-issued IDs; no name-only merging. Roster rows do not establish game participation, league affiliation or statistical totals."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NFL_EARLY_PLAYER_IDENTITIES",json.dumps({k:v for k,v in report.items() if k!="yearCounts"}),flush=True)
if __name__=="__main__":main()
