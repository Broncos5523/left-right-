#!/usr/bin/env python3
"""Build coverage-aware NCAA recordbook from audited original observations."""
import collections,json,pathlib
import importlib.util
spec=importlib.util.spec_from_file_location("integrity",pathlib.Path(__file__).with_name("audit-ncaab-statistical-integrity.py"))
audit=importlib.util.module_from_spec(spec);spec.loader.exec_module(audit)
ROOT=audit.ROOT;OUT=pathlib.Path("ncaab-recordbook-staging");FIELDS=audit.FIELDS
def put(path,v):audit.put(OUT/path,v)
class Book:
    def __init__(self):
        self.data={}
    def add(self,key,stats):
        if key not in self.data:self.data[key]=[0,[0]*len(FIELDS),[0]*len(FIELDS)]
        a=self.data[key];a[0]+=1
        for i,k in enumerate(FIELDS):
            v=stats.get(k)
            if v is not None:
                assert audit.intstat(v),(key,k,v)
                a[1][i]+=v;a[2][i]+=1
    def rows(self):
        for key,(n,sums,observed) in sorted(self.data.items()):
            yield {"key":key,"gamesWithSelectedRows":n,"stats":{k:{"observedSum":sums[i] if observed[i] else None,"observedGames":observed[i],"missingGames":n-observed[i]} for i,k in enumerate(FIELDS)}}
def classify(g):
    h,a=g["homeId"],g["awayId"];seen=set();score=collections.Counter();issues=[];critical=set()
    if not g["players"]:critical.add("missing_player_box")
    for p in g["players"]:
        pid,tid,s=p.get("id"),p.get("teamId"),p["stats"]
        if not pid or pid in seen or tid not in (h,a):critical.add("player_identity_conflict")
        seen.add(pid)
        if not audit.intstat(s.get("pts")):critical.add("missing_or_invalid_points")
        else:score[tid]+=s["pts"]
        flags=audit.reasons(s)
        if "scoring_identity" in flags:critical.add("scoring_identity")
        if flags:issues.append((pid,flags))
    if g["players"] and (score[h],score[a])!=(g["homeScore"],g["awayScore"]):critical.add("team_score_conflict")
    return critical,dict(issues)
def sanitized(row,flags):
    s=dict(row["stats"]);mask=set()
    for flag in flags:
        if flag=="shooting_bounds":mask.update(audit.SHOOTING)
        elif flag=="rebound_identity":mask.update(audit.REBOUND)
        elif flag.startswith("invalid_"):mask.add(flag.removeprefix("invalid_"))
        else:raise ValueError(flag)
    assert "pts" not in mask
    for k in mask:s[k]=None
    return s,sorted(mask)
def schedule_add(book,key,score,against,selected):
    a=book.setdefault(key,{"games":0,"wins":0,"losses":0,"ties":0,"pointsFor":0,"pointsAgainst":0,"gamesWithSelectedBox":0})
    a["games"]+=1;a["wins"]+=score>against;a["losses"]+=score<against;a["ties"]+=score==against;a["pointsFor"]+=score;a["pointsAgainst"]+=against;a["gamesWithSelectedBox"]+=selected
def main():
    m=json.loads((ROOT/"manifest.json").read_text());career=Book();schoolcareer=Book();schoolplayer=Book();careerstandings={};names=collections.defaultdict(set);teamnames=collections.defaultdict(set);allids=set();total=collections.Counter();coverage=[]
    for b in m["coverage"]:
        y=b["year"];c=collections.Counter();season=Book();schoolseason=Book();schoolplayerseason=Book();standings={};exceptions=[];masked=[];expected_points=0
        for p in sorted((ROOT/"seasons"/str(y)).glob("????-??.json")):
            for g in json.loads(p.read_text())["games"]:
                gid=g["id"];assert gid not in allids;allids.add(gid)
                phase=g["phase"];assert phase in ("REG","POST")
                h,a=g["homeId"],g["awayId"];hs,as_=g["homeScore"],g["awayScore"]
                c["games"]+=1;c["originalRows"]+=len(g["players"])
                critical,flags=classify(g);selected=not critical
                for tid,name,score,against in ((h,g["home"],hs,as_),(a,g["away"],as_,hs)):
                    teamnames[tid].add(name)
                    schedule_add(standings,(tid,phase),score,against,selected)
                    schedule_add(careerstandings,(tid,phase),score,against,selected)
                if critical:
                    c["withheldGames"]+=1;c["withheldRows"]+=len(g["players"])
                    exceptions.append({"gameId":gid,"date":g["date"],"reasons":sorted(critical)})
                    continue
                c["selectedGames"]+=1;c["selectedRows"]+=len(g["players"]);expected_points+=hs+as_
                if flags:c["isolatedGames"]+=1
                for row in g["players"]:
                    pid,tid=row["id"],row["teamId"];names[pid].add(row["name"])
                    s,mask=sanitized(row,flags.get(pid,[]))
                    if mask:
                        c["isolatedRows"]+=1;masked.append({"gameId":gid,"playerId":pid,"maskedFields":mask,"originalStats":row["stats"]})
                    career.add((pid,phase),s);season.add((pid,phase),s)
                    schoolplayer.add((tid,pid,phase),s);schoolplayerseason.add((tid,pid,phase),s)
                    schoolcareer.add((tid,phase),s);schoolseason.add((tid,phase),s)
        assert c["games"]==b["games"] and c["originalRows"]==b["playerRows"]
        assert c["selectedGames"]+c["withheldGames"]==c["games"]
        assert c["selectedRows"]+c["withheldRows"]==c["originalRows"]
        assert sum(a[1][0] for a in season.data.values())==expected_points
        assert sum(a[1][0] for a in schoolseason.data.values())==expected_points
        assert sum(a["games"] for a in standings.values())==2*c["games"]
        assert sum(a["pointsFor"] for a in standings.values())==sum(a["pointsAgainst"] for a in standings.values())
        assert sum(a["wins"] for a in standings.values())==sum(a["losses"] for a in standings.values())
        # School player sums count player appearances, not team games.
        put(pathlib.Path("seasons")/f"{y}.json",{"year":y,"playerStats":list(season.rows()),"schoolPlayerStats":list(schoolplayerseason.rows()),"schoolPlayerSums":list(schoolseason.rows()),"schoolGameResults":[{"key":k,**a} for k,a in sorted(standings.items())],"coverage":dict(c)})
        put(pathlib.Path("review")/f"{y}.json",{"withheldGames":exceptions,"fieldIsolation":masked})
        total.update(c);coverage.append({"year":y,**dict(c)})
        print("NCAAB_RECORDBOOK_SEASON",json.dumps({"year":y,**c},sort_keys=True),flush=True)
    assert len(allids)==m["games"] and total["originalRows"]==m["playerRows"]
    assert sum(a[0] for a in career.data.values())==total["selectedRows"]
    assert sum(a[0] for a in schoolplayer.data.values())==total["selectedRows"]
    put(pathlib.Path("player-career.json"),list(career.rows()))
    put(pathlib.Path("school-player-career.json"),list(schoolplayer.rows()))
    put(pathlib.Path("school-player-sums.json"),list(schoolcareer.rows()))
    put(pathlib.Path("school-game-results.json"),[{"key":k,**a} for k,a in sorted(careerstandings.items())])
    put(pathlib.Path("players.json"),[{"id":k,"names":sorted(v)} for k,v in sorted(names.items())])
    put(pathlib.Path("schools.json"),[{"id":k,"names":sorted(v)} for k,v in sorted(teamnames.items())])
    report={"schema":1,"league":"NCAAB","totals":dict(total),"coverage":coverage,"playerIdentities":len(names),"sourceTeamIdentities":len(teamnames),"careerPhaseRows":len(career.data),"schoolPlayerPhaseRows":len(schoolplayer.data),"productionPromotionAllowed":False,"supplementalRecordsIncluded":False,"policy":"Observed original ESPN archive only. Whole-game identity or scoring conflicts excluded; other inconsistent fields masked while retaining original observations. Null fields excluded, zero retained. Source-team identities and competition phases are inherited, not independently verified; includes non-Division-I opponents. School player sums are not official team box totals. School game results describe the archived schedule, not official standings. Player games count source participant rows; no minutes or DNP assumptions. No supplemental identities or unverified replacements in career totals. No complete all-time claim."}
    put(pathlib.Path("manifest.json"),report)
    print("NCAAB_RECORDBOOK_TOTALS",json.dumps({k:v for k,v in report.items() if k!="coverage"},sort_keys=True),flush=True)
if __name__=="__main__":main()

