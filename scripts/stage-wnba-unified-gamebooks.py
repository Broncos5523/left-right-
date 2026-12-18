#!/usr/bin/env python3
"""Staged WNBA game-level box-score selection; never mix provider player IDs."""
import collections,json,pathlib,hashlib,datetime,re
SRC=pathlib.Path("wnba-early-gamebooks")
REC=pathlib.Path("wnba-early-reconciliation")
ESPN=pathlib.Path("historical-data/wnba-gamebook")
OUT=pathlib.Path("wnba-unified-staging")
BATCHES=[(1997,2001,""),(2002,2008,"supplemental-2002-2008"),(2009,2026,"supplemental-2009-2026")]
# Reviewed game-specific score corrections; original ESPN values retained.
CORRECTIONS={
"220708005":{"year":2002,"date":"2002-07-08","sourceId":"1020200133","home":"Indiana Fever","away":"Cleveland Rockers","original":[68,59],"corrected":[68,57],"references":["https://basketball.realgm.com/wnba/boxscore/2002-07-08/Cleveland-at-Indiana/145947","https://www.basketball-reference.com/wnba/years/2002-schedule.html"]},
"250811017":{"year":2005,"date":"2005-08-11","sourceId":"1020500177","home":"San Antonio Silver Stars","away":"Indiana Fever","original":[48,57],"corrected":[50,57],"references":["https://herhoopstats.com/stats/wnba/box_score/2005/08/11/indiana-fever-vs-san-antonio-silver-stars/","https://www.basketball-reference.com/wnba/years/2005-schedule.html"]},
"260728019":{"year":2006,"date":"2006-07-28","sourceId":"1020600182","home":"Chicago Sky","away":"Minnesota Lynx","original":[83,65],"corrected":[79,65],"references":["https://www.basketball-reference.com/wnba/years/2006-schedule.html","https://www.statmuse.com/wnba/game/7-28-2006-min-at-chi-5604"]}}
CORRECTIONS["270613016"]={"year":2007,"date":"2007-06-13","sourceId":"1020700052","home":"Washington Mystics","away":"Phoenix Mercury","original":[86,70],"corrected":[86,69],"references":["https://www.basketball-reference.com/wnba/years/2007_games.html","https://wnba.acrossthetimeline.com/games/1020700052/"]}
DUPLICATE_ALIAS={"alias":"310604005","canonical":"400182104","sourceId":"1021100004","date":"2011-06-04","references":["https://www.basketball-reference.com/wnba/years/2011_games.html","https://wnba.acrossthetimeline.com/seasons/2011/games/regular/"]}
# Independently documented source IDs for incomplete/suspended games already in ESPN.
INCOMPLETE_ALIASES={
"270620018":{"year":2007,"sourceId":"1020700070","date":"2007-06-20","sourceDate":"2007-06-20","home":"Connecticut Sun","away":"New York Liberty","scores":[73,76],"references":["https://wnba.acrossthetimeline.com/games/1020700070/","https://www.basketball-reference.com/wnba/years/2007_games.html"]},
"290709009":{"year":2009,"sourceId":"1020900070","date":"2009-07-09","sourceDate":"2009-07-09","home":"New York Liberty","away":"Los Angeles Sparks","scores":[60,69],"references":["https://www.wnba.com/game/las-vs-nyl-1020900070/box-score","https://wnba.acrossthetimeline.com/games/1020900070/"]},
"401156333":{"year":2019,"sourceId":"1021900079","date":"2019-08-05","sourceDate":"2019-07-05","home":"Las Vegas Aces","away":"Washington Mystics","scores":[70,99],"references":["https://pr.nba.com/mystics-aces-resumption/","https://www.wnba.com/news/washington-tops-vegas-in-earthquake-delayed-game-99-70"]}}
FORFEIT={"year":2018,"date":"2018-08-03","sourceId":"1021800162","winner":"Washington Mystics","loser":"Las Vegas Aces","status":"forfeit_no_play","countsInStandings":True,"countsAsPlayedGame":False,"references":["https://pr.nba.com/las-vegas-aces-forfeit-game-vs-washington-mystics/","https://www.wnba.com/news/las-vegas-aces-forfeit-game-vs-washington-mystics"]}
def day(v):
    s=str(v).strip()
    for fmt in ("%Y-%m-%d","%b %d, %Y","%B %d, %Y","%m/%d/%Y"):
        try:return datetime.datetime.strptime(s,fmt).date().isoformat()
        except ValueError:pass
    return datetime.date.fromisoformat(s[:10]).isoformat()
def norm(v):return " ".join(re.sub(r"[^a-z0-9]+"," ",str(v).lower()).split())
def read(p):return json.loads(p.read_text())
def put(p,d):
    p.parent.mkdir(parents=True,exist_ok=True)
    raw=(json.dumps(d,ensure_ascii=False,separators=(",",":"))+"\n").encode()
    p.write_bytes(raw)
    return hashlib.sha256(raw).hexdigest()
def espn_valid(g):
    players=g.get("players",[])
    teams={str(g["homeId"]):g["homeScore"],str(g["awayId"]):g["awayScore"]}
    if len(teams)!=2 or not players:return False
    keys=[(str(p.get("teamId")),str(p.get("id"))) for p in players]
    if len(set(keys))!=len(keys) or any(t not in teams or p in ("None","") for t,p in keys):return False
    for t,score in teams.items():
        rows=[p["stats"] for p in players if str(p["teamId"])==t]
        if not rows or not isinstance(score,int) or any(not isinstance(r.get("pts"),int) or r["pts"]<0 for r in rows):return False
        if sum(r["pts"] for r in rows)!=score:return False
        for r in rows:
            if all(isinstance(r.get(k),int) for k in ("fgm","fg3m","ftm")) and r["pts"]!=2*r["fgm"]+r["fg3m"]+r["ftm"]:return False
    return True
def source_valid(g):
    return not g["issues"] and len(g["teams"])==2 and bool(g["players"])
# Documented 2000-07-12 game recovery. Two disagreeing published fields stay null.
# Columns: min fgm fga fg3m fg3a ftm fta oreb dreb reb ast stl blk tov pf pts.
RECOVERY_REFERENCES=["https://wnba.acrossthetimeline.com/games/1020000154/","https://www.statmuse.com/wnba/game/7-12-2000-orl-at-cle-7117"]
RECOVERY_ROWS={
"1611661323":[
("Taj McWilliams-Franklin",[42,6,12,0,0,10,12,3,4,7,0,3,0,3,3,22]),
("Nykesha Sales",[42,8,12,0,1,4,5,2,4,6,2,4,1,3,2,20]),
("Adrienne Johnson",[34,3,9,2,2,0,0,0,0,0,3,0,0,2,3,8]),
("Shannon Johnson",[34,4,11,0,3,4,4,0,1,1,1,4,0,5,3,12]),
("Cintia Dos Santos",[29,1,6,0,0,0,0,1,3,4,0,1,1,3,6,2]),
("Elaine Powell",[25,2,3,1,1,3,4,1,4,5,5,2,0,2,2,8]),
("Carla McGhee",[17,0,0,0,0,0,0,0,0,0,2,1,0,3,3,0]),
("Jessie Hicks",[2,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0])],
"1611661315":[
("Mery Andrade",[38,6,10,4,4,1,2,0,0,0,3,1,0,4,5,17]),
("Merlakia Jones",[36,6,None,0,3,4,5,0,4,4,4,1,0,3,3,16]),
("Chasity Melvin",[31,5,14,0,0,2,2,2,3,5,0,1,0,None,6,12]),
("Suzie McConnell Serio",[26,3,4,3,4,0,0,0,1,1,4,0,0,2,1,9]),
("Rushia Brown",[18,0,4,0,0,2,2,1,3,4,1,0,1,2,2,2]),
("Vicki Hall",[22,1,2,1,2,0,0,0,3,3,0,1,0,0,3,3]),
("Ann Wauters",[22,2,2,0,0,0,0,3,3,6,3,1,0,2,4,4]),
("Tricia Bader Binford",[20,3,5,2,4,0,0,0,1,1,0,2,1,5,1,8]),
("Helen Darling",[12,1,4,1,2,0,0,2,0,2,4,1,0,4,2,3])]}
RECOVERY_ALIASES={"Taj McWilliams-Franklin":["Taj McWilliams"],"Tricia Bader Binford":["Tricia Bader","Tricia Binford","Tricia Bader-Binford"],"Cintia Dos Santos":["Cintia Santos"],"Suzie McConnell Serio":["Suzie McConnell-Serio","Suzie McConnell"]}
def person_key(s):
    import unicodedata
    return "".join(c for c in unicodedata.normalize("NFKD",str(s).casefold()) if c.isalnum())
def recover_2000(g,s,season_games):
    assert g["id"]=="200712002" and day(g["date"])=="2000-07-12"
    assert s["sourceGameId"]=="1020000154" and [g["homeScore"],g["awayScore"]]==[74,72]
    assert set(s["teams"])==set(RECOVERY_ROWS)
    metrics="min fgm fga fg3m fg3a ftm fta oreb dreb reb ast stl blk tov pf pts".split()
    selected=[];unresolved=[]
    for tid,rows in RECOVERY_ROWS.items():
        for name,values in rows:
            keys={person_key(n) for n in [name]+RECOVERY_ALIASES.get(name,[])}
            ids={str(p["playerId"]) for game in season_games.values() for p in game["players"] if str(p["teamId"])==tid and person_key(p["name"]) in keys}
            if len(ids)!=1:unresolved.append({"name":name,"teamId":tid,"candidateIds":sorted(ids)});continue
            stats=dict(zip(metrics,values));stats["plus_minus"]=None
            assert stats["pts"]==2*stats["fgm"]+stats["fg3m"]+stats["ftm"]
            assert stats["reb"]==stats["oreb"]+stats["dreb"]
            selected.append({"teamId":tid,"playerId":next(iter(ids)),"name":name,"stats":stats,"recoveryReferences":RECOVERY_REFERENCES,"recoveryMethod":"cross_source_documented_box_score"})
        assert sum(v[-1] for _,v in rows)==s["teams"][tid]["stats"]["pts"]
        assert sum(v[0] for _,v in rows)==225
    if unresolved:
        print("WNBA_RECOVERY_ID_REVIEW",json.dumps(unresolved,sort_keys=True),flush=True)
        return None
    assert len(selected)==len({p["playerId"] for p in selected})==17
    print("WNBA_DOCUMENTED_BOX_RECOVERY",json.dumps({"gameId":g["id"],"players":len(selected),"points":[74,72],"conflictingFieldsKeptNull":["Merlakia Jones fga","Chasity Melvin tov"],"references":RECOVERY_REFERENCES}),flush=True)
    return selected

# Recover a specific completed game missing from both original imports.
FINAL7_REFS=["https://www.wnba.com/game/1042600307","https://www.wnba.com/game/1042600307/box-score","https://www.basketball-reference.com/wnba/boxscores/202610310GSV.html"]
def recover_final7(old,new):
    import urllib.request,hashlib
    base="https://site.api.espn.com/apis/site/v2/sports/basketball/wnba/"
    def get(url):
        req=urllib.request.Request(url,headers={"User-Agent":"ManCaveSportsBook historical score verification"})
        with urllib.request.urlopen(req,timeout=30) as r:raw=r.read(8_000_001)
        assert len(raw)<=8_000_000
        return json.loads(raw),hashlib.sha256(raw).hexdigest()
    try:
        schedule_url=base+"scoreboard?dates=20261031&limit=100"
        schedule,sh=get(schedule_url)
        found=[]
        for e in schedule.get("events",[]):
            c=e["competitions"][0];teams={t["homeAway"]:t for t in c["competitors"]}
            if set(teams)!={"home","away"}:continue
            if [(teams[k]["team"]["displayName"],int(teams[k]["score"])) for k in ("home","away")]!=[("Golden State Valkyries",68),("Atlanta Dream",63)]:continue
            assert c["status"]["type"]["completed"]
            found.append((e,c,teams))
        assert len(found)==1,"Finals Game 7 scoreboard match missing or ambiguous"
        e,c,t=found[0];eid=str(e["id"])
        assert not any(day(g["date"])=="2026-10-31" and {g["home"],g["away"]}=={"Golden State Valkyries","Atlanta Dream"} for g in old.values())
        assert "1042600307" not in new and eid not in old
        summary_url=base+"summary?event="+eid
        detail,dh=get(summary_url)
        put(OUT/"finals-game7-raw-evidence.json",{"scoreboard":schedule,"summary":detail,"scoreboardSha256":sh,"summarySha256":dh})
        h=detail["header"]["competitions"][0];assert str(h["id"])==str(c["id"]) and h["status"]["type"]["completed"]
        assert {str(x["team"]["id"]):int(x["score"]) for x in h["competitors"]}=={str(v["team"]["id"]):int(v["score"]) for v in t.values()}
        players=[];teamstats={}
        singles={"PTS":"pts","REB":"reb","OREB":"oreb","DREB":"dreb","AST":"ast","STL":"stl","BLK":"blk","TO":"tov","TOV":"tov","PF":"pf","+/-":"plus_minus"}
        pairs={"FG":("fgm","fga"),"3PT":("fg3m","fg3a"),"3P":("fg3m","fg3a"),"FT":("ftm","fta")}
        for pteam in detail["boxscore"]["players"]:
            tid=str(pteam["team"]["id"])
            for block in pteam["statistics"]:
                labels=block["labels"]
                if "PTS" not in labels:continue
                for a in block["athletes"]:
                    # Do not use a current roster flag to exclude historical participants.
                    if not a.get("stats"):continue
                    if a.get("didNotPlay"):
                        print("WNBA_FINAL7_DNP",json.dumps({"name":a["athlete"]["displayName"],"active":a.get("active"),"stats":a["stats"]}),flush=True)
                        continue
                    if a.get("active") is False:
                        print("WNBA_FINAL7_INACTIVE_PARTICIPANT",json.dumps({"name":a["athlete"]["displayName"],"stats":a["stats"]}),flush=True)
                    st={};values=a["stats"];assert len(labels)==len(values),(labels,values,a["athlete"]["displayName"])
                    for label,val in zip(labels,values):
                        v=str(val).strip()
                        if label in singles:
                            st[singles[label]]=int(v.replace("−","-")) if re.fullmatch(r"[+−-]?\d+",v) else None
                        elif label in pairs:
                            m=re.fullmatch(r"(\d+)-(\d+)",v)
                            if m:st.update(zip(pairs[label],map(int,m.groups())))
                        elif label=="MIN":
                            m=re.fullmatch(r"(\d+)(?::(\d+))?",v)
                            if m:st["min"]=int(m[1])+(int(m[2] or 0)>=30)
                    assert all(type(st.get(k)) is int for k in ("pts","fgm","fga","fg3m","fg3a","ftm","fta","reb","oreb","dreb","ast","stl","blk","tov","pf")),(a["athlete"]["displayName"],labels,values,st)
                    assert st["reb"]==st["oreb"]+st["dreb"],(a["athlete"]["displayName"],st)
                    players.append({"id":str(a["athlete"]["id"]),"name":a["athlete"]["displayName"],"teamId":tid,"stats":st})
        # Independent official shooting totals also checked. Do not label
        # sums of player rebounds/turnovers as complete team statistics.
        official={"home":[24,64,5,20,15,16,68],"away":[23,69,6,30,11,15,63]}
        metrics="fgm fga fg3m fg3a ftm fta pts".split()
        for side in ("home","away"):
            tid=str(t[side]["team"]["id"]);p=[r for r in players if r["teamId"]==tid];assert p
            observed=[sum(r["stats"][k] for r in p) for k in metrics]
            assert observed==official[side],("shooting totals conflict",side,dict(zip(metrics,observed)),dict(zip(metrics,official[side])))
            teamstats[tid]=dict(zip(metrics,official[side]))
        g={"id":eid,"date":"2026-10-31","phase":"POST","homeId":str(t["home"]["team"]["id"]),"awayId":str(t["away"]["team"]["id"]),"home":"Golden State Valkyries","away":"Atlanta Dream","homeScore":68,"awayScore":63,"players":players,"teamStats":teamstats,"documentedRecovery":{"officialGameId":"1042600307","references":FINAL7_REFS,"scoreboardUrl":schedule_url,"scoreboardSha256":sh,"summaryUrl":summary_url,"summarySha256":dh,"policy":"ESPN individual statistics checked against official final score and shooting totals; team totals not present remain unknown."}}
        assert espn_valid(g)
        put(OUT/"finals-game7-recovery.json",{"game":g,"rawScoreboard":schedule,"rawSummary":detail})
        print("WNBA_FINALS_GAME7_RECOVERED",json.dumps({"espnId":eid,"players":len(players),"references":FINAL7_REFS},sort_keys=True),flush=True)
        return g
    except Exception as exc:
        import traceback
        diagnostic=traceback.format_exc()
        print("WNBA_FINALS_GAME7_REVIEW",type(exc).__name__,str(exc),flush=True)
        print(diagnostic,flush=True)
        put(OUT/"finals-game7-recovery.json",{"status":"review_required","error":str(exc),"traceback":diagnostic,"references":FINAL7_REFS})
        return None

# Published 2002 All-Star box score. Event team IDs are ESPN event-side IDs,
# whereas player IDs are resolved against the 2002 WNBA Stats season.
AS2002_REFS=["https://www.basketball-reference.com/wnba/allstar/WNBA_2002.html","https://wnba.acrossthetimeline.com/games/1030200001/","https://www.wnba.com/news/west-proves-best-star-game"]
AS2002_ROWS={
"99":[
("Tina Thompson","28:23",[7,16,1,3,5,6,3,4,7,0,2,1,2,2,20]),
("Lisa Leslie","28:21",[6,13,0,1,6,10,3,11,14,0,1,4,4,2,18]),
("Sheryl Swoopes","23:29",[4,12,0,1,3,4,5,1,6,3,2,0,2,1,11]),
("Ticha Penicheiro","21:47",[1,1,0,0,0,0,0,1,1,2,2,1,2,2,2]),
("Sue Bird","21:07",[1,8,0,5,0,0,4,1,5,7,1,0,1,0,2]),
("Lauren Jackson","19:32",[6,11,2,3,1,1,2,4,6,0,1,1,0,4,15]),
("Mwadi Mabika","15:44",[1,5,0,3,0,0,1,5,6,1,0,0,1,1,2]),
("Tamecka Dixon","13:00",[2,6,1,3,0,0,0,1,1,0,0,0,2,0,5]),
("Katie Smith","10:36",[2,4,0,2,0,0,0,3,3,4,0,0,2,1,4]),
("Marie Ferdinand-Harris","9:16",[1,3,0,0,0,0,0,0,0,1,0,0,1,0,2]),
("Adrienne Goodson","8:45",[0,2,0,1,0,0,0,1,1,0,0,0,0,0,0])],
"98":[
("Tari Phillips","22:27",[1,9,0,0,2,2,5,5,10,0,0,0,5,6,4]),
("Teresa Weatherspoon","21:18",[2,3,0,1,0,0,0,2,2,2,2,1,4,1,4]),
("Tamika Catchings","21:15",[4,12,2,5,2,2,3,6,9,1,1,4,1,3,12]),
("Andrea Stinson","20:22",[3,10,1,4,2,2,0,1,1,2,1,0,1,3,9]),
("Dawn Staley","17:28",[2,5,0,0,0,0,1,3,4,5,1,0,1,0,4]),
("Shannon Johnson","19:53",[2,7,2,6,0,0,2,0,2,3,1,0,0,3,6]),
("Sheri Sam","18:42",[3,9,1,4,0,0,2,3,5,2,1,0,0,1,7]),
("Penny Taylor","16:47",[4,8,0,2,1,1,1,2,3,0,2,0,0,0,9]),
("Tammy Sutton-Brown","16:42",[3,5,0,0,3,4,1,3,4,1,0,3,0,1,9]),
("Nykesha Sales","14:12",[3,11,0,2,3,3,1,0,1,0,2,0,2,2,9]),
("Stacey Dales","10:54",[1,5,1,3,0,0,1,2,3,0,0,0,0,0,3])]}
def recover_as2002(g,season_games):
    assert str(g["id"])=="220715098" and day(g["date"])=="2002-07-15"
    assert (str(g["homeId"]),str(g["awayId"]),g["homeScore"],g["awayScore"])==("98","99",76,81)
    fields="fgm fga fg3m fg3a ftm fta oreb dreb reb ast stl blk tov pf pts".split()
    aliases={"marieferdinandharris":{"marieferdinand","marieferdinandharris"},"staceydales":{"staceydales","staceydalesschuman"}}
    def key(n):return "".join(c for c in norm(n) if c.isalnum())
    allplayers=[p for x in season_games.values() for p in x["players"]]
    selected=[];issues=[]
    for tid,items in AS2002_ROWS.items():
        secs=0
        for name,clock,values in items:
            k=key(name);allowed=aliases.get(k,{k})
            ids={str(p["playerId"]) for p in allplayers if key(p["name"]) in allowed}
            if len(ids)!=1:
                issues.append({"name":name,"candidateIds":sorted(ids)});continue
            st=dict(zip(fields,values));m,ss=map(int,clock.split(":"));seconds=60*m+ss;secs+=seconds
            st["min"]=(seconds+30)//60
            assert st["pts"]==2*st["fgm"]+st["fg3m"]+st["ftm"] and st["reb"]==st["oreb"]+st["dreb"]
            assert st["fg3m"]<=st["fgm"]<=st["fga"] and st["fg3m"]<=st["fg3a"]<=st["fga"] and st["ftm"]<=st["fta"]
            selected.append({"playerId":next(iter(ids)),"teamId":tid,"name":name,"stats":st,"observedMinutesSeconds":seconds,"teamIdNamespace":"espn_special_event","recoveryReferences":AS2002_REFS})
        if not issues:
            assert abs(secs-12000)<=10,(tid,secs)
    if issues:
        print("WNBA_AS2002_ID_REVIEW",json.dumps(issues),flush=True);return None
    assert len(selected)==len({p["playerId"] for p in selected})==22
    totals={"99":[31,81,4,22,15,21,18,32,50,18,9,7,17,13,81],"98":[28,84,7,27,13,14,17,27,44,16,11,8,14,20,76]}
    for tid,expected in totals.items():
        observed=[sum(p["stats"][k] for p in selected if p["teamId"]==tid) for k in fields]
        # Team rebounds and turnovers may differ from sums of individual rows.
        for k in ("fgm","fga","fg3m","fg3a","ftm","fta","pts"):
            i=fields.index(k);assert observed[i]==expected[i],(tid,k,observed[i],expected[i])
    print("WNBA_AS2002_RECOVERED",json.dumps({"players":len(selected),"refs":AS2002_REFS,"didNotPlay":["Chamique Holdsclaw"]}),flush=True)
    return selected

def main():
    totals=collections.Counter();coverage=[];seen=set();all_old=set();all_new=set()
    for first,last,sub in BATCHES:
        source=SRC/sub;rec=REC/sub
        matches=read(rec/"game-matches.json")
        index={str(x["sourceGameId"]):x for x in read(rec/"game-index.json")}
        exact={str(m["espnGameId"]):str(m["wnbaStatsGameId"]) for m in matches if m["status"]=="exact_date_names_phase_score_match"}
        assert len(set(exact.values()))==len(exact)
        for y in range(first,last+1):
            sp=source/"seasons"/f"{y}.json"
            new={str(g["sourceGameId"]):g for g in read(sp)["games"]} if sp.exists() else {}
            old={}
            for p in sorted((ESPN/"seasons"/str(y)).glob("*.json")):
                if p.stem=="index":continue
                for g in read(p)["games"]:
                    k=str(g["id"]);assert k not in old;old[k]=g
            if y==2026:
                final7=recover_final7(old,new)
                if final7:old[final7["id"]]=final7
            alias=None
            if y==2011:
                a=old[DUPLICATE_ALIAS["alias"]];b=old[DUPLICATE_ALIAS["canonical"]]
                fields=("date","phase","homeId","awayId","home","away","homeScore","awayScore")
                assert all(a[k]==b[k] for k in fields) and day(b["date"])==DUPLICATE_ALIAS["date"]
                assert [b["homeScore"],b["awayScore"]]==[65,57]
                alias=old.pop(DUPLICATE_ALIAS["alias"])
                put(OUT/"duplicate-espn-game-alias.json",{"resolution":DUPLICATE_ALIAS,"originalAliasRecord":alias})
                exact[DUPLICATE_ALIAS["canonical"]]=DUPLICATE_ALIAS["sourceId"]
                assert len(set(exact.values()))==len(exact)
            assert not (all_old&old.keys() or all_new&new.keys())
            all_old.update(old);all_new.update(new)
            counts=collections.Counter();rows=[];candidates=[];used=set()
            if alias:counts["duplicateEspnGamesRemoved"]+=1
            for eid,g in old.items():
                sid=exact.get(eid);correction=CORRECTIONS.get(eid)
                if correction:
                    assert y==correction["year"] and day(g["date"])==correction["date"] and g["phase"]=="REG"
                    assert [g["home"],g["away"]]==[correction["home"],correction["away"]]
                    assert [g["homeScore"],g["awayScore"]]==correction["original"] and sid is None
                    sid=correction["sourceId"];candidate=new[sid]
                    assert sid not in exact.values() and source_valid(candidate)
                    assert day(candidate["dateSource"])==correction["date"] and candidate["phase"]=="REG"
                    for side,marker,score in zip(("home","away"),(" vs. "," @ "),correction["corrected"]):
                        matching=[t for t in candidate["teams"].values() if norm(t["name"])==norm(correction[side])]
                        assert len(matching)==1 and marker in matching[0]["matchup"] and matching[0]["stats"]["pts"]==score
                    g={**g,"homeScore":correction["corrected"][0],"awayScore":correction["corrected"][1]}
                    counts["documentedScoreCorrections"]+=1
                    print("WNBA_SCORE_CORRECTION",eid,json.dumps(correction,sort_keys=True),flush=True)
                incomplete=INCOMPLETE_ALIASES.get(eid)
                if incomplete:
                    assert sid is None and y==incomplete["year"] and day(g["date"])==incomplete["date"]
                    assert g["phase"]=="REG" and [g["home"],g["away"]]==[incomplete["home"],incomplete["away"]]
                    assert [g["homeScore"],g["awayScore"]]==incomplete["scores"]
                    sid=incomplete["sourceId"];candidate=new[sid]
                    assert sid not in exact.values() and candidate["issues"] and candidate["phase"]=="REG"
                    assert day(candidate["dateSource"])==incomplete["sourceDate"] and espn_valid(g)
                    counts["documentedIncompleteAliases"]+=1
                    print("WNBA_INCOMPLETE_ALIAS",eid,json.dumps(incomplete,sort_keys=True),flush=True)
                s=new.get(sid)
                if eid==DUPLICATE_ALIAS["canonical"]:
                    assert sid==DUPLICATE_ALIAS["sourceId"] and source_valid(s) and day(s["dateSource"])==DUPLICATE_ALIAS["date"] and s["phase"]==g["phase"]
                    for side,marker in (("home"," vs. "),("away"," @ ")):
                        match=[t for t in s["teams"].values() if norm(t["name"])==norm(g[side])]
                        assert len(match)==1 and marker in match[0]["matchup"] and match[0]["stats"]["pts"]==g[side+"Score"]
                if sid is not None:assert s is not None and sid not in used;used.add(sid)
                canonical="espn:"+eid
                assert canonical not in seen;seen.add(canonical)
                selection="wnba_stats" if s is not None and source_valid(s) else "espn" if espn_valid(g) else None
                recovered=recover_2000(g,s,new) if eid=="200712002" and s is not None and selection is None else None
                event_recovered=recover_as2002(g,new) if eid=="220715098" and selection is None else None
                if event_recovered:
                    recovered=event_recovered;counts["specialEventBoxRecoveries"]+=1
                if recovered:
                    selection="wnba_stats";counts["documentedBoxRecoveries"]+=1
                counts["existingGames"]+=1
                counts["exactMatches"]+=s is not None and not correction and not incomplete
                counts["sourceSelected" if selection=="wnba_stats" else "espnSelected" if selection=="espn" else "noValidatedPlayerBox"]+=1
                if s is not None and not s["players"] and selection=="espn":counts["emptySourcePlayerBoxRecovered"]+=1
                if s is not None and s["issues"] and selection=="espn":counts["sourceIssueFallback"]+=1
                chosen=recovered if recovered else s["players"] if selection=="wnba_stats" else g["players"] if selection=="espn" else []
                counts["selectedPlayerRows"]+=len(chosen)
                rows.append({"gameId":canonical,"year":y,"date":g["date"],"phase":g["phase"],"espnGameId":eid,"espnGameAliases":[DUPLICATE_ALIAS["alias"]] if eid==DUPLICATE_ALIAS["canonical"] else [],"wnbaStatsGameId":sid,"playerProvider":selection,"playerIdNamespace":selection,"players":chosen,"espnTeams":{"homeId":g["homeId"],"awayId":g["awayId"],"home":g["home"],"away":g["away"],"homeScore":g["homeScore"],"awayScore":g["awayScore"]},"espnTeamStats":g.get("teamStats"),"wnbaStatsTeams":s["teams"] if s else None,"sourceIssues":s["issues"] if s else [],"documentedRecovery":g.get("documentedRecovery"),"incompleteSourceAlias":incomplete,"incompleteSourceEvidence":s if incomplete else None,"playerRecovery":({"references":AS2002_REFS,"eventGameId":"1030200001","teamIdNamespace":"espn_special_event","didNotPlay":["Chamique Holdsclaw"],"unresolvedFields":["plus_minus"]} if event_recovered else {"references":RECOVERY_REFERENCES,"sourceIssuesRetained":True,"unresolvedFields":["Merlakia Jones fga","Chasity Melvin tov"]}) if recovered else None,"scoreCorrection":{**correction,"originalEspnScores":correction["original"]} if correction else None,"productionPromotionAllowed":False})
            for sid,s in new.items():
                if sid in used:continue
                if sid==FORFEIT["sourceId"]:
                    assert y==FORFEIT["year"] and day(s["dateSource"])==FORFEIT["date"]
                    assert not s["players"] and len(s["teams"])==2 and all(t["stats"]["pts"]==0 for t in s["teams"].values())
                    assert {t["name"] for t in s["teams"].values()}=={FORFEIT["winner"],FORFEIT["loser"]}
                    put(OUT/"administrative-forfeit.json",{"resolution":FORFEIT,"rawSource":s,"productionPromotionAllowed":False})
                    counts["administrativeForfeits"]+=1
                    print("WNBA_ADMINISTRATIVE_FORFEIT",json.dumps(FORFEIT,sort_keys=True),flush=True)
                    continue
                ix=index[sid]
                counts["unmatchedSourceGames"]+=1
                counts["unmatchedSourceStatChecksPassed"]+=source_valid(s)
                candidates.append({"gameId":"wnba_stats:"+sid,"year":y,"identityStatus":ix["status"],"sourceGame":s,"productionPromotionAllowed":False})
            assert len(rows)==len(old) and len(candidates)+len(used)+counts["administrativeForfeits"]==len(new)
            assert counts["sourceSelected"]+counts["espnSelected"]+counts["noValidatedPlayerBox"]==len(old)
            report={"year":y,**counts,"sourceGames":len(new),"seasonFileSha256":put(OUT/"seasons"/f"{y}.json",{"year":y,"existingSpine":rows,"unmatchedCandidates":candidates})}
            totals.update(counts);coverage.append(report)
            print("WNBA_STAGE_SEASON",json.dumps(report,sort_keys=True),flush=True)
    assert len(coverage)==30 and len(seen)==len(all_old)
    assert totals["documentedScoreCorrections"]==len(CORRECTIONS)
    assert totals["documentedIncompleteAliases"]==len(INCOMPLETE_ALIASES) and totals["administrativeForfeits"]==1
    assert totals["duplicateEspnGamesRemoved"]==1
    report={"schema":1,"coverage":coverage,"totals":dict(totals),"sourceGames":len(all_new),"existingGames":len(all_old),"productionPromotionAllowed":False,"policy":"One selected player provider per existing game. Unmatched source games remain candidates. Provider player IDs are not interchangeable; career aggregation requires a validated crosswalk. Statistical checks do not guarantee all metrics or participants. ESPN and WNBA Stats team rows remain separate. Explicit reviewed score corrections retain original scores, corroborating references and source IDs; corrected matches counted separately."}
    put(OUT/"manifest.json",report)
    print("WNBA_STAGE_TOTAL",json.dumps({k:v for k,v in report.items() if k!="coverage"},sort_keys=True),flush=True)
if __name__=="__main__":main()
