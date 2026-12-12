#!/usr/bin/env python3
"""Stage pre-modern nflverse season rosters without inventing game participation."""
import collections,concurrent.futures,csv,gzip,hashlib,io,json,pathlib,urllib.request,urllib.robotparser
OUT=pathlib.Path("nfl-early-rosters-staging")
UA="ManCaveSportsBookHistoryAudit/1.0"
BASE="https://github.com/nflverse/nflverse-data/releases/download/rosters/"
YEARS=range(1920,1999)
def main():
    OUT.mkdir(exist_ok=True)
    robot=urllib.robotparser.RobotFileParser()
    with urllib.request.urlopen(urllib.request.Request("https://github.com/robots.txt",headers={"User-Agent":UA}),timeout=30) as f:robot.parse(f.read().decode().splitlines())
    def acquire(y):
        url=BASE+f"roster_{y}.csv";assert robot.can_fetch(UA,url)
        with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":UA}),timeout=90) as r:b=r.read(20_000_001)
        assert len(b)<=20_000_000
        reader=csv.DictReader(io.StringIO(b.decode("utf-8-sig")));cols=set(reader.fieldnames or [])
        assert {"season","team"}<=cols and ("full_name" in cols or {"first_name","last_name"}<=cols),sorted(cols)
        rows=list(reader);assert rows and all(int(r["season"])==y for r in rows)
        (OUT/f"roster_{y}.csv").write_bytes(b)
        return {"season":y,"source":url,"sha256":hashlib.sha256(b).hexdigest(),"bytes":len(b),"rows":len(rows),"columns":sorted(cols)},rows
    assets=[];gaps=[];rows=[];issues=collections.Counter();year=collections.Counter();identities=collections.defaultdict(set);team_seasons=set();idnames=collections.defaultdict(set)
    def clean(r,k):
        v=str(r.get(k) or "").strip()
        return "" if v.casefold() in ("na","nan","null","none") else v
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        future={pool.submit(acquire,y):y for y in YEARS}
        for f in concurrent.futures.as_completed(future):
            y=future[f]
            try:a,rs=f.result()
            except Exception as e:gaps.append({"season":y,"error":repr(e)});continue
            assets.append(a)
            for i,r in enumerate(rs,1):
                t=clean(r,"team");name=clean(r,"full_name") or " ".join(filter(None,(clean(r,"first_name"),clean(r,"last_name"))))
                ids={k:clean(r,k) for k in ("gsis_id","pfr_id","nfl_id","esb_id","espn_id")}
                for k,v in ids.items():
                    if v:identities[k].add(v);idnames[(k,v)].add(name)
                # Do not assign a new cross-provider identity from a name alone.
                if not t or not name:issues["missing_team_or_name"]+=1
                else:team_seasons.add((y,t))
                if not any(ids.values()):issues["no_published_player_identifier"]+=1
                year[y]+=1
                rows.append((y,i,t,name,clean(r,"position"),clean(r,"jersey_number"),clean(r,"birth_date"),clean(r,"college"),*[ids[k] for k in ids],"season-roster-not-game-participation"))
    with gzip.open(OUT/"source-roster-rows.csv.gz","wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(["season","sourceRow","sourceTeam","name","position","jerseyNumber","birthDate","college","gsisId","pfrId","nflId","esbId","espnId","coverageStatus"]);w.writerows(sorted(rows))
    conflicts=[(k,v,"|".join(sorted(ns))) for (k,v),ns in sorted(idnames.items()) if len(ns)>1]
    with gzip.open(OUT/"identifier-name-review.csv.gz","wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(["provider","sourceId","sourceNames"]);w.writerows(conflicts)
    report={"source":"https://nflreadr.nflverse.com/reference/load_rosters.html","requestedSeasons":[1920,1998],"downloadedSeasons":len(assets),"rawRosterRows":len(rows),"teamSeasons":len(team_seasons),"distinctIdsByProvider":{k:len(v) for k,v in identities.items()},"identifierNameVariants":len(conflicts),"yearCounts":dict(sorted(year.items())),"issues":dict(issues),"gaps":sorted(gaps,key=lambda x:x["season"]),"assets":sorted(assets,key=lambda x:x["season"]),"productionPromotionAllowed":False,"policy":"Original published season-level roster rows; no inference of appearances or individual statistics. No cross-provider or same-name automatic merges. Source team code retained; NFL/AFL/AAFC scope must be established separately. Source rights and attribution review before publishing."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NFL_EARLY_ROSTERS",json.dumps({k:v for k,v in report.items() if k!="assets"}),flush=True)
    assert assets and not gaps,gaps
if __name__=="__main__":main()
