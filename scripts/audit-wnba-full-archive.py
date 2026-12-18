#!/usr/bin/env python3
"""Audit every staged career/season rollup, game arithmetic and metric coverage."""
import collections,json,pathlib
ROOT=pathlib.Path("wnba-expanded-staging")
FR=pathlib.Path("wnba-franchise-staging")
PO=pathlib.Path("wnba-provider-only-records")
OUT=pathlib.Path("wnba-full-archive-audit")
METRICS="min pts reb oreb dreb ast stl blk tov pf fgm fga fg3m fg3a ftm fta plus_minus".split()
def read(p):return json.loads(p.read_text())
def put(p,v):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(v,ensure_ascii=False,separators=(",",":"))+"\n")
def index(rows):
    result={tuple(r["key"]):r for r in rows}
    assert len(result)==len(rows),"Duplicate aggregate keys"
    return result
def rollup(label,career,season,project,issues,counters):
    parents=index(career);children=index(season);groups=collections.defaultdict(list)
    for k,r in children.items():groups[project(k)].append(r)
    for key in sorted(parents.keys()|groups.keys()):
        p=parents.get(key);rows=groups.get(key,[])
        counters[label+"Groups"]+=1
        if not p or not rows:
            issues.append({"check":label,"key":key,"issue":"missing_parent_or_children"});continue
        def check(field,actual,expected):
            counters["rollupChecks"]+=1
            if actual!=expected:issues.append({"check":label,"key":key,"field":field,"actual":actual,"expected":expected})
        games=p["gamesWithSelectedRows"]
        check("games",games,sum(r["gamesWithSelectedRows"] for r in rows))
        for k in METRICS:
            a=p["stats"][k];b=[r["stats"][k] for r in rows]
            observed=sum(r["observedGames"] for r in b)
            check(k+".observedGames",a["observedGames"],observed)
            check(k+".missingGames",a["missingGames"],sum(r["missingGames"] for r in b))
            check(k+".coverage",a["observedGames"]+a["missingGames"],games)
            check(k+".sum",a["observedSum"],sum(r["observedSum"] or 0 for r in b) if observed else None)
    return parents,children
def main():
    counts=collections.Counter();issues=[];arithmetic=[];coverage=collections.defaultdict(collections.Counter)
    for label,folder,base in [("canonicalPlayer",ROOT,"player"),("providerOnlyPlayer",PO,"player"),("franchise",FR,"franchise"),("playerFranchise",FR,"player-franchise")]:
        rollup(label,read(folder/(base+"-career.json")),read(folder/(base+"-season.json")),lambda k:k[:-2]+(k[-1],),issues,counts)
    # Independently verify franchise standings using both sides of every result.
    standings=index(read(FR/"standings.json"))
    league=collections.defaultdict(collections.Counter)
    for (fid,y,phase),r in standings.items():
        if y=="career":continue
        c=league[(y,phase)]
        for field in ("games","wins","losses","ties","pointsFor","pointsAgainst","standingsGames","standingsWins","standingsLosses"):
            c[field]+=r.get(field,0)
        if r["games"]!=sum(r.get(k,0) for k in ("wins","losses","ties")):
            issues.append({"check":"franchiseStanding","key":[fid,y,phase],"issue":"played_result_count"})
    game_counts=collections.Counter();player_total=0
    for y in range(1997,2027):
        for r in read(ROOT/"seasons"/f"{y}.json")["games"]:
            g=r["game"];phase=g["phase"];game_counts[(str(y),phase)]+=1
            provider=g["playerProvider"] if r["kind"]=="existing_spine" else "wnba_stats"
            for p in g["players"]:
                player_total+=1
                raw=str(p["playerId"] if provider=="wnba_stats" else p["id"])
                stats=p["stats"];c=coverage[(y,phase,provider)]
                c["rows"]+=1
                for k in METRICS:
                    v=stats.get(k)
                    if type(v) is int:c[k+".observed"]+=1
                    elif v is None:c[k+".missing"]+=1
                    else:c[k+".nonInteger"]+=1
                def compare(label,keys,fn):
                    if not all(type(stats.get(k)) is int for k in keys):return
                    counts["individualArithmeticChecks"]+=1
                    if not fn():arithmetic.append({"gameId":r["gameId"],"playerId":raw,"name":p.get("name"),"provider":provider,"phase":phase,"check":label,"fields":{k:stats[k] for k in keys}})
                compare("points",("pts","fgm","fg3m","ftm"),lambda:stats["pts"]==2*stats["fgm"]+stats["fg3m"]+stats["ftm"])
                compare("rebounds",("reb","oreb","dreb"),lambda:stats["reb"]==stats["oreb"]+stats["dreb"])
                for made,attempt in (("fgm","fga"),("fg3m","fg3a"),("ftm","fta"),("fg3m","fgm"),("fg3a","fga")):
                    compare(made+"<="+attempt,(made,attempt),lambda:0<=stats[made]<=stats[attempt])
    manifest=read(ROOT/"manifest.json")
    assert player_total==manifest["totals"]["playerRows"]
    assert sum(game_counts.values())==manifest["expandedGames"]
    for (y,phase),games in sorted(game_counts.items()):
        if phase=="SPECIAL":continue
        c=league[(y,phase)]
        for field,a,b in (("teamGameRows",c["games"],2*games),("winsVsLosses",c["wins"],c["losses"]),("pointsForVsAgainst",c["pointsFor"],c["pointsAgainst"]),("standingsWinsVsLosses",c["standingsWins"],c["standingsLosses"])):
            counts["leagueBalanceChecks"]+=1
            if a!=b:issues.append({"check":"leagueBalance","key":[y,phase],"field":field,"actual":a,"expected":b})
    output=[]
    for (y,phase,provider),c in sorted(coverage.items()):
        for k in METRICS:assert sum(c[k+"."+x] for x in ("observed","missing","nonInteger"))==c["rows"]
        output.append({"year":y,"phase":phase,"provider":provider,"rows":c["rows"],"metrics":{k:{x:c[k+"."+x] for x in ("observed","missing","nonInteger")} for k in METRICS}})
    put(OUT/"metric-coverage.json",output)
    put(OUT/"rollup-exceptions.json",issues)
    put(OUT/"player-arithmetic-exceptions.json",arithmetic)
    report={"schema":1,"gameRows":sum(game_counts.values()),"playerRows":player_total,"totals":dict(counts),"rollupExceptions":len(issues),"playerArithmeticExceptions":len(arithmetic),"arithmeticExceptionTypes":dict(collections.Counter(r["check"] for r in arithmetic)),"productionPromotionAllowed":False,"policy":"Internal integrity checks only. Observe missing and non-integer fields separately; never zero-fill absent values. Special events excluded from franchise balances, Cup kept separate. Exceptions reported, not repaired or silently discarded. This does not independently authenticate external source statistics."}
    put(OUT/"manifest.json",report)
    print("WNBA_FULL_ARCHIVE_AUDIT",json.dumps(report,sort_keys=True),flush=True)
if __name__=="__main__":main()
