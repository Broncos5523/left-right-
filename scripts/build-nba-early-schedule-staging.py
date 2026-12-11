#!/usr/bin/env python3
"""Stage a source-native early BAA/NBA schedule with a conservative original-catalog overlap audit."""
import collections,csv,datetime,hashlib,io,json,pathlib,urllib.request
ROOT=pathlib.Path("historical-data/nba-gamebook")
OUT=pathlib.Path("nba-early-schedule-staging")
PIN="4c1ff5e3aef1816ae04af63218015066e186c147"
URL=f"https://raw.githubusercontent.com/fivethirtyeight/data/{PIN}/nba-elo/nbaallelo.csv"
def read(p):return json.loads(p.read_text())
def put(p,v):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(v,ensure_ascii=False,separators=(",",":"))+"\n")
def key(y,date,phase,scores):return (y,date,phase,tuple(sorted(scores)))
def dateval(s):
    for fmt in ("%m/%d/%Y","%Y-%m-%d"):
        try:return datetime.datetime.strptime(s,fmt).date().isoformat()
        except ValueError:pass
    raise ValueError(("unknown date format",s))
def main():
    baseline=read(ROOT/"manifest.json")["coverage"]
    old={};old_by_key=collections.defaultdict(list);old_by_date=collections.defaultdict(list)
    for y in range(1947,1955):
        count=0
        for p in sorted((ROOT/"seasons"/str(y)).glob("[0-9][0-9].json")):
            for r in read(p)["games"]:
                g=r["game"];gid,date,phase,h,a,hs,away=g
                assert gid not in old and hs!=away
                old[gid]=g;count+=1
                old_by_key[key(y,date,phase,(hs,away))].append(gid)
                old_by_date[(y,date)].append(gid)
        assert count==baseline[str(y)]["games"],("incomplete archive",y,count)
    with urllib.request.urlopen(URL,timeout=120) as r:raw=r.read(25000001)
    assert len(raw)<=25000000
    sha=hashlib.sha256(raw).hexdigest()
    source=collections.defaultdict(list)
    for r in csv.DictReader(io.StringIO(raw.decode("utf-8-sig"))):
        y=int(r["year_id"])
        if not 1947<=y<=1954 or r["lg_id"] not in ("NBA","BAA"):continue
        assert r["is_playoffs"] in ("0","1") and r["game_location"] in ("H","A","N")
        source[r["game_id"]].append({"season":y,"date":dateval(r["date_game"]),"phase":"POST" if r["is_playoffs"]=="1" else "REG","teamCode":r["team_id"],"franchiseSourceLabel":r["fran_id"],"opponentCode":r["opp_id"],"opponentFranchiseSourceLabel":r["opp_fran"],"points":int(r["pts"]),"opponentPoints":int(r["opp_pts"]),"location":r["game_location"],"result":r["game_result"],"leagueSourceLabel":r["lg_id"]})
    schedule={};source_by_key=collections.defaultdict(list)
    for sid,rs in source.items():
        assert len(rs)==2,(sid,len(rs))
        a,b=rs
        assert (a["season"],a["date"],a["phase"],a["teamCode"],a["opponentCode"],a["points"],a["opponentPoints"],a["franchiseSourceLabel"],a["opponentFranchiseSourceLabel"])==(b["season"],b["date"],b["phase"],b["opponentCode"],b["teamCode"],b["opponentPoints"],b["points"],b["opponentFranchiseSourceLabel"],b["franchiseSourceLabel"])
        assert a["points"]!=b["points"] and {a["location"],b["location"]} in ({"H","A"},{"N"})
        assert a["result"]==("W" if a["points"]>b["points"] else "L") and b["result"]!=a["result"]
        k=key(a["season"],a["date"],a["phase"],(a["points"],b["points"]))
        schedule[sid]={"id":"fivethirtyeight:"+sid,"sourceGameId":sid,"season":a["season"],"date":a["date"],"phase":a["phase"],"sourceLeagueLabel":a["leagueSourceLabel"],"teams":sorted(rs,key=lambda t:t["teamCode"]),"playerBoxScoreStatus":"not_acquired","productionPromotionAllowed":False}
        source_by_key[k].append(sid)
    # Use only unique reciprocal date/phase/score matches as mapping observations.
    evidence=collections.defaultdict(lambda:collections.defaultdict(set))
    reverse=collections.defaultdict(lambda:collections.defaultdict(set))
    proposed={}
    for k,sids in source_by_key.items():
        gids=old_by_key.get(k,[])
        if len(sids)!=1 or len(gids)!=1:continue
        sid=sids[0];gid=gids[0];g=old[gid];y=k[0]
        points_to_tid={g[5]:g[3],g[6]:g[4]}
        pairs=[(r["teamCode"],points_to_tid[r["points"]]) for r in schedule[sid]["teams"]]
        proposed[sid]=(gid,pairs)
        for code,tid in pairs:
            evidence[(y,code)][tid].add(sid);reverse[(y,tid)][code].add(sid)
    def supported(y,code,tid,sid):
        a={k:v-{sid} for k,v in evidence[(y,code)].items() if v-{sid}}
        b={k:v-{sid} for k,v in reverse[(y,tid)].items() if v-{sid}}
        return set(a)=={tid} and set(b)=={code} and len(a.get(tid,set()))>=2
    # A distinct source namespace prevents silent duplicates when a crosswalk is unavailable.
    totals=collections.Counter();by_year=collections.defaultdict(collections.Counter);mapped_old=set();seasons=collections.defaultdict(list);franchises=collections.defaultdict(set);code_rows=collections.defaultdict(collections.Counter)
    for sid,g in sorted(schedule.items(),key=lambda kv:(kv[1]["season"],kv[1]["date"],kv[0])):
        y=g["season"];teams=g["teams"];k=key(y,g["date"],g["phase"],[r["points"] for r in teams])
        original_matches=old_by_key.get(k,[])
        g["originalArchiveCandidateIds"]=original_matches
        if sid in proposed:
            gid,pairs=proposed[sid]
            if all(supported(y,code,tid,sid) for code,tid in pairs):
                assert gid not in mapped_old;mapped_old.add(gid)
                g["overlapStatus"]="cross_validated_overlap_candidate"
                g["originalArchiveGameId"]=gid
                g["teamCodeMappings"]=[{"sourceTeamCode":code,"nbaTeamId":tid} for code,tid in pairs]
            else:g["overlapStatus"]="possible_overlap_identity_review"
        elif original_matches:g["overlapStatus"]="ambiguous_overlap_review"
        elif old_by_date.get((y,g["date"])):
            g["overlapStatus"]="no_exact_score_phase_match_same_date_review"
        else:g["overlapStatus"]="no_original_archive_game_on_date"
        for r in teams:
            franchises[r["franchiseSourceLabel"]].add((y,r["teamCode"]))
            code_rows[(y,r["teamCode"],r["franchiseSourceLabel"])][g["phase"]]+=1
        by_year[y][g["overlapStatus"]]+=1;by_year[y]["scheduleGames"]+=1
        seasons[y].append(g)
    for c in by_year.values():totals.update(c)
    assert totals["scheduleGames"]==len(schedule)==sum(map(len,seasons.values()))
    assert sum(v for k,v in totals.items() if k!="scheduleGames")==len(schedule)
    for y,rows in seasons.items():put(OUT/"seasons"/f"{y}.json",{"season":y,"games":rows})
    put(OUT/"source-franchises.json",[{"sourceLabel":label,"teamSeasons":[{"season":y,"teamCode":code} for y,code in sorted(v)],"identityStatus":"source_native_not_canonical_franchise"} for label,v in sorted(franchises.items())])
    put(OUT/"team-season-coverage.json",[{"season":y,"sourceTeamCode":code,"sourceFranchiseLabel":f,**c} for (y,code,f),c in sorted(code_rows.items())])
    put(OUT/"original-unlinked-games.json",[{"game":g,"status":"no_cross_validated_schedule_link"} for gid,g in old.items() if gid not in mapped_old])
    report={"schema":1,"source":URL,"sourceCommit":PIN,"sha256":sha,"sourceAttribution":"FiveThirtyEight historical NBA Elo, game information credited to Basketball-Reference.com; repository CC BY 4.0","originalArchiveGames":len(old),"sourceFranchiseLabels":len(franchises),"totals":dict(totals),"coverage":[{"season":y,**c} for y,c in sorted(by_year.items())],"productionPromotionAllowed":False,"policy":"Standalone schedule-only source catalog. No unlicensed supplemental player archive used. Source franchise labels are not canonical franchise identities. Existing overlap links are candidates only, based on reciprocal unique date/phase/score matches with held-out bidirectional team-code support. Never add source count to original total. Do not claim independent verification or complete historical universe. Preserve neutral sites and source league labels. Source rights and factual validation before publication."}
    put(OUT/"manifest.json",report)
    print("NBA_EARLY_SCHEDULE_STAGING",json.dumps(report,sort_keys=True),flush=True)
if __name__=="__main__":main()
