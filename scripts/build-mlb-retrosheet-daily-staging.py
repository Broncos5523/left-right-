#!/usr/bin/env python3
"""Stage Retrosheet daily logs, retaining statistical provenance and uncertainty."""
import collections,csv,hashlib,io,json,pathlib,re,urllib.request,urllib.robotparser,zipfile
BASE="https://retrosheet.org/downloads/"
UA="ManCaveSportsBookHistoryAudit/1.0"
OUT=pathlib.Path("mlb-retrosheet-daily-staging")
DATASETS={"gameinfo":{"gid"},"allplayers":{"id","team"},"teamstats":{"gid","team","stattype"},"batting":{"gid","id","team","stattype"},"pitching":{"gid","id","team","stattype"},"fielding":{"gid","id","team","stattype"}}
NOTICE="The information used here was obtained free of charge from and is copyrighted by Retrosheet. Interested parties may contact Retrosheet at 20 Sunset Rd., Newark, DE 19711."
def download(url,p):
    h=hashlib.sha256();n=0
    with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":UA}),timeout=180) as r,p.open("wb") as f:
        for chunk in iter(lambda:r.read(1024*1024),b""):
            n+=len(chunk)
            if n>500_000_000:raise ValueError("download exceeds configured cap")
            h.update(chunk);f.write(chunk)
    return h.hexdigest(),n
def year(r):
    d=str(r.get("date") or "").strip()
    g=str(r.get("gid") or "").strip()
    if re.match(r"^\d{4}[-/]?\d{2}[-/]?\d{2}",d):return int(d[:4])
    if re.fullmatch(r"[A-Za-z0-9]{3}\d{9}",g):return int(g[3:7])
    for k in ("year","season"):
        if str(r.get(k,"")).isdigit():return int(r[k])
    return None
def main():
    OUT.mkdir(exist_ok=True)
    (OUT/"RETROSHEET-NOTICE.txt").write_text(NOTICE+"\n")
    robot=urllib.robotparser.RobotFileParser()
    with urllib.request.urlopen(urllib.request.Request("https://retrosheet.org/robots.txt",headers={"User-Agent":UA}),timeout=30) as r:robot.parse(r.read().decode().splitlines())
    assets=[];gaps=[];game_sets={};player_ids=set()
    for dataset,required in DATASETS.items():
        url=f"{BASE}{dataset}.zip";p=OUT/f"{dataset}.zip"
        try:
            if not robot.can_fetch(UA,url):raise RuntimeError("robots disallows published download")
            digest,size=download(url,p)
            counts=collections.Counter();kinds=collections.Counter();years=collections.Counter();game_types=collections.Counter();metrics=collections.Counter();games=set();ids=set();undated=0;out_of_scope=0;rows=0
            with zipfile.ZipFile(p) as z:
                matches=[i for i in z.infolist() if pathlib.PurePosixPath(i.filename).name.lower()==dataset+".csv"]
                assert len(matches)==1,(dataset,z.namelist()[:10])
                member=matches[0];assert member.file_size<4_000_000_000
                with z.open(member) as raw,io.TextIOWrapper(raw,encoding="utf-8-sig",newline="") as f:
                    reader=csv.DictReader(f);cols=set(reader.fieldnames or []);assert required<=cols,(dataset,sorted(required-cols),sorted(cols))
                    statcols=sorted(k for k in cols if re.fullmatch(r"[bpd]_[a-z0-9]+",k) and k not in ("b_lp","b_seq","p_seq","d_pos","d_seq"))
                    for r in reader:
                        rows+=1
                        y=year(r)
                        if y is None:undated+=1
                        if y is not None and not 1871<=y<=2026:out_of_scope+=1;continue
                        if y is not None:years[y]+=1
                        kind=(r.get("stattype") or "not-applicable").strip();kinds[kind]+=1
                        game_types[(r.get("gametype") or "unspecified").strip()]+=1
                        gid=(r.get("gid") or "").strip();pid=(r.get("id") or "").strip()
                        if pid:ids.add(pid)
                        numeric=[k for k in statcols if re.fullmatch(r"[+-]?\d+(?:\.0+)?",str(r.get(k) or "").strip())]
                        if kind=="value" and numeric:
                            counts["numericValueRows"]+=1;metrics.update(numeric)
                            if gid:games.add(gid)
                        if dataset=="gameinfo" and gid:games.add(gid)
                        if kind in ("official","lower","upper"):counts["alternateRows"]+=1
            assert rows>0 and (dataset in ("allplayers","gameinfo") or kinds["value"]>0)
            if dataset!="allplayers":game_sets[dataset]=games
            if dataset in ("batting","pitching","fielding"):player_ids.update(ids)
            assets.append({"dataset":dataset,"source":url,"sha256":digest,"compressedBytes":size,"rows":rows,"retainedRows":rows-out_of_scope,"outOfScopeRows":out_of_scope,"undatedRows":undated,"statTypeRows":dict(kinds),"firstYear":min(years) if years else None,"lastYear":max(years) if years else None,"yearRows":dict(years),"gameTypeRows":dict(game_types),"numericValueRows":counts["numericValueRows"],"alternateRows":counts["alternateRows"],"gamesWithNumericValueOrGameInfo":len(games),"sourcePlayerIds":len(ids),"numericMetricRows":dict(metrics),"columns":sorted(cols)})
        except Exception as e:
            p.unlink(missing_ok=True);gaps.append({"dataset":dataset,"error":repr(e)})
    info=game_sets.get("gameinfo",set());coverage={d:{"gameIds":len(g),"inGameInfo":len(g&info),"outsideGameInfo":len(g-info)} for d,g in game_sets.items()}
    report={"league":"MLB-historical-baseball","source":BASE+"csvdownloads.html","attribution":NOTICE,"assets":assets,"coverage":coverage,"externalPlayerIds":len(player_ids),"gaps":gaps,"productionPromotionAllowed":False,"policy":"Retain unmodified published archives and alternate stattype rows; do not aggregate lower/upper/official alternatives as independent appearances. Numeric value rows may contain deduced or uncertain statistics. Separate leagues, postseason and exhibitions before aggregation. Date scope audit only; raw archives remain unmodified. No canonical identity merge or completeness claim."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("RETROSHEET_DAILY_HISTORY",json.dumps({"assets":len(assets),"datasets":[{k:a[k] for k in ("dataset","rows","retainedRows","undatedRows","outOfScopeRows","firstYear","lastYear","statTypeRows","numericValueRows","alternateRows","gamesWithNumericValueOrGameInfo","sourcePlayerIds")} for a in assets],"coverage":coverage,"externalPlayerIds":len(player_ids),"gaps":gaps}),flush=True)
    assert not gaps,gaps
if __name__=="__main__":main()
