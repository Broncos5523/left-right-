#!/usr/bin/env python3
"""Preserve evidence for unresolved first-decade NHL games."""
import collections,csv,gzip,hashlib,json,pathlib
ROOT=pathlib.Path("nhl-first-decade-career-staging")
OUT=pathlib.Path("nhl-first-decade-gap-audit")
SOURCES=[("nhl-inaugural-game-staging",48932239556),("nhl-1922-1926-game-staging",48976329533)]
def main():
    OUT.mkdir(exist_ok=True)
    m=json.loads((ROOT/"manifest.json").read_text());assert m["sourceGames"]==772 and m["reconciledGames"]==768
    with gzip.open(ROOT/"scoring-audit.csv.gz","rt",encoding="utf-8",newline="") as f:
        missing={r["gameId"]:r for r in csv.DictReader(f) if r["coverageStatus"]!="reconciled_scoring"}
    assert len(missing)==4
    evidence=collections.defaultdict(lambda:collections.defaultdict(list));seen=set()
    for folder,run in SOURCES:
        src=pathlib.Path(folder);meta=json.loads((src/"manifest.json").read_text())
        for a in meta["assets"]:
            b=(src/a["file"]).read_bytes();assert hashlib.sha256(b).hexdigest()==a["sha256"]
            rows=json.loads(b)["data"];assert len(rows)==a["rows"]
            for r in rows:
                g=str(r["gameId"])
                if g not in missing:continue
                role=a["role"];p=str(r["teamId" if role=="team" else "playerId"]);key=(g,role,p);assert key not in seen;seen.add(key)
                evidence[g][role].append({"sourceRun":run,"sourceFile":a["file"],"sourceSHA256":a["sha256"],"record":r})
    summaries=[]
    for g,a in sorted(missing.items()):
        roles=evidence[g];assert roles["team"],g
        absent=[k for k in ("team","skater","goalie") if not roles[k]]
        sides={}
        for side in ("H","R"):
            tm=[z["record"] for z in roles["team"] if z["record"]["homeRoad"]==side]
            assert len(tm)==1
            sk=[z["record"] for z in roles["skater"] if z["record"]["homeRoad"]==side]
            go=[z["record"] for z in roles["goalie"] if z["record"]["homeRoad"]==side]
            t=tm[0];gvals=[r.get("goals") for r in sk+go]
            total=sum(gvals) if sk and go and all(isinstance(v,int) for v in gvals) else None
            sides[side]={"teamId":t["teamId"],"teamName":t.get("teamFullName"),"goalsFor":t.get("goalsFor"),"goalsAgainst":t.get("goalsAgainst"),"skaterRows":len(sk),"goalieRows":len(go),"playerGoalSum":total,"scoreDifference":t["goalsFor"]-total if total is not None and isinstance(t.get("goalsFor"),int) else None,"goalScorers":[{"playerId":r["playerId"],"name":r.get("skaterFullName") or r.get("goalieFullName"),"goals":r.get("goals")} for r in sk+go if r.get("goals")]}
        summaries.append({"gameId":g,"gameDate":roles["team"][0]["record"].get("gameDate"),"seasonStart":a["seasonStart"],"gameType":a["gameType"],"status":a["coverageStatus"],"absentReports":absent,"sides":sides,"referenceBoxscore":f"https://api-web.nhle.com/v1/gamecenter/{g}/boxscore"})
        (OUT/f"{g}-source-evidence.json").write_text(json.dumps(roles,indent=2)+"\n")
    report={"sourceCareerRun":48976825680,"sourceGames":772,"unresolvedGames":4,"games":summaries,"productionPromotionAllowed":False,"policy":"Original source records preserved. Candidate reference URLs are not asserted available. No scoring corrections inferred from discrepancies; official boxscore or independent historical records required."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NHL_FIRST_DECADE_GAPS",json.dumps(report),flush=True)
if __name__=="__main__":main()
