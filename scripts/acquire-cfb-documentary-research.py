#!/usr/bin/env python3
"""Acquire licensed original college-football research; never merge unresolved identities."""
import collections,datetime,hashlib,json,pathlib,urllib.request
ROOT=pathlib.Path("cfb-documentary-acquisition")
BASE="https://puttingupnumbers.com/cfb/data/"
DATASETS={"no-postseason-game":147,"champions-staffs":2018,"coach-tenures":818,"coach-by-season":138,"vacated-games":357,"extra-games":41,"repole-corrections":79,"repole-missing-games":38,"road-game-corrections":49,"home-fields":33}
def put(path,obj):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(obj,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
def main():
    manifest={"schema":1,"source":BASE,"license":"CC BY 4.0","attribution":"Putting Up Numbers, https://puttingupnumbers.com/cfb/data/, CC BY 4.0","datasets":{},"newGameResults":0,"productionPromotionAllowed":False,"policy":"Only expressly licensed original research datasets. Preserve references, source conflicts and source team identifiers. No third-party bulk feeds. No automatic modification of on-field results or official standings. No game-level player statistics implied."}
    for name,baseline in DATASETS.items():
        url=BASE+name+".json"
        req=urllib.request.Request(url,headers={"User-Agent":"Man Cave Sports Book attributed historical data import"})
        with urllib.request.urlopen(req,timeout=60) as f: raw=f.read(16_000_001)
        assert len(raw)<=16_000_000
        obj=json.loads(raw)
        assert obj["license"]=="CC BY 4.0" and obj["credit"] and obj["page"].startswith(BASE)
        rows=obj["rows"];assert isinstance(rows,list) and len(rows)>=baseline,(name,len(rows),baseline)
        groups=collections.defaultdict(list); seen=set();duplicates=0; receipts=0
        for i,r in enumerate(rows):
            assert isinstance(r,dict)
            # Do not redistribute embedded excerpts from third-party pages.
            evidence=r.get("receipts") or []
            if not isinstance(evidence,list):raise ValueError(("invalid evidence",name,i))
            refs=[{k:v for k,v in e.items() if k in ("url","retrieved","title","page","sources")} for e in evidence if isinstance(e,dict)]
            receipts+=len(refs)
            clean={k:v for k,v in r.items() if k!="receipts"}
            if "receipts" in r:clean["receipts"]=refs
            signature=hashlib.sha256(json.dumps(clean,sort_keys=True,ensure_ascii=False).encode()).hexdigest()
            repeated=signature in seen;seen.add(signature);duplicates+=repeated
            key=r.get("season",r.get("year"))
            group=str(key) if type(key) is int and 1800<=key<=2100 else "other"
            groups[group].append({"sourceRow":i+1,"sourceRowHash":signature,"duplicateCandidate":repeated,"status":"documentary_review","values":clean})
            if name=="extra-games":
                datetime.date.fromisoformat(r["date"])
                assert r["home"]!=r["away"] and all(type(r[k]) is int and r[k]>=0 for k in ("home_points","away_points"))
        meta={"url":url,"page":obj["page"],"credit":obj["credit"],"sourceSha256":hashlib.sha256(raw).hexdigest(),"rows":len(rows),"baselineRows":baseline,"duplicates":duplicates,"evidenceReferences":receipts,"groups":sorted(groups)}
        for key,items in groups.items():put(ROOT/name/(key+".json"),{"source":meta,"dataset":name,"rows":items,"attribution":obj["credit"]})
        manifest["datasets"][name]=meta
        print(name,len(rows),"source rows",receipts,"evidence links",duplicates,"duplicate candidates",flush=True)
    manifest["totalDocumentaryRows"]=sum(x["rows"] for x in manifest["datasets"].values())
    assert manifest["totalDocumentaryRows"]>=3718
    put(ROOT/"manifest.json",manifest)
    print("CFB_DOCUMENTARY",json.dumps({"datasets":len(manifest["datasets"]),"rows":manifest["totalDocumentaryRows"],"newGameResults":0}),flush=True)
if __name__=="__main__":main()
