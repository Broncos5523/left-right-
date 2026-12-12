#!/usr/bin/env python3
"""Identify ESPN player box facts for games entirely absent from the matched NBA source snapshot."""
import collections,csv,gzip,hashlib,io,json,pathlib,urllib.request,urllib.error,urllib.robotparser,zipfile
CROSS=pathlib.Path("nba-game-crosswalk-staging")
STATS=pathlib.Path("nba-season-stats-staging")
OUT=pathlib.Path("nba-missing-player-games-staging")
SLUG="eoinamoore/historical-nba-data-and-player-box-scores"
API="https://www.kaggle.com/api/v1/datasets/"
UA="ManCaveSportsBookHistoryAudit/1.0"
def ident(v):
    s=str(v or "").strip()
    if s.endswith(".0"):s=s[:-2]
    return str(int(s)) if s.isdigit() and int(s)>0 else ""
def read(p):
    with gzip.open(p,"rt",encoding="utf-8",newline="") as f:yield from csv.DictReader(f)
def main():
    OUT.mkdir(exist_ok=True)
    c=json.loads((CROSS/"manifest.json").read_text());m=json.loads((STATS/"manifest.json").read_text())
    assert m["league"]=="NBA" and m["sourceRun"]==48923059872
    assert hashlib.sha256((CROSS/"source-games-download").read_bytes()).hexdigest()==c["gamesDownloadSHA256"]
    robot=urllib.robotparser.RobotFileParser()
    try:
        with urllib.request.urlopen(urllib.request.Request("https://www.kaggle.com/robots.txt",headers={"User-Agent":UA}),timeout=30) as r:robot.parse(r.read().decode().splitlines())
    except urllib.error.HTTPError as e:
        if e.code!=404:raise
        robot.parse([])
    def request(url):
        assert robot.can_fetch(UA,url),"Source path disallowed"
        return urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":UA}),timeout=180)
    def meta():
        with request(API+"view/"+SLUG) as r:return json.load(r)
    before=meta();version=before.get("currentVersionNumber")
    license=before.get("licenseName") or before.get("license") or "; ".join(str(x.get("name","")) for x in before.get("licenses",[]) if isinstance(x,dict))
    assert "cc0" in str(license).lower().replace(" ","") or "public domain" in str(license).lower()
    assert version==c["sourceVersion"],("Snapshot changed; rebuild game crosswalk first",version,c["sourceVersion"])
    path=OUT/"source-player-download";h=hashlib.sha256();size=0
    with request(API+"download/"+SLUG+"/PlayerStatistics.csv") as r,path.open("wb") as f:
        while chunk:=r.read(1024*1024):
            size+=len(chunk);assert size<=800_000_000
            h.update(chunk);f.write(chunk)
    assert meta().get("currentVersionNumber")==version,"Source changed during download"
    by_espn={};by_nba={}
    for r in read(CROSS/"game-crosswalk.csv.gz"):
        if r["status"]!="exact_one_to_one_candidate":continue
        e,n=r["espnGameId"],r["nbaGameId"];assert e not in by_espn and n not in by_nba
        by_espn[e]=r;by_nba[n]=e
    assert len(by_espn)==c["counts"]["exact_one_to_one_candidate"]
    presence=collections.Counter();total=0
    def scan(f):
        nonlocal total
        reader=csv.DictReader(f);assert {"gameId","personId","playerteamId"}<=set(reader.fieldnames or [])
        for r in reader:
            total+=1;g=ident(r["gameId"])
            # Conservative: ANY old source row means not wholly missing, even if DNP or malformed.
            if g in by_nba:presence[g]+=1
    if zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as z:
            files=[x for x in z.namelist() if pathlib.PurePosixPath(x).name=="PlayerStatistics.csv"];assert len(files)==1
            assert z.getinfo(files[0]).file_size<=2_500_000_000
            with z.open(files[0]) as f:scan(io.TextIOWrapper(f,encoding="utf-8-sig",newline=""))
    else:
        with path.open(encoding="utf-8-sig",newline="") as f:scan(f)
    assert total>1_000_000 and presence
    missing={e:r for e,r in by_espn.items() if not presence[r["nbaGameId"]]}
    seen=set();games=set();counts=collections.Counter();year=collections.Counter();issues=collections.Counter();players=set()
    metrics=set(m["metricCounts"]["player_box"])
    with gzip.open(STATS/"game-box-facts.csv.gz","rt",encoding="utf-8",newline="") as f,gzip.open(OUT/"supplement-player-facts.csv.gz","wt",encoding="utf-8",newline="") as o:
        reader=csv.DictReader(f);fields=reader.fieldnames or []
        assert metrics<=set(fields)
        w=csv.writer(o);w.writerow(["nbaGameId","nbaTeamId",*fields,"sourceStatus"])
        for r in reader:
            e=r["gameId"]
            if r["dataset"]!="player_box" or e not in missing:continue
            x=missing[e];t=r["teamId"];p=r["athleteId"]
            if r["season"]!=x["season"] or r["sourceSeasonType"]!=x["sourceSeasonType"] or t not in (x["espnHomeTeam"],x["espnAwayTeam"]) or not p:
                issues["supplement_identity_conflict"]+=1;continue
            k=(e,t,p);assert k not in seen;seen.add(k)
            nba_t=x["nbaHomeTeam"] if t==x["espnHomeTeam"] else x["nbaAwayTeam"]
            games.add(e);players.add(p);year[(r["season"],"playerRows")]+=1
            for metric in metrics:
                if r.get(metric,"")!="":counts[metric]+=1
            w.writerow([x["nbaGameId"],nba_t,*[r.get(k,"") for k in fields],"ESPN-source-player-id-not-canonical"])
    assert not issues,dict(issues)
    for e,x in missing.items():year[(x["season"],"missingGameCandidates")]+=1
    for e in games:year[(missing[e]["season"],"gamesWithSupplement")]+=1
    with gzip.open(OUT/"missing-game-candidates.csv.gz","wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(["season","sourceSeasonType","espnGameId","nbaGameId","hasSupplementPlayerRows"])
        for e,r in sorted(missing.items()):w.writerow([r["season"],r["sourceSeasonType"],e,r["nbaGameId"],int(e in games)])
    report={"sourceVersion":version,"sourceLicense":str(license),"sourcePlayerDownloadSHA256":h.hexdigest(),"sourcePlayerDownloadBytes":size,"sourcePlayerRows":total,"crosswalkRun":48928392920,"espnCalculationRun":48923217393,"matchedGameCandidates":len(by_espn),"matchedGamesWithAnyOldPlayerRows":len(presence),"missingGameCandidates":len(missing),"gamesWithSupplement":len(games),"supplementPlayerRows":len(seen),"supplementMetricFacts":sum(counts.values()),"sourceEspnAthleteIds":len(players),"metricCounts":dict(counts),"yearCounts":{y:{s:n for (yy,s),n in year.items() if yy==y} for y in sorted({y for y,s in year})},"issues":dict(issues),"productionPromotionAllowed":False,"policy":"Same version as exact game crosswalk, not the older stored version 571. Only wholly absent source games qualify. ESPN player identities remain unmerged, and supplement facts already exist in ESPN normalized counts. No canonical career merge or official completeness claim. Preserve original IDs and exclude any ambiguous matches."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NBA_MISSING_PLAYER_GAMES",json.dumps({k:v for k,v in report.items() if k!="yearCounts"}),flush=True)
    print("NBA_MISSING_PRIORITY",json.dumps({y:report["yearCounts"].get(y) for y in ("2001","2022")}),flush=True)
    # A zero supplement can legitimately occur if the latest source fixed prior holes.
    assert len(presence)+len(missing)==len(by_espn)
if __name__=="__main__":main()
