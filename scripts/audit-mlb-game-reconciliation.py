#!/usr/bin/env python3
"""Reconcile overlapping Retrosheet schedule and box-score records conservatively."""
import collections,json,pathlib,re
ROOT=pathlib.Path("historical-data")
def load(p):return json.loads(p.read_text(encoding="utf-8"))
def norm_date(v):return str(v).replace("-","") if v is not None else None
def pair(a,h):return [a,h]
def evidence(g,b):
    return {"date":norm_date(g["date"])==norm_date(b["date"]),
            "teams":pair(g["away"],g["home"])==pair(b.get("visteam",b.get("vteam")),b.get("hometeam",b.get("hteam"))),
            "scores":pair(g["awayScore"],g["homeScore"])==pair(b.get("vruns"),b.get("hruns")),
            "gameNumber":str(g["gameNumber"])==str(b.get("number"))}
def classify(g,b):
    if b.get("gametype")!="regular":return "nonRegular"
    if g is None:return "unmatchedRegular"
    return "exactVerified" if all(evidence(g,b).values()) else "conflicting"
def main():
    result={"schema":1,"policy":"Join only identical Retrosheet game ID, date, oriented teams, score and doubleheader number. Non-regular games remain separate; no fuzzy merges. Counts reflect available archive versions.","years":[]}
    for index in sorted((ROOT/"mlb-player-gamebook/seasons").glob("*/index.json")):
        y=int(index.parent.name);sp=ROOT/"mlb-gamebook/seasons"/str(y)
        if not sp.exists():continue
        spine={};box={}
        for p in sorted(sp.glob("[0-9][0-9].json")):
            for g in load(p)["games"]:
                assert g["id"] not in spine,g["id"];spine[g["id"]]=g
        for p in sorted(index.parent.glob("[0-9][0-9][0-9][0-9][0-9][0-9].json")):
            for g in load(p)["games"]:
                b=g["game"];gid=b["gid"]
                assert gid not in box,gid;box[gid]=g
        c=collections.Counter();links=[];issues=[]
        for gid,g in box.items():
            b=g["game"];old=spine.get(gid);status=classify(old,b);c[status]+=1
            if status=="exactVerified":
                links.append({"gameId":gid,"scheduleId":gid,"boxId":gid,"month":gid[3:9],"method":"exact_id+date+teams+score+game_number","sourceBoxScore":b.get("box")=="y","playerRows":bool(g["batting"] and g["pitching"]),"teamRows":bool(g.get("teamstats"))})
            elif status in ("unmatchedRegular","conflicting"):
                issues.append({"gameId":gid,"status":status,"evidence":evidence(old,b) if old else None,"boxGame":b,"scheduleGame":old})
        linked={r["gameId"] for r in links}
        missing=sorted(set(spine)-linked)
        result["years"].append({"year":y,"scheduleGames":len(spine),"boxArchiveGames":len(box),"counts":dict(c),"scheduleWithoutVerifiedBox":len(missing),"sourceBoxScoreVerified":sum(r["sourceBoxScore"] for r in links),"examples":issues[:10],"scheduleWithoutVerifiedBoxExamples":missing[:10]})
        if y==2025:
            assert len(links)>2300,len(links)
            assert any(r["gameId"]=="NYA202503290" for r in links)
        assert sum(c.values())==len(box)
        print(y,dict(c),"schedule without verified box",len(missing),flush=True)
    assert result["years"]
    totals=collections.Counter()
    for y in result["years"]:totals.update(y["counts"])
    result["totals"]=dict(totals)
    output=pathlib.Path("reconciliation-report.json")
    output.write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n")
    print("TOTAL",dict(totals),flush=True)
if __name__=="__main__":
    # Same teams on the same date are not enough to identify a doubleheader.
    fixture={"date":"2025-03-29","away":"MIL","home":"NYA","awayScore":9,"homeScore":20,"gameNumber":"1"}
    sample={"date":20250329,"visteam":"MIL","hometeam":"NYA","vruns":9,"hruns":20,"number":2,"gametype":"regular"}
    assert classify(fixture,sample)=="conflicting"
    sample["number"]=1
    assert classify(fixture,sample)=="exactVerified"
    sample["gametype"]="exhibition"
    assert classify(fixture,sample)=="nonRegular"
    main()
