#!/usr/bin/env python3
"""Archive-wide NFL passing bound validation, independent of hidden targets."""
import collections, hashlib, importlib.util, json, pathlib
ROOT=pathlib.Path("historical-data/nfl-gamebook")
OUT=pathlib.Path("nfl-passing-recovery-audit")
spec=importlib.util.spec_from_file_location("hsre",pathlib.Path(__file__).with_name("historical-reconstruction-engine.py"))
E=importlib.util.module_from_spec(spec);spec.loader.exec_module(E)
RULE="https://www.nflgsis.com/gsis/documentation/Partners/StatIDs_files/sheet001.html"
def count(v):return type(v) is int and v>=0
def cases(stats):
    a,c=stats.get("attempts"),stats.get("completions")
    if not (count(a) and a>0 and count(c) and c<=a):return []
    result=[]
    if a==c:result.append(("passing_interceptions",a-c))
    if c==0:result.append(("passing_tds",c))
    return result
def trial(target,bound,locator):
    variables={target:{"value":None,"lower":0,"upper":bound,"eligible":True,"evidence":locator,"classification":"unavailable"},
               "__slack":{"value":None,"lower":0,"upper":bound,"eligible":True,"evidence":RULE,"classification":"unavailable"}}
    result=E.solve(variables,[{"terms":{target:1,"__slack":1},"total":bound,"scopeVerified":True,"evidence":[locator,RULE]}])
    return result["values"].get(target)
def selftest():
    assert cases({"attempts":3,"completions":3,"passing_interceptions":8})==[("passing_interceptions",0)]
    assert cases({"attempts":3,"completions":0,"passing_tds":9})==[("passing_tds",0)]
    assert not cases({"attempts":0,"completions":0})
    assert not cases({"attempts":3,"completions":4})
    assert not cases({"attempts":3,"completions":None})
    assert trial("passing_interceptions",0,"test")["value"]==0
def main():
    selftest()
    OUT.mkdir(exist_ok=True); totals=collections.Counter(); years={}; methods=collections.defaultdict(collections.Counter)
    with (OUT/"findings.jsonl").open("w") as f:
        for p in sorted((ROOT/"boxscores").glob("*/*.json")):
            raw=p.read_bytes(); d=json.loads(raw); g=d["game"]; y=g["season"]
            if g["phase"] not in ("REG","POST"):continue
            if not 1999<=y<=2025:continue
            c=years.setdefault(y,collections.Counter());c["games"]+=1;totals["games"]+=1
            seen=set()
            for row in d["players"]:
                pid,team=row["id"],row["team"]
                key=(pid,team);assert key not in seen,(g["id"],key);seen.add(key)
                c["playerRows"]+=1;totals["playerRows"]+=1
                if row.get("matchMethod")!="exact" or team not in (g["team1"],g["team2"]) or not g.get("homeAwayVerified"):
                    c["identityExcluded"]+=1;totals["identityExcluded"]+=1;continue
                s=row["stats"];a=s.get("attempts"); comp=s.get("completions")
                if not count(a) or not count(comp) or comp>a:
                    c["invalidAttemptInputs"]+=1;totals["invalidAttemptInputs"]+=1;continue
                if a==0:continue
                c["positiveAttemptRows"]+=1;totals["positiveAttemptRows"]+=1
                issues=[]
                for metric,limit in (("passing_interceptions",a-comp),("passing_tds",comp)):
                    value=s.get(metric)
                    if value is not None and (not count(value) or value>limit):issues.append(metric)
                if issues:
                    c["sourceConflictRows"]+=1;totals["sourceConflictRows"]+=1
                for target,bound in cases(s):
                    locator=f"{p}#{g['id']}:{team}:{pid}:{target}"
                    candidate=trial(target,bound,locator)
                    if not candidate or candidate["value"]!=0 or candidate["eligibleForOfficialRecords"] is not False:raise AssertionError("zero bound failed")
                    value=s.get(target)
                    status="actual_missing_review_candidate" if value is None and not issues else "holdout_match" if count(value) and value==candidate["value"] else "blocked_by_conflict"
                    for counter in (totals,c,methods[target]):
                        counter["qualifyingTargets"]+=1;counter[status]+=1
                    if status!="holdout_match" or y==1999:
                        f.write(json.dumps({"gameId":g["id"],"season":y,"team":team,"playerId":pid,"target":target,"archivedValue":value,"candidateValue":candidate["value"],"status":status,"sourcePath":str(p),"sourceSha256":hashlib.sha256(raw).hexdigest(),"sourceConflicts":issues,"reviewRequired":True,"eligibleForOfficialRecords":False},separators=(",",":"))+"\n")
    report={"scope":"1999–2025 available NFL regular/postseason statistical participant rows; not a complete participation universe","totals":dict(totals),"seasons":years,"methods":methods,"productionPromotionAllowed":False,"sourceModified":False,"limitations":"Two zero-bound cases only. Eligibility is independent of target values. Source agreement is not independent historical authentication. No nonzero reconstruction or general NFL validation implied."}
    assert totals["games"]>7000
    assert totals["qualifyingTargets"]==sum(totals[k] for k in ("actual_missing_review_candidate","holdout_match","blocked_by_conflict"))
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print(json.dumps(report,sort_keys=True),flush=True)
if __name__=="__main__":main()
