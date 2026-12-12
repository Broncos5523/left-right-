#!/usr/bin/env python3
"""Audit exact NBA cross-provider game identities using public schedule and team boxes."""
import collections,csv,gzip,hashlib,io,json,pathlib,re,urllib.request,urllib.error,urllib.robotparser,unicodedata,zipfile
import pyarrow.parquet as pq
OLD=pathlib.Path("historical-data/nba-all")
RAW=pathlib.Path("nba-espn-box-history-staging")
OUT=pathlib.Path("nba-game-crosswalk-staging")
SLUG="eoinamoore/historical-nba-data-and-player-box-scores"
API="https://www.kaggle.com/api/v1/datasets/"
UA="ManCaveSportsBookHistoryAudit/1.0"
def norm(v):
    return " ".join(unicodedata.normalize("NFC",str(v or "")).casefold().split())
def ident(v):
    s=str(v or "").strip()
    if s.endswith(".0"):s=s[:-2]
    return str(int(s)) if s.isdigit() and int(s)>0 else ""
def num(v):
    s=str(v if v is not None else "").strip()
    if s.endswith(".0"):s=s[:-2]
    return int(s) if s.isdigit() else None
def date(v):
    s=str(v or "")[:10]
    return s if re.fullmatch(r"\d{4}-\d{2}-\d{2}",s) else ""
def write(name,header,rows):
    with gzip.open(OUT/name,"wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(header);w.writerows(rows)
def main():
    OUT.mkdir(exist_ok=True)
    om=json.loads((OLD/"manifest.json").read_text());rm=json.loads((RAW/"manifest.json").read_text());assert om["league"]=="NBA-ALL" and rm["league"]=="NBA" and not rm["gaps"]
    robot=urllib.robotparser.RobotFileParser()
    try:
        with urllib.request.urlopen(urllib.request.Request("https://www.kaggle.com/robots.txt",headers={"User-Agent":UA}),timeout=30) as r:robot.parse(r.read().decode().splitlines())
    except urllib.error.HTTPError as e:
        if e.code!=404:raise
        robot.parse([])
    def fetch(url,limit):
        assert robot.can_fetch(UA,url),"Source path disallowed"
        with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":UA}),timeout=180) as r:b=r.read(limit+1)
        assert len(b)<=limit
        return b
    meta=json.loads(fetch(API+"view/"+SLUG,10_000_000))
    license=meta.get("licenseName") or meta.get("license") or "; ".join(str(x.get("name","")) for x in meta.get("licenses",[]) if isinstance(x,dict))
    assert "cc0" in str(license).lower().replace(" ","") or "public domain" in str(license).lower(),"Dataset license not confirmed"
    b=fetch(API+"download/"+SLUG+"/Games.csv",80_000_000)
    digest=hashlib.sha256(b).hexdigest();snapshot_match=digest==om.get("sourceFiles",{}).get("Games.csv",{}).get("sha256")
    (OUT/"source-games-download").write_bytes(b)
    if zipfile.is_zipfile(io.BytesIO(b)):
        with zipfile.ZipFile(io.BytesIO(b)) as z:
            files=[x for x in z.namelist() if pathlib.PurePosixPath(x).name=="Games.csv"];assert len(files)==1
            raw=z.read(files[0]).decode("utf-8-sig")
    else:raw=b.decode("utf-8-sig")
    reader=csv.DictReader(io.StringIO(raw));cols=set(reader.fieldnames or [])
    print("NBA_OLD_GAME_SCHEMA",json.dumps(sorted(cols)),flush=True)
    required={"gameId","gameDate","gameType","hometeamId","awayteamId","homeScore","awayScore","hometeamCity","hometeamName","awayteamCity","awayteamName"}
    assert required<=cols,sorted(required-cols)
    old=collections.defaultdict(set);oldgames={};issues=collections.Counter()
    for r in reader:
        gid=ident(r["gameId"]);dt=date(r["gameDate"]);kind=norm(r["gameType"])
        h,a=ident(r["hometeamId"]),ident(r["awayteamId"]);hs,avs=num(r["homeScore"]),num(r["awayScore"])
        hn,an=norm(r["hometeamCity"]+" "+r["hometeamName"]),norm(r["awayteamCity"]+" "+r["awayteamName"])
        if not gid or not dt or kind not in ("regular season","playoffs") or not h or not a or h==a or hs is None or avs is None or hs==avs or not hn or not an:continue
        code=gid.zfill(10);year=int(dt[:4]);candidates=[y+1 for y in (year-1,year) if y%100==int(code[3:5])]
        if len(candidates)!=1 or not code.startswith(("002","004")):continue
        y=candidates[0];st="2" if kind=="regular season" else "3"
        if (st=="2")!=(code.startswith("002")):issues["older_type_conflict"]+=1;continue
        key=(y,st,dt,hn,an,hs,avs);entry=(gid,h,a)
        if gid in oldgames:assert oldgames[gid]==(key,entry)
        oldgames[gid]=(key,entry);old[key].add(entry)
    by_old=collections.defaultdict(set);newentries={};schemas=[];counts=collections.Counter();byyear=collections.Counter();out=[]
    for asset in rm["assets"]:
        if asset["dataset"]!="team_box":continue
        y=asset["season"];path=RAW/f"team_box_{y}.parquet";assert hashlib.sha256(path.read_bytes()).hexdigest()==asset["sha256"]
        pf=pq.ParquetFile(path);cols=set(pf.schema_arrow.names)
        dcol=next((x for x in ("game_date","game_date_local","date") if x in cols),None)
        ncol=next((x for x in ("team_display_name","team_name","team_full_name") if x in cols),None)
        hcol=next((x for x in ("team_home_away","home_away") if x in cols),None)
        schemas.append({"season":y,"date":dcol,"name":ncol,"homeAway":hcol,"columns":sorted(cols) if not all((dcol,ncol,hcol)) else []})
        if not all((dcol,ncol,hcol)):
            issues["missing_schema_season"]+=1;continue
        core=["game_id","team_id","season_type","team_score",dcol,ncol,hcol];assert set(core)<=cols
        pairs=collections.defaultdict(set)
        for batch in pf.iter_batches(columns=core):
            for r in batch.to_pylist():
                g,t=ident(r["game_id"]),ident(r["team_id"]);st=str(r["season_type"]);dt=date(r[dcol]);name=norm(r[ncol]);side=norm(r[hcol]);score=num(r["team_score"])
                if not g or not t or st not in ("2","3") or not dt or not name or side not in ("home","away") or score is None:continue
                pairs[g].add((st,dt,side,t,name,score))
        for g,rs in pairs.items():
            if len(rs)!=2 or {r[2] for r in rs}!={"home","away"} or len({r[:2] for r in rs})!=1:
                issues["espn_pair_conflict"]+=1;continue
            h=next(r for r in rs if r[2]=="home");a=next(r for r in rs if r[2]=="away")
            if h[3]==a[3] or h[5]==a[5]:issues["invalid_score_pair"]+=1;continue
            key=(y,h[0],h[1],h[4],a[4],h[5],a[5]);options=old.get(key,set())
            counts["espnPairedGames"]+=1
            if len(options)==1:
                og,oh,oa=next(iter(options));by_old[og].add(g);newentries[g]=(key,og,h[3],a[3],oh,oa)
            else:
                label="ambiguous_old_key" if options else "no_exact_old_match";counts[label]+=1;byyear[(y,label)]+=1
                out.append((y,h[0],g,"",h[3],a[3],"","",h[1],h[4],a[4],h[5],a[5],label))
    cross=[]
    for g,(key,og,eh,ea,oh,oa) in sorted(newentries.items()):
        y,st,dt,hn,an,hs,avs=key
        status="exact_one_to_one_candidate" if len(by_old[og])==1 else "multiple_espn_candidates"
        counts[status]+=1;byyear[(y,status)]+=1
        cross.append((y,st,g,og,eh,ea,oh,oa,dt,hn,an,hs,avs,status))
    header=["season","sourceSeasonType","espnGameId","nbaGameId","espnHomeTeam","espnAwayTeam","nbaHomeTeam","nbaAwayTeam","date","homeName","awayName","homeScore","awayScore","status"]
    write("game-crosswalk.csv.gz",header,cross);write("unmatched-espn-games.csv.gz",header,out)
    report={"sourceUrl":"https://www.kaggle.com/datasets/"+SLUG,"sourceLicense":str(license),"sourceVersion":meta.get("currentVersionNumber"),"gamesDownloadSHA256":digest,"sameDownloadAsOlderManifest":snapshot_match,"olderScheduleGames":len(oldgames),"counts":dict(counts),"issues":dict(issues),"schema":schemas,"yearCounts":{str(y):{s:n for (yy,s),n in byyear.items() if yy==y} for y in sorted({y for y,s in byyear})},"productionPromotionAllowed":False,"policy":"Exact season/type/date, normalized full oriented team names and both scores; no fuzzy name or date matches. Unique candidates are not proof of shared player coverage; newer Kaggle snapshot may differ from stored archive. Preserve all source IDs. No game facts merged or counted as new. No restricted access or challenge bypass."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NBA_GAME_CROSSWALK",json.dumps({k:v for k,v in report.items() if k not in ("schema","yearCounts")}),flush=True)
    print("NBA_GAME_CROSSWALK_PRIORITY",json.dumps({str(y):report["yearCounts"].get(str(y)) for y in (2001,2022)}),flush=True)
    assert counts["exact_one_to_one_candidate"]>1000,{"counts":dict(counts),"issues":dict(issues),"schema":schemas}
if __name__=="__main__":main()
