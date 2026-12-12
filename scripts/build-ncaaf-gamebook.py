#!/usr/bin/env python3
"""Coverage-bounded NCAA football gamebook from existing SportsDataverse source."""
import collections,concurrent.futures,csv,io,json,math,pathlib,urllib.request,urllib.error
ROOT=pathlib.Path("historical-data/ncaaf-gamebook")
BASE="https://github.com/sportsdataverse/sportsdataverse-data/releases/download/"
SOURCE="https://github.com/sportsdataverse/cfbfastR-cfb-data"
# Explicit mappings verified against actual 2005, 2015 and 2025 source headers.
# Do not sum longest plays, percentages or QBR as counting totals.
SOURCE_FIELDS={
 "passing":{"passing_yards":"passingYards","passing_touchdowns":"passingTouchdowns","interceptions":"interceptions","completions":("completions/passingAttempts",0),"passing_attempts":("completions/passingAttempts",1)},
 "rushing":{"rushing_attempts":"rushingAttempts","rushing_yards":"rushingYards","rushing_touchdowns":"rushingTouchdowns"},
 "receiving":{"receptions":"receptions","receiving_yards":"receivingYards","receiving_touchdowns":"receivingTouchdowns"},
 "defensive":{"total_tackles":"totalTackles","solo_tackles":"soloTackles","sacks":"sacks","tackles_for_loss":"tacklesForLoss","passes_defended":"passesDefended","hurries":"hurries","defensive_touchdowns":"defensiveTouchdowns"},
 "interceptions":{"interceptions":"interceptions","interception_yards":"interceptionYards","interception_touchdowns":"interceptionTouchdowns"},
 "fumbles":{"fumbles":"fumbles","fumbles_lost":"fumblesLost","fumbles_recovered":"fumblesRecovered"},
 "kickReturns":{"kick_returns":"kickReturns","kick_return_yards":"kickReturnYards","kick_return_touchdowns":"kickReturnTouchdowns"},
 "puntReturns":{"punt_returns":"puntReturns","punt_return_yards":"puntReturnYards","punt_return_touchdowns":"puntReturnTouchdowns"},
 "kicking":{"field_goals_made":("fieldGoalsMade/fieldGoalAttempts",0),"field_goal_attempts":("fieldGoalsMade/fieldGoalAttempts",1),"extra_points_made":("extraPointsMade/extraPointAttempts",0),"extra_point_attempts":("extraPointsMade/extraPointAttempts",1),"total_kicking_points":"totalKickingPoints"},
 "punting":{"punts":"punts","punt_yards":"puntYards","touchbacks":"touchbacks","punts_inside_20":"puntsInside20"},
}
FIELDS={c:list(fields) for c,fields in SOURCE_FIELDS.items()}
def source_value(row,field):
    if isinstance(field,tuple):
        raw=row.get(field[0])
        parts=str(raw or "").split("/")
        if len(parts)!=2:return None
        made,attempted=map(num,parts)
        if not isinstance(made,int) or not isinstance(attempted,int) or not 0<=made<=attempted:return None
        return (made,attempted)[field[1]]
    return num(row.get(field))

def load(tag,stem,y):
    url=BASE+tag+"/"+stem+"_"+str(y)+".csv"
    try:
        with urllib.request.urlopen(url,timeout=120) as f:return list(csv.DictReader(io.StringIO(f.read().decode("utf-8-sig"))))
    except urllib.error.HTTPError as e:
        if e.code==404:return None
        raise
def num(v):
    try:
        n=float(v)
        return (int(n) if n.is_integer() else n) if math.isfinite(n) else None
    except (TypeError,ValueError):return None
def ident(v):
    n=num(v)
    return str(n) if isinstance(n,int) and n>0 else None
def put(path,obj):
    p=ROOT/path;p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(obj,ensure_ascii=False,allow_nan=False,separators=(",",":"))+"\n",encoding="utf-8")
def get(y):return y,load("espn_cfb_schedules","cfb_schedule",y),load("espn_cfb_player_box","player_box",y)
def trim(rows):
    rows.sort(key=lambda r:(-r[0],r[1],r[2]))
    if len(rows)<=50:return rows
    cutoff=rows[49][0]
    return [r for r in rows if r[0]>=cutoff]
def main():
    coverage=[];missing=[];leaders=collections.defaultdict(list);eligible=collections.Counter();checks={}
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as ex:
        for y,sc,ps in ex.map(get,range(2003,2026)):
            if not sc:
                missing.append({"year":y,"kind":"schedule"});continue
            if ps is None:missing.append({"year":y,"kind":"playerBox"})
            games={};conflicts=0
            for r in sc:
                gid=ident(r.get("game_id"));h=ident(r.get("home_id"));a=ident(r.get("away_id"))
                hs,as_=num(r.get("home_score")),num(r.get("away_score"));stype=num(r.get("season_type"))
                if not gid or not h or not a or hs is None or as_ is None or stype not in (2,3) or num(r.get("season"))!=y:continue
                if str(r.get("completed","")).lower() in ("false","0","no"):continue
                g={"id":gid,"year":y,"week":num(r.get("week")),"phase":"REG" if stype==2 else "POST","date":r.get("game_date") or r.get("start_date") or r.get("date") or None,"homeId":h,"awayId":a,"home":r.get("home_team") or h,"away":r.get("away_team") or a,"homeScore":hs,"awayScore":as_}
                if gid in games:
                    if games[gid]!=g:raise ValueError(("conflicting game",y,gid))
                    continue
                games[gid]=g
            box=collections.defaultdict(dict);seen={};bad=set();skipped=collections.Counter()
            for r in ps or []:
                gid=ident(r.get("game_id"));pid=ident(r.get("athlete_id"));tid=ident(r.get("team_id"));name=str(r.get("athlete_name") or "").strip();cat=r.get("category")
                if gid not in games or not pid or not tid or not name or cat not in FIELDS or num(r.get("season"))!=y:skipped["unlinkedOrUnsupported"]+=1;continue
                if tid not in (games[gid]["homeId"],games[gid]["awayId"]):skipped["wrongTeam"]+=1;continue
                key=(gid,pid,tid,cat)
                vals={cat+":"+k:source_value(r,field) for k,field in SOURCE_FIELDS[cat].items()}
                if key in seen:
                    if seen[key]!=vals:bad.add(key)
                    else:skipped["duplicate"]+=1
                    continue
                seen[key]=vals
                p=box[gid].setdefault((pid,tid),{"id":pid,"name":name,"teamId":tid,"stats":{}})
                p["stats"].update(vals)
            for gid,pid,tid,cat in bad:
                p=box[gid][pid,tid]
                for k in FIELDS[cat]:p["stats"][cat+":"+k]=None
            groups=collections.defaultdict(list);teams=collections.defaultdict(list);local=collections.defaultdict(list)
            for gid,g in games.items():
                group=g["phase"]+"-"+str(g["week"] if g["week"] is not None else "unknown")
                groups[group].append(g)
                for t in (g["homeId"],g["awayId"]):teams[t].append([gid,group])
                players=list(box[gid].values()) if gid in box else []
                for p in players:
                    for k,v in p["stats"].items():
                        if v is not None and v>0:
                            key=(g["phase"],k);eligible[key]+=1
                            local[key].append([v,gid,p["id"],p["name"],p["teamId"],y])
                if y==2005 and g["homeScore"] in (38,41) and g["awayScore"] in (38,41) and {g["homeScore"],g["awayScore"]}=={38,41} and {g["homeId"],g["awayId"]}=={"30","251"}:
                    checks["Texas_USC_2005_title"]=[41,38]
                    young=next(p for p in players if p["id"]=="135107")["stats"]
                    checks["Young_2005_title"]={k:young.get(k) for k in ("rushing:rushing_yards","rushing:rushing_touchdowns","passing:passing_yards","passing:completions","passing:passing_attempts")}
                    assert checks["Young_2005_title"]=={"rushing:rushing_yards":200,"rushing:rushing_touchdowns":3,"passing:passing_yards":267,"passing:completions":30,"passing:passing_attempts":40},checks
                g["players"]=players
            for group,rows in groups.items():
                rows.sort(key=lambda g:(g["date"] or "",g["id"]))
                put(pathlib.Path("seasons")/str(y)/(group+".json"),{"season":y,"group":group,"games":rows})
            put(pathlib.Path("seasons")/str(y)/"index.json",{"season":y,"groups":[[k,len(v)] for k,v in sorted(groups.items())],"teams":dict(teams)})
            for k,rows in local.items():leaders[k]=trim(leaders[k]+trim(rows))
            coverage.append({"year":y,"games":len(games),"gamesWithPlayerRows":sum(bool(v) for v in box.values()),"playerRows":sum(map(len,box.values())),"conflictingCategories":len(bad),"skipped":dict(skipped)})
            print("NCAAF",y,coverage[-1],flush=True)
    assert sum(r["games"] for r in coverage)>10000
    assert sum(r["playerRows"] for r in coverage)>100000
    assert "Young_2005_title" in checks,checks
    for (phase,k),rows in leaders.items():
        rank=0;prev=None;out=[]
        for i,r in enumerate(rows,1):
            if r[0]!=prev:rank=i
            prev=r[0];out.append([rank,*r])
        put(pathlib.Path("leaders")/phase/(k.replace(":","-")+".json"),{"metric":k,"eligibleRows":eligible[(phase,k)],"columns":["rank","value","gameId","playerId","name","teamId","year"],"rows":out})
    put(pathlib.Path("manifest.json"),{"league":"NCAAF","source":SOURCE,"license":"CC BY 4.0 as recorded by existing SportsDataverse archive","requestedYears":[2003,2025],"coverage":coverage,"missing":missing,"checks":checks,"metrics":[c+":"+k for c,ks in FIELDS.items() for k in ks],"sourceFieldMappingVersion":2,"note":"Source schedule phase is retained; coverage varies by school and season, includes non-FBS opponents. Box scores cover recorded statistical participants only. Conflicting category values are null. No claim of complete historic NCAA records; no pre-2003 coverage."})
    print("NCAAF gamebook",sum(r["games"] for r in coverage),"games",sum(r["playerRows"] for r in coverage),"player rows",checks)
if __name__=="__main__":main()
