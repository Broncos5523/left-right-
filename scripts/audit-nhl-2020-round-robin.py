#!/usr/bin/env python3
"""Audit 2020 NHL postseason games missing from the schedule source, without inventing scores."""
import collections,csv,hashlib,itertools,json,pathlib
import pyarrow.parquet as pq
SRC=pathlib.Path("nhl-box-history-staging")
OUT=pathlib.Path("nhl-2020-schedule-audit")
EAST=("BOS","TBL","WSH","PHI")
WEST=("STL","COL","VGK","DAL")
EXPECTED={tuple(sorted(p)) for c in (EAST,WEST) for p in itertools.combinations(c,2)}
def main():
    OUT.mkdir(exist_ok=True)
    m=json.loads((SRC/"manifest.json").read_text());assert not m["gaps"]
    def load(d):
        a=next(x for x in m["assets"] if x["dataset"]==d and x["season"]==2020)
        p=SRC/f"{d}_2020.parquet";assert hashlib.sha256(p.read_bytes()).hexdigest()==a["sha256"]
        return pq.ParquetFile(p)
    finals=set();all_schedule={}
    for b in load("nhl_schedule").iter_batches(columns=["game_id","game_type","game_state","home_score","away_score"]):
        for r in b.to_pylist():
            g=str(r["game_id"]);all_schedule[g]=r
            if str(r["game_state"]).upper() in ("FINAL","OFF") and r["home_score"] is not None and r["away_score"] is not None:finals.add(g)
    boxes=collections.defaultdict(list);players=collections.defaultdict(set)
    for b in load("team_box").iter_batches(columns=["game_id","game_date","team_id","team_abbrev","home_away","goals"]):
        for r in b.to_pylist():
            g=str(r["game_id"])
            if g not in finals:boxes[g].append(r)
    for b in load("player_box").iter_batches(columns=["game_id","team_id","player_id"]):
        for r in b.to_pylist():
            g=str(r["game_id"])
            if g in boxes:players[g].add((r["team_id"],r["player_id"]))
    approved=[];rejected=[];pairs=collections.Counter()
    for g,rs in sorted(boxes.items()):
        pair=tuple(sorted(str(r["team_abbrev"]) for r in rs))
        dates={str(r["game_date"])[:10] for r in rs}
        ids={r["team_id"] for r in rs}
        ok=len(rs)==2 and len(ids)==2 and pair in EXPECTED and len(dates)==1 and "2020-08-02"<=next(iter(dates))<="2020-08-09" and g.startswith("201903") and {t for t,p in players[g]}==ids and all(r["goals"] is not None for r in rs)
        record={"gameId":g,"teams":rs,"playerTeamKeys":len(players[g]),"scheduleRecord":all_schedule.get(g)}
        if ok:approved.append(record);pairs[pair]+=1
        else:rejected.append(record)
    confirmed=len(approved)==12 and set(pairs)==EXPECTED and all(v==1 for v in pairs.values()) and not rejected
    report={"sourceRun":48924407384,"candidateGames":len(boxes),"matchedRoundRobinGames":len(approved),"fullRoundRobinPairSetConfirmed":confirmed,"candidates":approved,"unresolved":rejected,"officialClassificationSource":"https://www.nhl.com/news/edmonton-toronto-chosen-as-hub-cities-for-return-to-play-plan-317371532","productionPromotionAllowed":False,"policy":"Match expected round-robin team pairs, August 2–9 date, postseason ID and player/team agreement. Box goals are not automatically official game scores, especially in shootouts. Classification audit only; no final score fabrication."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2,default=str)+"\n")
    print("NHL_ROUND_ROBIN_AUDIT",json.dumps(report,default=str),flush=True)
    assert confirmed,"Round-robin candidate validation failed"
if __name__=="__main__":main()
