#!/usr/bin/env python3
"""Build searchable supplemental hockey profiles from validated source season/stint rows."""
import collections,json,pathlib
SRC=pathlib.Path("historical-hockey-leagues-acquisition")
OUT=pathlib.Path("historical-hockey-leagues-indexed")
LEAGUES=("NHA","PCHA","WCHL","WHA")
SK="GP G A Pts PIM +/- PPG PPA SHG SHA GWG GTG SOG".split()
GO="GP Min W L T/OL ENG SHO GA SA".split()
TEAM="G W L T OTL Pts SoW SoL GF GA PIM BenchMinor PPG PPC SHA PKG PKC SHF".split()
def read(p):return json.loads(p.read_text())
def put(p,d):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(d,ensure_ascii=False,separators=(",",":"))+"\n")
def metric(r,k):
    v=r.get(k)
    if v is None or v=="":return None
    return int(v)
def totals(rows,keys):
    return {k:sum(r["stats"][k] for r in rows) if rows and all(r["stats"].get(k) is not None for r in rows) else None for k in keys}
def main():
    manifest=read(SRC/"manifest.json"); notice=manifest["attribution"]
    people={}
    for r in read(SRC/"identities.json")["rows"]:
        if r.get("playerID"):
            assert r["playerID"] not in people
            people[r["playerID"]]=r
    coverage={}
    for lg in LEAGUES:
        players=collections.defaultdict(lambda:collections.defaultdict(list)); teams={}; seasons={}
        seen=set(); counts=collections.Counter()
        for y in manifest["leagueSeasons"][lg]:
            sd=SRC/lg/str(y); tables={}
            for path in sorted(sd.glob("*.json")):
                obj=read(path); tables[path.stem]=obj["rows"]
            assert "Teams" in tables
            for item in tables["Teams"]:
                r=item["values"];key=(y,r["tmID"])
                assert key not in teams
                teams[key]={"id":r["tmID"],"franchiseSourceId":r["franchID"],"name":r["name"],"year":y,"stats":{k:metric(r,k) for k in TEAM},"sourceLine":item["sourceLine"]}
            seasons[y]={"league":lg,"startYear":y,"teams":sorted(t for (yr,t) in teams if yr==y),"tables":{k:len(v) for k,v in tables.items()},"attribution":notice}
            # Preserve all source rows separately from profile aggregation.
            put(OUT/lg/"seasons"/(str(y)+".json"),{**seasons[y],"sourceTables":tables})
            for table,kind,keys in (("Scoring","skater",SK),("Goalies","goalie",GO)):
                for item in tables.get(table,[]):
                    r=item["values"];pid=r["playerID"]
                    key=(table,pid,y,r["tmID"],r["stint"])
                    assert key not in seen,key
                    seen.add(key)
                    assert (y,r["tmID"]) in teams,(lg,key)
                    counts[table]+=1
                    for phase,prefix in (("regular",""),("postseason","Post")):
                        if not metric(r,prefix+"GP"):continue
                        # Some postseason headers differ or are absent; preserve null.
                        stats={k:metric(r, "PostT" if prefix and k=="T/OL" else prefix+k) for k in keys}
                        players[pid][kind+"-"+phase].append({"year":y,"team":r["tmID"],"stint":r["stint"],"stats":stats,"sourceTable":table,"sourceLine":item["sourceLine"]})
        index=[];shards=collections.defaultdict(dict)
        for pid,groups in sorted(players.items()):
            m=people.get(pid,{})
            name=" ".join(filter(None,(m.get("firstName"),m.get("lastName")))) or pid
            profile={"id":lg+":"+pid,"sourcePlayerId":pid,"name":name,"sourceIdentity":m or None,"sections":{},"attribution":notice}
            for scope,rs in groups.items():
                keys=SK if scope.startswith("skater") else GO
                byyear=collections.defaultdict(list)
                for r in rs:byyear[r["year"]].append(r)
                profile["sections"][scope]={"careerObserved":totals(rs,keys),"seasons":[{"year":y,"stats":totals(v,keys)} for y,v in sorted(byyear.items())],"stints":rs}
            shard=pid[:2];shards[shard][pid]=profile;index.append({"id":profile["id"],"sourcePlayerId":pid,"name":name,"shard":shard})
        for shard,rows in shards.items():put(OUT/lg/"players"/(shard+".json"),rows)
        put(OUT/lg/"players-index.json",index)
        put(OUT/lg/"teams-index.json",list(teams.values()))
        put(OUT/lg/"seasons-index.json",list(seasons.values()))
        coverage[lg]={"players":len(index),"teamSeasons":len(teams),"seasons":len(seasons),"sourceSkaterRows":counts["Scoring"],"sourceGoalieRows":counts["Goalies"],"unresolvedPlayerIds":sorted(set(players)-set(people))}
        if lg=="WHA":
            p=shards["gr"]["gretzwa01"]["sections"]["skater-regular"]["careerObserved"]
            assert (p["GP"],p["G"],p["A"],p["Pts"])==(80,46,64,110),p
    for p in sorted((SRC/"interleague-series").glob("*/*.json")):
        put(OUT/"interleague-series"/p.parent.name/p.name,read(p))
    put(OUT/"manifest.json",{"schema":1,"source":manifest["source"],"sourceRevision":manifest["sourceRevision"],"sourceTables":manifest["sourceTables"],"attribution":notice,"leagues":coverage,"newGameResults":0,"productionPromotionAllowed":False,"policy":"Separate league-scoped observed season totals only. Unknowns remain null. Source stints retained; no NHL or interleague totals merged. No inferred games or independent completeness certification."})
    print(json.dumps(coverage,sort_keys=True),flush=True)
if __name__=="__main__":main()
