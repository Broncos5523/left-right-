#!/usr/bin/env python3
"""Inventory exact NCAA men's basketball gaps; sample public ESPN summary availability."""
import collections,datetime,hashlib,json,pathlib,re,time,urllib.request,urllib.error
from zoneinfo import ZoneInfo
ROOT=pathlib.Path("historical-data/ncaab-gamebook")
OUT=pathlib.Path("ncaab-historical-probe")
YEARS=(2002,2003,2004,2005,2006,2007,2009,2017,2022,2025)
BASE="https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/summary?event="
def read(p):return json.loads(p.read_text())
def put(p,v):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(v,ensure_ascii=False,separators=(",",":"))+"\n")
def integer(v):
    if v is None or str(v).strip() in ("","--","-","N/A"):return None
    s=str(v).strip()
    if not re.fullmatch(r"[+-]?\d+",s):return None
    return int(s)
def parse_player(labels,row):
    s=dict(zip(labels,row.get("stats",[])))
    result={}
    for k,label in (("pts","PTS"),("reb","REB"),("oreb","OREB"),("dreb","DREB"),("ast","AST"),("stl","STL"),("blk","BLK"),("tov","TO"),("pf","PF")):
        result[k]=integer(s.get(label))
    for label,m,a in (("FG","fgm","fga"),("3PT","fg3m","fg3a"),("FT","ftm","fta")):
        match=re.fullmatch(r"(\d+)-(\d+)",str(s.get(label,"")).strip())
        result[m],result[a]=map(int,match.groups()) if match else (None,None)
    result["minutesReported"]=s.get("MIN")
    return result
def validate(g,d):
    issues=[];players=[];seen=set()
    competition=next((c for c in d.get("header",{}).get("competitions",[]) if str(c.get("id"))==g["id"]),None)
    if not competition:return ["event_identity_unavailable"],[],None
    if not competition.get("status",{}).get("type",{}).get("completed"):issues.append("not_completed")
    raw_date=str(competition.get("date",""))
    dates={"reportedTimestamp":raw_date,"archiveDate":g["date"],"utcDate":None,"easternDate":None,"status":"unresolved"}
    try:
        dt=datetime.datetime.fromisoformat(raw_date.replace("Z","+00:00"))
        if dt.tzinfo is not None:
            dates["utcDate"]=dt.astimezone(datetime.timezone.utc).date().isoformat()
            dates["easternDate"]=dt.astimezone(ZoneInfo("America/New_York")).date().isoformat()
    except ValueError:pass
    if raw_date[:10]==g["date"]:dates["status"]="exact_reported_date"
    elif g["date"] in (dates["utcDate"],dates["easternDate"]):dates["status"]="explicit_timestamp_timezone_match"
    else:issues.append("date_conflict")
    # Date normalization is never sufficient by itself: IDs, final scores,
    # completed status and home/away team orientation must still match.
    competition={"dateEvidence":dates,"id":competition.get("id"),"competitors":competition.get("competitors"),"status":competition.get("status")}
    sides={c.get("homeAway"):(str(c.get("team",{}).get("id")),integer(c.get("score"))) for c in competition.get("competitors",[])}
    if sides!={"home":(g["homeId"],g["homeScore"]),"away":(g["awayId"],g["awayScore"])}:issues.append("team_or_final_score_conflict")
    for box in d.get("boxscore",{}).get("players",[]):
        tid=str(box.get("team",{}).get("id"))
        if tid not in (g["homeId"],g["awayId"]):issues.append("unexpected_box_team");continue
        groups=box.get("statistics",[])
        for group in groups:
            labels=[str(x).upper() for x in group.get("labels",[])]
            if "PTS" not in labels:continue
            for r in group.get("athletes",[]):
                if r.get("didNotPlay") is True:continue
                athlete=r.get("athlete",{});pid=str(athlete.get("id") or "")
                if not pid or pid in seen:issues.append("missing_or_duplicate_player_id");continue
                if len(labels)!=len(r.get("stats",[])):issues.append("stat_column_mismatch");continue
                s=parse_player(labels,r);seen.add(pid)
                if type(s["pts"]) is not int:issues.append("missing_player_points")
                if all(type(s[k]) is int for k in ("pts","fgm","fg3m","ftm")) and s["pts"]!=2*s["fgm"]+s["fg3m"]+s["ftm"]:issues.append("player_scoring_identity")
                if all(type(s[k]) is int for k in ("reb","oreb","dreb")) and s["reb"]!=s["oreb"]+s["dreb"]:issues.append("player_rebound_identity")
                for m,a in (("fgm","fga"),("fg3m","fg3a"),("ftm","fta"),("fg3m","fgm"),("fg3a","fga")):
                    if all(type(s[k]) is int for k in (m,a)) and not 0<=s[m]<=s[a]:issues.append("shooting_bounds")
                players.append({"id":pid,"teamId":tid,"name":athlete.get("displayName"),"stats":s})
    for tid,score in ((g["homeId"],g["homeScore"]),(g["awayId"],g["awayScore"])):
        rows=[p["stats"]["pts"] for p in players if p["teamId"]==tid]
        if not rows or any(v is None for v in rows) or sum(rows)!=score:issues.append("player_points_conflict:"+tid)
    if not players:issues.append("no_player_box")
    return sorted(set(issues)),players,competition
def main():
    manifest=read(ROOT/"manifest.json");counts=collections.Counter();sample=[];seen=set();by_year=[]
    for baseline in manifest["coverage"]:
        y=baseline["year"];c=collections.Counter();queue=[]
        for p in sorted((ROOT/"seasons"/str(y)).glob("????-??.json")):
            for g in read(p)["games"]:
                assert g["id"] not in seen;seen.add(g["id"]);c["games"]+=1
                c["playerRows"]+=len(g["players"])
                if not g["players"]:reason="missing_player_box"
                else:
                    points={tid:sum(r["stats"]["pts"] for r in g["players"] if r["teamId"]==tid) for tid in (g["homeId"],g["awayId"])}
                    reason="player_score_conflict" if points!={g["homeId"]:g["homeScore"],g["awayId"]:g["awayScore"]} else None
                if reason:
                    c[reason]+=1
                    queue.append({k:g[k] for k in ("id","date","phase","homeId","awayId","home","away","homeScore","awayScore")}|{"reason":reason,"originalPlayerRows":len(g["players"])})
        assert c["games"]==baseline["games"] and c["playerRows"]==baseline["playerRows"],(y,c,baseline)
        assert c["missing_player_box"]==baseline["games"]-baseline["gamesWithPlayerRows"]
        assert c["player_score_conflict"]==baseline["gamesWithPlayerRows"]-baseline["bothTeamPointsReconciled"]
        if queue:put(OUT/"recovery-queue"/f"{y}.json",queue)
        if y in YEARS:
            # Fixed, geographically neutral sample across calendar order; not a coverage estimate.
            for kind in ("missing_player_box","player_score_conflict"):
                subset=[r for r in queue if r["reason"]==kind]
                if subset:
                    for i in sorted({0,len(subset)//2,len(subset)-1} if kind=="missing_player_box" else {len(subset)//2}):
                        sample.append(subset[i]|{"year":y})
        counts.update(c);by_year.append({"year":y,**c})
    assert counts["games"]==manifest["games"] and counts["playerRows"]==manifest["playerRows"]
    put(OUT/"inventory.json",{"totals":dict(counts),"years":by_year,"sampleSize":len(sample),"productionPromotionAllowed":False})
    print("NCAAB_GAP_INVENTORY",json.dumps({"totals":dict(counts),"sampleSize":len(sample)},sort_keys=True),flush=True)
    reports=[];results=collections.Counter();stop=False
    for g in sample:
        r={"game":g,"source":BASE+g["id"],"productionPromotionAllowed":False}
        if stop:r["status"]="not_attempted_after_access_limit"
        else:
            try:
                req=urllib.request.Request(r["source"],headers={"Accept":"application/json","User-Agent":"MCSB historical statistics research"})
                with urllib.request.urlopen(req,timeout=15) as resp:raw=resp.read(4000001)
                assert len(raw)<=4000000
                d=json.loads(raw);issues,players,c=validate(g,d)
                r.update(status="recovered_candidate" if not issues else "source_review",issues=issues,playerRows=len(players),sha256=hashlib.sha256(raw).hexdigest(),dateEvidence=c.get("dateEvidence") if c else None)
                # Retain exact team-side scoring observations as evidence for future review;
                # a one-sided box is not a complete game and enters no career totals.
                r["teamSideEvidence"]={}
                for tid,score in ((g["homeId"],g["homeScore"]),(g["awayId"],g["awayScore"])):
                    side=[p for p in players if p["teamId"]==tid];pts=[p["stats"]["pts"] for p in side]
                    r["teamSideEvidence"][tid]={"rows":len(side),"expectedPoints":score,"observedPoints":sum(pts) if pts and all(type(v) is int for v in pts) else None,"scoringSumMatches":bool(pts) and all(type(v) is int for v in pts) and sum(pts)==score}
                # Preserve candidate evidence locally in CI only; no raw records in repository.
                if not issues:put(OUT/"candidate-boxes"/(g["id"]+".json"),{"game":g,"players":players,"source":r["source"],"sha256":r["sha256"],"dateEvidence":r["dateEvidence"],"productionPromotionAllowed":False})
            except urllib.error.HTTPError as e:
                r.update(status="http_error",httpStatus=e.code)
                if e.code in (401,403,429):stop=True
            except (OSError,ValueError,AssertionError,TypeError,KeyError) as e:r.update(status="source_or_schema_unavailable",error=str(e)[:300])
            time.sleep(1.5)
        results[r["status"]]+=1;reports.append(r)
        print("NCAAB_BOX_PROBE",json.dumps(r,sort_keys=True),flush=True)
    put(OUT/"probe-report.json",{"results":dict(results),"games":reports,"productionPromotionAllowed":False,"policy":"Deterministic small public ESPN summary sample, not a representative estimate of all missing games. Exact game ID, date or timestamp-supported UTC/Eastern date, oriented team IDs, final scores and player scoring sums required. Unknown metrics stay null; no synthetic players or statistics. No retries after access denial or rate limit. Rights/provenance review required before publishing."})
    print("NCAAB_PROBE_TOTALS",json.dumps(dict(results),sort_keys=True),flush=True)
if __name__=="__main__":main()
