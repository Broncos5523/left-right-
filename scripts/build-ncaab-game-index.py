#!/usr/bin/env python3
"""Build compact school game histories and selected box-score shards for staging."""
import collections,hashlib,json,pathlib,importlib.util
spec=importlib.util.spec_from_file_location("recordbook",pathlib.Path(__file__).with_name("build-ncaab-recordbook-staging.py"))
book=importlib.util.module_from_spec(spec);spec.loader.exec_module(book)
ROOT=book.ROOT;OUT=pathlib.Path("ncaab-controller-staging")
def read(p):return json.loads(p.read_text())
def put(p,v):book.audit.put(OUT/p,v)
def main():
    m=read(OUT/"manifest.json");assert m["productionPromotionAllowed"] is False
    allids=set();totals=collections.Counter()
    for c in m["coverage"]:
        y=c["year"];hist=collections.defaultdict(list);cnt=collections.Counter()
        for p in sorted((ROOT/"seasons"/str(y)).glob("????-??.json")):
            groups=collections.defaultdict(dict)
            for g in read(p)["games"]:
                gid=g["id"];assert gid.isdigit() and gid not in allids;allids.add(gid)
                h,a=g["homeId"],g["awayId"];phase=g["phase"]
                critical,flags=book.classify(g)
                status="missing" if not g["players"] else "withheld" if critical else "field_isolated" if flags else "selected"
                cnt["games"]+=1;cnt[status]+=1
                tag=hashlib.sha256(gid.encode()).hexdigest()[:1]
                path=f"game-boxes/{y}/{p.stem}-{tag}.json"
                item={k:g[k] for k in ("id","date","phase","homeId","awayId","home","away","homeScore","awayScore")}
                item.update(boxStatus=status,path=path)
                for tid in (h,a):hist[(tid,phase)].append(item)
                rows=[]
                if not critical:
                    for r in g["players"]:
                        stats,mask=book.sanitized(r,flags.get(r["id"],[]))
                        rows.append({"id":r["id"],"name":r["name"],"teamId":r["teamId"],"stats":stats,"maskedFields":mask,"playerPath":"players/"+hashlib.sha256(r["id"].encode()).hexdigest()[:3]+".json"})
                    assert all(sum(r["stats"]["pts"] for r in rows if r["teamId"]==tid)==score for tid,score in ((h,g["homeScore"]),(a,g["awayScore"])))
                cnt["selectedRows"]+=len(rows)
                groups[tag][gid]={"game":item,"players":rows,"issues":sorted(critical),"originalPlayerRows":len(g["players"])}
            for tag,rows in groups.items():put(pathlib.Path(f"game-boxes/{y}/{p.stem}-{tag}.json"),rows)
        for (tid,phase),rows in hist.items():
            summary=read(OUT/f"schools/{tid}/{y}-{phase}.json")
            assert len(rows)==summary["gameResults"]["games"]
            assert sum(r["boxStatus"] in ("selected","field_isolated") for r in rows)==summary["gameResults"]["gamesWithSelectedBox"]
            put(pathlib.Path(f"schools/{tid}/{y}-{phase}-games.json"),sorted(rows,key=lambda r:(r["date"],r["id"]),reverse=True))
        assert cnt["games"]==c["games"] and cnt["selectedRows"]==c.get("selectedRows",0)
        assert cnt["selected"]+cnt["field_isolated"]==c.get("selectedGames",0)
        assert cnt["missing"]+cnt["withheld"]==c.get("withheldGames",0)
        assert sum(map(len,hist.values()))==2*cnt["games"]
        totals.update(cnt)
        print("NCAAB_GAME_INDEX_YEAR",json.dumps({"year":y,**cnt},sort_keys=True),flush=True)
    assert len(allids)==m["totals"]["games"]
    m["gameIndex"]={"status":"built","counts":dict(totals),"policy":"Original archived game results retained even where no selected box exists. Withheld players excluded; isolated fields remain null. No supplemental records or official completeness claim."}
    files=[p for p in OUT.rglob("*.json") if p.name!="manifest.json"]
    m["files"]=len(files);m["bytes"]=sum(p.stat().st_size for p in files)
    put(pathlib.Path("manifest.json"),m)
    print("NCAAB_GAME_INDEX_TOTALS",json.dumps(dict(totals),sort_keys=True),flush=True)
if __name__=="__main__":main()
