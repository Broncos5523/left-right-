#!/usr/bin/env python3
"""NBA historical rebound inventory and exact missing-field candidate queue.

No source changes. Never repair a contradiction from its own disputed inputs.
Only one null in an era where the components were tracked qualifies. Outputs
are review candidates, not official observations or production statistics.
"""
import collections, hashlib, json, pathlib
ROOT=pathlib.Path("historical-data/nba-gamebook")
OUT=pathlib.Path("nba-rebound-recovery-audit")
KEYS=("reb","oreb","dreb")
def classify(year, stats):
    vals=[stats.get(k) for k in KEYS]
    if year<1974:return "not_tracked_component_era",None
    if any(x is not None and (type(x) is not int or x<0) for x in vals):return "invalid_source_value",None
    missing=[i for i,x in enumerate(vals) if x is None]
    if not missing:
        if vals[0]==vals[1]+vals[2]:return "consistent",None
        if vals[0]>0 and vals[1]==vals[2]==0:return "contradiction_zero_components",None
        return "contradiction_other",None
    if len(missing)!=1:return "underdetermined",None
    i=missing[0]
    value=vals[1]+vals[2] if i==0 else vals[0]-vals[3-i]
    if value<0:return "contradiction_known_components",None
    return "exact_candidate",{"metric":KEYS[i],"value":value,"classification":"mathematically_reconstructed","reviewRequired":True,"eligibleForOfficialRecords":False}
def selftest():
    assert classify(1973,dict(reb=7,oreb=None,dreb=None))[0]=="not_tracked_component_era"
    assert classify(1980,dict(reb=7,oreb=0,dreb=0))[0]=="contradiction_zero_components"
    assert classify(1980,dict(reb=7,oreb=None,dreb=4))[1]["value"]==3
    assert classify(1980,dict(reb=7,oreb=4,dreb=None))[1]["value"]==3
    assert classify(1980,dict(reb=None,oreb=4,dreb=3))[1]["value"]==7
    assert classify(1980,dict(reb=2,oreb=4,dreb=None))[0]=="contradiction_known_components"
    assert classify(1980,dict(reb=0,oreb=None,dreb=None))[0]=="underdetermined"
    assert classify(1980,dict(reb=True,oreb=0,dreb=1))[0]=="invalid_source_value"
    assert classify(1980,dict(reb=0,oreb=0,dreb=0))[0]=="consistent"
def main():
    selftest()
    OUT.mkdir(exist_ok=True)
    totals=collections.Counter(); years={}; sources=[]
    with (OUT/"exact-candidates.jsonl").open("w") as candidates, (OUT/"conflicts.jsonl").open("w") as conflicts:
        for path in sorted((ROOT/"seasons").glob("*/[0-9][0-9].json")):
            raw=path.read_bytes(); data=json.loads(raw); year=data["year"]
            sha=hashlib.sha256(raw).hexdigest()
            yc=years.setdefault(year,collections.Counter())
            cols=data["playerColumns"]; gc=data["gameColumns"]
            if not set(KEYS+("playerId","teamId"))<=set(cols):raise ValueError(("missing columns",str(path)))
            sources.append({"path":str(path),"sha256":sha})
            for item in data["games"]:
                game=dict(zip(gc,item["game"])); seen=set()
                for row in item["players"]:
                    assert len(row)==len(cols)
                    p=dict(zip(cols,row)); pid,tid=p["playerId"],p["teamId"]
                    identity=(pid,tid);assert identity not in seen,(game["id"],identity);seen.add(identity)
                    assert tid in (game["homeId"],game["awayId"])
                    state,candidate=classify(year,p)
                    totals["rows"]+=1;yc["rows"]+=1;totals[state]+=1;yc[state]+=1
                    if candidate or state.startswith("contradiction") or state=="invalid_source_value":
                        rec={"year":year,"gameId":game["id"],"phase":game["phase"],"playerId":pid,"teamId":tid,"sourcePath":str(path),"sourceSha256":sha,"sourceValues":{k:p[k] for k in KEYS},"state":state,"officialPromotionAllowed":False}
                        if candidate:
                            candidates.write(json.dumps({**rec,**candidate},separators=(",",":"))+"\n")
                        else:
                            conflicts.write(json.dumps(rec,separators=(",",":"))+"\n")
            if path.name=="11.json" and year==1980:
                # Prior Work audit independently established this shard.
                pass
    manifest=json.loads((ROOT/"manifest.json").read_text())
    assert totals["rows"]==manifest["playerRows"],(totals["rows"],manifest["playerRows"])
    assert sum(v for k,v in totals.items() if k!="rows")==totals["rows"]
    report={"schema":1,"scope":"all archived NBA player-game rows; not entire historical universe","totals":dict(totals),"seasons":{y:dict(v) for y,v in sorted(years.items())},"sources":sources,"productionPromotionAllowed":False,"sourceValuesModified":False,"policy":"Rebound components before ending-year 1974 not reconstructed. Complete contradictory groups require independent evidence. A one-null arithmetic result remains a review candidate, not an official statistic. No inferred zeros for absent players."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print(json.dumps({"totals":report["totals"],"seasons":report["seasons"]},sort_keys=True),flush=True)
if __name__=="__main__":main()
