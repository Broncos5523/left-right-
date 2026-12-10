#!/usr/bin/env python3
"""Build source-bounded WNBA and men's college basketball historical gamebooks."""
import collections,concurrent.futures,csv,io,json,math,pathlib,sys,urllib.request,urllib.error
BASE="https://github.com/sportsdataverse/sportsdataverse-data/releases/download/"
CONFIG={"wnba":("espn_wnba","wnba_schedule",1997,2026),"ncaab":("espn_mens_college_basketball","mbb_schedule",2002,2027)}
METRICS={"pts":("points","pts"),"reb":("rebounds","total_rebounds","reb"),"oreb":("offensive_rebounds","oreb"),"dreb":("defensive_rebounds","dreb"),"ast":("assists","ast"),"stl":("steals","stl"),"blk":("blocks","blk"),"tov":("turnovers","tov"),"pf":("fouls","personal_fouls","pf"),"fgm":("field_goals_made","fgm"),"fga":("field_goals_attempted","fga"),"fg3m":("three_point_field_goals_made","three_pointers_made","fg3m"),"fg3a":("three_point_field_goals_attempted","three_pointers_attempted","fg3a"),"ftm":("free_throws_made","ftm"),"fta":("free_throws_attempted","fta")}
def first(r,*keys):
    return next((r[k] for k in keys if r.get(k) not in (None,"","NA")),None)
def num(v):
    try:
        n=float(v)
        return (int(n) if n.is_integer() else n) if math.isfinite(n) else None
    except (ValueError,TypeError):return None
def ident(v):
    n=num(v);return str(n) if isinstance(n,int) and n>0 else None
def load(tag,stem,y):
    url=BASE+tag+"/"+stem+"_"+str(y)+".csv"
    try:
        with urllib.request.urlopen(url,timeout=150) as f:return list(csv.DictReader(io.StringIO(f.read().decode("utf-8-sig"))))
    except urllib.error.HTTPError as e:
        if e.code==404:return None
        raise
def yes(v):return str(v).lower() in ("true","1","yes","t")
def no(v):return str(v).lower() in ("false","0","no","f")
def stats(r):
    return {k:num(first(r,*aliases)) for k,aliases in METRICS.items()}
def put(root,path,obj):
    p=root/path;p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(obj,ensure_ascii=False,allow_nan=False,separators=(",",":"))+"\n",encoding="utf-8")
def trim(rs):
    rs.sort(key=lambda r:(-r[0],r[1],r[2]))
    return rs if len(rs)<=50 else [r for r in rs if r[0]>=rs[49][0]]
def main(l):
    tag,stem,start,end=CONFIG[l];root=pathlib.Path("historical-data")/(l+"-gamebook")
    coverage=[];missing=[];leaders=collections.defaultdict(list);eligible=collections.Counter();checks={}
    def get(y):return y,load(tag+"_schedules",stem,y),load(tag+"_player_boxscores","player_box",y),load(tag+"_team_boxscores","team_box",y)
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
        for y,sc,ps,ts in ex.map(get,range(start,end+1)):
            for kind,rows in (("schedule",sc),("playerBox",ps),("teamBox",ts)):
                if not rows:missing.append({"year":y,"kind":kind})
            if not sc:continue
            games={};skipped=collections.Counter()
            for r in sc:
                gid=ident(first(r,"game_id","id"));h=ident(first(r,"home_id","home_team_id"));a=ident(first(r,"away_id","away_team_id"))
                hs=num(first(r,"home_score"));as_=num(first(r,"away_score"));stype=num(first(r,"season_type","season_type_id"))
                if not gid or not h or not a or hs is None or as_ is None or hs==as_ or stype not in (2,3):continue
                completed=first(r,"completed","status_type_completed")
                if completed is not None and not yes(completed):continue
                if completed is None and str(first(r,"status_type_state","status_state") or "").lower() in ("pre","in"):continue
                date=first(r,"game_date","game_date_time","start_date","date")
                if not date:skipped["missingDate"]+=1;continue
                date=date[:10]
                if len(date)!=10 or date[4]!="-" or date[7]!="-":skipped["badDate"]+=1;continue
                g={"id":gid,"date":date,"phase":"REG" if stype==2 else "POST","homeId":h,"awayId":a,"home":first(r,"home_team","home_display_name","home_name") or h,"away":first(r,"away_team","away_display_name","away_name") or a,"homeScore":hs,"awayScore":as_}
                if gid in games and games[gid]!=g:raise ValueError(("conflicting schedule",y,gid))
                games[gid]=g
            if not games:
                print(l,y,"no accepted games; headers:",list(sc[0]),flush=True)
                missing.append({"year":y,"kind":"acceptedSchedule"});continue
            boxes=collections.defaultdict(dict);team_boxes=collections.defaultdict(dict);bad=set()
            for r in ps or []:
                gid=ident(first(r,"game_id","gameId"));pid=ident(first(r,"athlete_id","player_id"));tid=ident(first(r,"team_id"));name=first(r,"athlete_display_name","athlete_name","player_name","athlete_full_name")
                if gid not in games or not pid or not tid:skipped["unlinkedPlayer"]+=1;continue
                g=games[gid]
                if tid not in (g["homeId"],g["awayId"]):skipped["wrongTeam"]+=1;continue
                if yes(first(r,"did_not_play","did_not_play_flag","dnp")):skipped["nonparticipant"]+=1;continue
                v=stats(r)
                if v["pts"] is None:skipped["missingPoints"]+=1;continue
                key=(pid,tid);p={"id":pid,"name":name or pid,"teamId":tid,"stats":v}
                if key in boxes[gid]:
                    if boxes[gid][key]["stats"]!=v:bad.add((gid,key))
                    else:skipped["duplicate"]+=1
                else:boxes[gid][key]=p
            for gid,key in bad:boxes[gid].pop(key,None)
            for r in ts or []:
                gid=ident(first(r,"game_id","gameId"));tid=ident(first(r,"team_id"))
                if gid not in games or tid not in (games[gid]["homeId"],games[gid]["awayId"]):continue
                v=stats(r)
                if not any(x is not None for x in v.values()):continue
                if tid in team_boxes[gid] and team_boxes[gid][tid]!=v:
                    team_boxes[gid][tid]={k:None for k in METRICS}
                else:team_boxes[gid][tid]=v
            months=collections.defaultdict(list);teams=collections.defaultdict(list);local=collections.defaultdict(list);reconciled=0;player_game_count=0
            for gid,g in sorted(games.items(),key=lambda item:(item[1]["date"],item[0])):
                month=g["date"][5:7];monthkey=g["date"][:7]
                players=list(boxes.get(gid,{}).values())
                for tid in (g["homeId"],g["awayId"]):teams[tid].append([gid,monthkey])
                if players:
                    player_game_count+=1
                    sums={t:sum(p["stats"]["pts"] for p in players if p["teamId"]==t) for t in (g["homeId"],g["awayId"])}
                    reconciled+=sums[g["homeId"]]==g["homeScore"] and sums[g["awayId"]]==g["awayScore"]
                for p in players:
                    for k,v in p["stats"].items():
                        if v is not None and v>0:
                            key=(g["phase"],k);eligible[key]+=1;local[key].append([v,gid,p["id"],p["name"],p["teamId"],y])
                    if l=="wnba" and p["id"]=="1017" and g["date"] in ("2018-07-17","2018-07-18"):
                        if p["stats"]["pts"]==53:checks["Cambage_53"]=53
                g["players"]=players;g["teamStats"]=team_boxes.get(gid,{})
                months[monthkey].append(g)
            for month,rs in months.items():put(root,pathlib.Path("seasons")/str(y)/(month+".json"),{"season":y,"month":month,"games":rs})
            put(root,pathlib.Path("seasons")/str(y)/"index.json",{"season":y,"months":[[m,len(rs)] for m,rs in sorted(months.items())],"teams":dict(teams)})
            for key,rs in local.items():leaders[key]=trim(leaders[key]+trim(rs))
            c={"year":y,"games":len(games),"gamesWithPlayerRows":player_game_count,"playerRows":sum(map(len,boxes.values())),"gamesWithTeamStats":sum(bool(v) for v in team_boxes.values()),"bothTeamPointsReconciled":reconciled,"conflictingPlayerRows":len(bad),"skipped":dict(skipped)}
            coverage.append(c);print(l,c,flush=True)
    assert sum(c["games"] for c in coverage)>1000,coverage
    assert sum(c["playerRows"] for c in coverage)>10000,"No substantial player box coverage"
    if l=="wnba":assert checks.get("Cambage_53")==53,checks
    recent=[c for c in coverage if 2015<=c["year"]<=2025 and c["gamesWithPlayerRows"]]
    assert recent,"No modern coverage"
    total_recent=sum(c["gamesWithPlayerRows"] for c in recent)
    reconciled_recent=sum(c["bothTeamPointsReconciled"] for c in recent)
    assert reconciled_recent/total_recent>=0.80,("Modern score reconciliation below 80%",reconciled_recent,total_recent)
    for (phase,k),rs in leaders.items():
        rank=0;prev=None;out=[]
        for i,r in enumerate(rs,1):
            if r[0]!=prev:rank=i
            prev=r[0];out.append([rank,*r])
        put(root,pathlib.Path("leaders")/phase/(k+".json"),{"metric":k,"eligibleRows":eligible[(phase,k)],"columns":["rank","value","gameId","playerId","name","teamId","season"],"rows":out})
    put(root,pathlib.Path("manifest.json"),{"league":l.upper(),"source":"SportsDataverse ESPN datasets","license":"CC BY 4.0 (existing source archive terms)","sourceUrl":"https://github.com/sportsdataverse/sportsdataverse-data","requestedYears":[start,end],"coverage":coverage,"missing":missing,"checks":checks,"games":sum(c["games"] for c in coverage),"playerRows":sum(c["playerRows"] for c in coverage),"note":"Available recorded games and participants only. Source postseason phase retained; no guarantee of complete historical or current-season coverage. Null metrics are unavailable. Team points reconciliation is diagnostic; conflicting rows are excluded."})
if __name__=="__main__":main(sys.argv[1])
