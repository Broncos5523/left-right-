#!/usr/bin/env python3
"""Reconcile documentary game candidates against the currently imported NCAA result spine.
Names are candidate discovery only, never canonical identity proof.
"""
import collections,datetime,json,pathlib,re,unicodedata
SRC=pathlib.Path("cfb-documentary-acquisition")
ROOT=pathlib.Path("historical-data/ncaaf-gamebook")
OUT=pathlib.Path("cfb-documentary-reconciliation")
def read(p):return json.loads(p.read_text())
def norm(v):
    return " ".join(re.sub(r"[^a-z0-9]+"," ",unicodedata.normalize("NFKD",str(v)).encode("ascii","ignore").decode().lower()).split())
def date(v):
    return datetime.date.fromisoformat(str(v)[:10]).isoformat()
def make_key(h,a,hs,vs):
    return tuple(sorted(((norm(h),hs),(norm(a),vs))))
def parse(name,r):
    if name=="extra-games":
        return (r["season"],date(r["date"]),r["home_name"],r["away_name"],r["home_points"],r["away_points"])
    if name=="repole-missing-games":
        match=re.fullmatch(r"(\d+)\s*-\s*(\d+)",r["score"])
        if not match:raise ValueError(("unsupported score",r))
        vs,hs=map(int,match.groups())
        return (r["season"],date(r["date"]),r["home"],r["visitor"],hs,vs)
    raise ValueError(name)
def main():
    manifest=read(SRC/"manifest.json")
    baseline=read(ROOT/"manifest.json");years={r["year"] for r in baseline["coverage"]}
    dates=collections.defaultdict(list); identities=set();source_games=0
    for p in sorted((ROOT/"seasons").glob("*/*.json")):
        if p.stem=="index":continue
        for g in read(p)["games"]:
            assert g["id"] not in identities
            identities.add(g["id"]);source_games+=1
            if g.get("date"):
                dates[date(g["date"])].append(g)
    assert source_games==sum(r["games"] for r in baseline["coverage"]),(source_games,baseline["coverage"])
    findings=[];counts=collections.Counter();byyear=collections.defaultdict(collections.Counter);candidate_keys={}
    for name in ("extra-games","repole-missing-games"):
        for p in sorted((SRC/name).glob("*.json")):
            for item in read(p)["rows"]:
                r=item["values"]
                y,d,h,a,hs,vs=parse(name,r)
                key=(d,make_key(h,a,hs,vs))
                ref={"dataset":name,"sourceRow":item["sourceRow"],"sourceRowHash":item["sourceRowHash"]}
                prior=candidate_keys.get(key);candidate_keys.setdefault(key,ref)
                matches=[];same_names=[]
                for g in dates[d]:
                    if {norm(g["home"]),norm(g["away"])}=={norm(h),norm(a)}:
                        same_names.append(g["id"])
                        if make_key(g["home"],g["away"],g["homeScore"],g["awayScore"])==key[1]:matches.append(g["id"])
                conflict="conflict" in str(r.get("note","")).lower()
                if prior:status="possible_documentary_duplicate"
                elif conflict:status="explicit_source_conflict"
                elif matches:status="possible_existing_match"
                elif same_names:status="possible_score_conflict"
                elif y not in years:status="outside_imported_seasons"
                else:status="in_scope_unmatched_names"
                counts[status]+=1;byyear[y][status]+=1
                findings.append({**ref,"season":y,"date":d,"home":h,"away":a,"homeScore":hs,"awayScore":vs,"status":status,"existingExactNameScoreCandidates":matches,"existingNamePairCandidates":same_names,"documentaryDuplicateCandidate":prior,"sourceConflictFlag":conflict,"rawSourceValues":r,"officialPromotionAllowed":False})
    assert len(findings)==sum(manifest["datasets"][n]["rows"] for n in ("extra-games","repole-missing-games"))
    OUT.mkdir(exist_ok=True)
    report={"schema":1,"importedSpineGames":source_games,"importedSeasons":sorted(years),"candidateRows":len(findings),"classificationCounts":dict(counts),"bySeason":byyear,"newPublishedGameResults":0,"productionPromotionAllowed":False,"attribution":manifest["attribution"],"policy":"Name/date/score comparisons are candidate discovery only. An uncovered year is not independent game verification. Unmatched names may be aliases, time-zone differences or omissions. Corrections and vacated results require separate identity and on-field/administrative review."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    (OUT/"game-candidates.json").write_text(json.dumps(findings,indent=2,ensure_ascii=False)+"\n")
    print(json.dumps(report,sort_keys=True),flush=True)
if __name__=="__main__":main()
