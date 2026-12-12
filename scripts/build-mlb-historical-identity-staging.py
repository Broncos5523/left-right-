#!/usr/bin/env python3
"""Build an exact Retrosheet team-season to Lahman league/franchise crosswalk."""
import collections,csv,gzip,hashlib,io,json,pathlib,urllib.request,urllib.error,urllib.robotparser
SRC=pathlib.Path("mlb-game-decisions-staging")
OUT=pathlib.Path("mlb-historical-identity-staging")
URL="https://raw.githubusercontent.com/corbtastik/lahman-baseball-db/main/Teams.csv"
UA="ManCaveSportsBookHistoryAudit/1.0"
def main():
    OUT.mkdir(exist_ok=True)
    m=json.loads((SRC/"manifest.json").read_text());assert m["sourceRun"]==48923912823
    robot=urllib.robotparser.RobotFileParser()
    try:
        with urllib.request.urlopen(urllib.request.Request("https://raw.githubusercontent.com/robots.txt",headers={"User-Agent":UA}),timeout=30) as r:robot.parse(r.read().decode().splitlines())
    except urllib.error.HTTPError as e:
        if e.code!=404:raise
        robot.parse([])
    assert robot.can_fetch(UA,URL)
    with urllib.request.urlopen(urllib.request.Request(URL,headers={"User-Agent":UA}),timeout=90) as r:b=r.read(30_000_001)
    assert len(b)<=30_000_000
    (OUT/"lahman-teams.csv").write_bytes(b)
    idx=collections.defaultdict(set)
    reader=csv.DictReader(io.StringIO(b.decode("utf-8-sig")))
    assert {"yearID","teamIDretro","teamID","lgID","franchID"}<=set(reader.fieldnames or []),reader.fieldnames
    for r in reader:
        if not all(r.get(k) for k in ("yearID","teamIDretro","teamID","lgID","franchID")):continue
        idx[(int(r["yearID"]),r["teamIDretro"])].add((r["lgID"],r["franchID"],r["teamID"]))
    counts=collections.Counter();types=collections.Counter();unknown=collections.Counter();known=set();season_keys=collections.Counter()
    def lookup(y,t):
        v=idx[(y,t)]
        return next(iter(v)) if len(v)==1 else ("","","")
    with gzip.open(SRC/"game-results.csv.gz","rt",encoding="utf-8",newline="") as f,gzip.open(OUT/"game-team-crosswalk.csv.gz","wt",encoding="utf-8",newline="") as o:
        w=csv.writer(o);w.writerow(["season","sourceGameType","gameId","teamId","opponentId","lahmanLeagueId","lahmanFranchiseId","lahmanTeamId","opponentLeagueId","matchStatus","gameClassification"])
        for r in csv.DictReader(f):
            y=int(r["season"]);g=r["gameId"];k=r["sourceGameType"];h=r["homeTeam"];v=r["awayTeam"]
            a,bx=lookup(y,h),lookup(y,v);types[k]+=1
            if a[0] and bx[0]:
                if k=="regular" and {a[0],bx[0]}<={"AL","NL"}:classification="AL-NL-regular-candidate"
                elif k=="regular" and a[0]==bx[0]:classification="same-source-league-regular-candidate"
                elif k=="regular":classification="cross-source-league-regular-review"
                else:classification="mapped-nonregular"
            else:classification="unresolved-league"
            counts[classification]+=1
            for t,opp,x,z in ((h,v,a,bx),(v,h,bx,a)):
                status="exact-team-season" if x[0] else "ambiguous" if len(idx[(y,t)])>1 else "unmapped"
                season_keys[(y,t,*x,status)]+=1
                if not x[0]:unknown[(y,t,status)]+=1
                else:known.add((y,t))
                w.writerow([y,k,g,t,opp,*x,z[0],status,classification])
    assert sum(counts.values())==m["games"]
    with gzip.open(OUT/"team-season-crosswalk.csv.gz","wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(["season","teamId","lahmanLeagueId","lahmanFranchiseId","lahmanTeamId","matchStatus","games"]);w.writerows((*k,n) for k,n in sorted(season_keys.items()))
    report={"sourceOutcomeRun":48926369112,"lahmanSource":URL,"lahmanSHA256":hashlib.sha256((OUT/"lahman-teams.csv").read_bytes()).hexdigest(),"games":sum(counts.values()),"gameClassifications":dict(counts),"sourceGameTypes":dict(types),"matchedTeamSeasons":len(known),"unresolvedTeamSeasons":len(unknown),"unresolvedTeamRows":sum(unknown.values()),"largestUnresolved":[[y,t,s,n] for (y,t,s),n in unknown.most_common(30)],"productionPromotionAllowed":False,"policy":"Only exact source year and teamIDretro matches. Candidate classifications are not certified official league games; no fuzzy city/name merges, no automatic Negro League exclusion or inclusion, no assignment of 2026 teams from prior years. Preserve raw game type and each side's source league. Lahman CC BY-SA 3.0 attribution and Retrosheet notice required before distribution."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("MLB_HISTORICAL_IDENTITIES",json.dumps(report),flush=True)
if __name__=="__main__":main()
