#!/usr/bin/env python3
"""Offline candidate reconciliation; no external requests and no production changes."""
import collections,datetime,hashlib,json,pathlib,re,unicodedata
SRC=pathlib.Path("data/historical-source-pilots/cfb")
ROOT=pathlib.Path("historical-data/ncaaf-gamebook")
OUT=pathlib.Path("cfb-staged-corrections-audit")
def read(p):return json.loads(p.read_text())
def norm(v):return " ".join(re.sub(r"[^a-z0-9]+"," ",unicodedata.normalize("NFKD",str(v)).encode("ascii","ignore").decode().lower()).split())
def day(v):return datetime.date.fromisoformat(str(v)[:10]).isoformat()
def pair(h,a):return tuple(sorted((norm(h),norm(a))))
def scorekey(h,a,hs,vs):return tuple(sorted(((norm(h),int(hs)),(norm(a),int(vs)))))
def main():
    meta=read(SRC/"manifest.json");baseline=read(ROOT/"manifest.json");years={r["year"] for r in baseline["coverage"]}
    dates=collections.defaultdict(list);ids=set()
    for p in sorted((ROOT/"seasons").glob("*/*.json")):
        if p.stem=="index":continue
        for g in read(p)["games"]:
            assert g["id"] not in ids;ids.add(g["id"])
            if g.get("date"):dates[day(g["date"])].append(g)
    assert len(ids)==sum(r["games"] for r in baseline["coverage"])
    results=[];counts=collections.Counter();unique=set()
    for source in meta["sources"]:
        p=pathlib.Path(source["path"]);raw=p.read_bytes();blob=hashlib.sha1(b"blob "+str(len(raw)).encode()+b"\0"+raw).hexdigest()
        assert blob==source["sourceBlobSha"],(p,blob,source["sourceBlobSha"])
        data=json.loads(raw);rows=data.get("rows",data.get("games"));assert len(rows)==source["records"]
        for i,r in enumerate(rows):
            correction=p.name=="repole-corrections.json"
            d=day(r["date"]);h=r.get("homeName",r.get("home"));a=r.get("awayName",r.get("visitor",r.get("away")))
            assert h and a
            y=r.get("season")
            hs=vs=None
            if p.name=="extra-games.json":hs,vs=r["hs"],r["as"]
            elif r.get("score"):
                m=re.fullmatch(r"(\d+)\s*-\s*(\d+)",r["score"])
                if m:vs,hs=map(int,m.groups())
            key=(d,pair(h,a));duplicate=key in unique;unique.add(key)
            named=[g for g in dates[d] if pair(g["home"],g["away"])==key[1]]
            exact=[g["id"] for g in named if hs is not None and scorekey(h,a,hs,vs)==scorekey(g["home"],g["away"],g["homeScore"],g["awayScore"])]
            if correction:status="correction_requires_original_source_identity"
            elif duplicate:status="candidate_duplicate"
            elif "conflict" in str(r.get("note","")).lower():status="source_conflict_review"
            elif exact:status="possible_existing_game"
            elif named:status="possible_score_conflict"
            elif y not in years:status="outside_current_boxscore_spine"
            else:status="unmatched_in_covered_season"
            counts[status]+=1
            results.append({"source":source["source"],"sourceBlobSha":blob,"sourceRow":i+1,"season":y,"date":d,"home":h,"away":a,"homeScore":hs,"awayScore":vs,"status":status,"existingNameCandidates":[g["id"] for g in named],"existingScoreCandidates":exact,"duplicateCandidate":duplicate,"original":r,"productionPromotionAllowed":False})
    assert len(results)==meta["sourceRecords"]==158
    OUT.mkdir(exist_ok=True)
    summary={"sourceRecords":len(results),"distinctDateNamePairs":len(unique),"existingSpineGames":len(ids),"spineSeasons":sorted(years),"classificationCounts":dict(counts),"newPublishedGames":0,"productionPromotionAllowed":False,"policy":"Original source attribution and licenses retained; exact name/date/score matches are candidates, not canonical proof. Historical records outside boxscore coverage are not necessarily absent from other archives. Corrections must be matched to their original source before application."}
    (OUT/"manifest.json").write_text(json.dumps(summary,indent=2)+"\n")
    (OUT/"candidates.json").write_text(json.dumps(results,indent=2)+"\n")
    print("CFB_STAGED_CORRECTION_AUDIT",json.dumps(summary),flush=True)
if __name__=="__main__":main()
