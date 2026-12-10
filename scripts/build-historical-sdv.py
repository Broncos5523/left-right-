#!/usr/bin/env python3
"""Build indexed historical archives from SportsDataverse CC BY 4.0 releases.
Keep source season/measure definitions; do not sum averages or assign traded players' combined totals to a single franchise.
"""
import csv, io, json, pathlib, urllib.request, urllib.error, collections, concurrent.futures, sys, re, math
BASE="https://github.com/sportsdataverse/sportsdataverse-data/releases/download/"
CONFIG={
 "nba":("nba_stats","hoopR-nba-stats-data",range(1997,2027),"NBA Stats"),
 "wnba":("espn_wnba","wehoop-wnba-data",range(1997,2027),"ESPN / wehoop"),
 "ncaab":("espn_mens_college_basketball","hoopR-mbb-data",range(2003,2027),"ESPN / hoopR"),
 "ncaaf":("espn_cfb","cfbfastR-cfb-data",range(2003,2026),"ESPN / cfbfastR")}
FIELDS="gp min fgm fga fg3m fg3a ftm fta oreb dreb reb ast tov stl blk pf pts".split()
CFB={"passing":["passing_yards","passing_touchdowns","interceptions"],"rushing":["rushing_attempts","rushing_yards","rushing_touchdowns"],"receiving":["receptions","receiving_yards","receiving_touchdowns"],"defensive":["total_tackles","solo_tackles","sacks","tackles_for_loss","passes_defended"],"interceptions":["interceptions","interception_yards","interception_touchdowns"]}
def fetch(url):
    try:
        with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"MCSB historical archive import"}),timeout=120) as r:return r.read().decode("utf-8-sig")
    except urllib.error.HTTPError as e:
        if e.code==404:return None
        raise
def rows(tag,stem,y):
    raw=fetch(BASE+tag+"/"+stem+"_"+str(y)+".csv")
    return csv.DictReader(io.StringIO(raw)) if raw else []
def n(v):
    try:
        x=float(v)
        return int(x) if x.is_integer() else x if math.isfinite(x) else None
    except (ValueError,TypeError,OverflowError):return None
def ident(v):
    x=n(v);return str(x) if isinstance(x,int) and x>0 else None
def norm(v):return re.sub(r"[^a-z]","",str(v or "").lower())
def txt(v):return str(v or "").strip()
def save(root,path,v):
    p=root/path;p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(v,ensure_ascii=False,separators=(",",":"),allow_nan=False),encoding="utf-8")
def main(l):
    prefix,repo,years,source=CONFIG[l]
    root=pathlib.Path("historical-data")/l
    players={};teams={};coverage=[];teamcoverage=[];conflicts=[]
    def player(pid,name,pos=""):
        return players.setdefault(pid,{"id":pid,"name":name,"position":pos,"seasons":[]})
    def team(tid,name):
        t=teams.setdefault(tid,{"id":tid,"name":name,"aliases":set(),"seasons":{},"participants":collections.defaultdict(dict),"leaderRows":collections.defaultdict(list)})
        if name:t["aliases"].add(name);t["name"]=name
        return t
    def put_season(t,y,k,metrics):
        t["seasons"].setdefault((y,k),{}).update(metrics)
    def load_year(y):
        if l=="nba":
            return y,list(rows(prefix+"_player_season_stats","player_season_stats",y)),list(rows(prefix+"_team_season_stats","team_season_stats",y))
        if l in ("ncaab","wnba"):
            return y,list(rows(prefix+"_player_season_stats","player_season_stats",y)),list(rows(prefix+"_team_season_stats","team_season_stats",y))
        return y,list(rows(prefix+"_player_box","player_box",y)),list(rows(prefix+"_schedules","cfb_schedule",y))
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
      for y,ps,ts in pool.map(load_year,years):
        if not ps:continue
        count=0
        if l=="nba":
            seen={};ambiguous=set()
            for r in ps:
                if norm(r.get("measure_type"))!="base" or norm(r.get("per_mode"))!="totals":continue
                k=norm(r.get("season_type"));pid=ident(r.get("player_id"));tid=ident(r.get("team_id"));name=txt(r.get("player_name"))
                if k not in ("regularseason","playoffs") or not pid or not name or n(r.get("season"))!=y:continue
                metrics={f:n(r.get(f)) for f in FIELDS}
                if metrics["gp"] is None or metrics["pts"] is None:continue
                key=(pid,k)
                rec={"year":y,"type":k,"team":txt(r.get("team_abbreviation")),"teamId":tid,"stats":metrics,"teamCount":n(r.get("team_count"))}
                if key in ambiguous:continue
                if key in seen and seen[key]!=rec:
                    prev=seen[key]
                    # Prefer a uniquely identifiable combined row to a team stint, never add both.
                    if (prev.get("teamCount") or 0)>1 and rec.get("teamCount")==1:continue
                    if (rec.get("teamCount") or 0)>1 and prev.get("teamCount")==1:seen[key]=rec;continue
                    conflicts.append([pid,y,k]);ambiguous.add(key);seen.pop(key,None);continue
                seen[key]=rec
                p=player(pid,name);p["name"]=name
            for (pid,k),rec in seen.items():
                players[pid]["seasons"].append(rec);count+=1
                # LeagueDash combined season totals are not assigned to franchise unless explicitly single-team.
                tid=rec["teamId"]
                if tid and rec["teamCount"]==1:
                    t=team(tid,rec["team"]);t["participants"][y][pid]=players[pid]["name"]
                    if k=="regularseason":t["leaderRows"][pid].append(rec["stats"])
            for r in ts:
                if norm(r.get("measure_type"))!="base" or norm(r.get("per_mode"))!="totals":continue
                tid=ident(r.get("team_id"));k=norm(r.get("season_type"))
                if not tid or k not in ("regularseason","playoffs") or n(r.get("season"))!=y:continue
                name=txt(r.get("team_name"));t=team(tid,name)
                metrics={f:n(r.get(f)) for f in ["gp","w","l","pts","reb","ast","fgm","fga","fg3m","fg3a","ftm","fta"]}
                if metrics["gp"] is not None:put_season(t,y,k,metrics)
        elif l in ("ncaab","wnba"):
            grouped={}
            for r in ps:
                pid=ident(r.get("athlete_id"));tid=ident(r.get("team_id"));name=txt(r.get("athlete_display_name"))
                if not pid or not tid or not name or n(r.get("season"))!=y:continue
                category=txt(r.get("category"));stat=txt(r.get("stat_name")) or txt(r.get("stat_label"))
                if not stat:continue
                p=player(pid,name,txt(r.get("athlete_position_abbreviation")));p["name"]=name
                t=team(tid,txt(r.get("team_display_name")));t["participants"][y][pid]=name
                key=(pid,tid);g=grouped.setdefault(key,{"year":y,"type":"reported","team":t["name"],"teamId":tid,"stats":{}})
                value=txt(r.get("display_value")) or n(r.get("value"));metric=category+":"+stat
                if metric in g["stats"] and g["stats"][metric]!=value:
                    g["stats"][metric]=None
                else:g["stats"][metric]=value
            for (pid,tid),rec in grouped.items():
                players[pid]["seasons"].append(rec);count+=1
                # Only explicitly named totals, never points-per-game or percentage averages.
                metrics={}
                for k,v in rec["stats"].items():
                    short=norm(k.split(":",1)[-1])
                    if short in ("totalpoints","totalrebounds","totalassists","totalsteals","totalblocks","totalturnovers","gamesplayed"):
                        metrics[short]=n(v)
                if metrics:teams[tid]["leaderRows"][pid].append(metrics)
            for r in ts:
                tid=ident(r.get("team_id"));stat=txt(r.get("stat_name")) or txt(r.get("stat_label"))
                if not tid or not stat or n(r.get("season"))!=y:continue
                t=team(tid,txt(r.get("team_display_name")));put_season(t,y,"reported",{txt(r.get("category"))+":"+stat:txt(r.get("display_value")) or n(r.get("value"))})
        else:
            games={}
            for r in ts:
                gid=ident(r.get("game_id"));h=ident(r.get("home_id"));a=ident(r.get("away_id"))
                hs=n(r.get("home_score"));as_=n(r.get("away_score"));stype=n(r.get("season_type"))
                if not gid or not h or not a or hs is None or as_ is None or stype not in (2,3) or n(r.get("season"))!=y:continue
                k="regularseason" if stype==2 else "playoffs"
                if gid in games:continue
                games[gid]=k
                for tid,name,own,opp in ((h,r.get("home_team"),hs,as_),(a,r.get("away_team"),as_,hs)):
                    t=team(tid,txt(name));v=t["seasons"].setdefault((y,k),{"gp":0,"w":0,"l":0,"ties":0,"pf":0,"pa":0})
                    v["gp"]+=1;v["w"]+=own>opp;v["l"]+=own<opp;v["ties"]+=own==opp;v["pf"]+=own;v["pa"]+=opp
            grouped={};seen=set()
            for r in ps:
                gid=ident(r.get("game_id"));pid=ident(r.get("athlete_id"));tid=ident(r.get("team_id"));name=txt(r.get("athlete_name"));cat=txt(r.get("category"))
                if not gid or gid not in games or not pid or not tid or not name or cat not in CFB or n(r.get("season"))!=y:continue
                key=(gid,pid,tid,cat)
                if key in seen:continue
                seen.add(key);k=games[gid];p=player(pid,name);p["name"]=name;t=team(tid,"");t["participants"][y][pid]=name
                g=grouped.setdefault((pid,tid,k),{"year":y,"type":k,"team":t["name"],"teamId":tid,"stats":{},"observedGames":set()})
                g["observedGames"].add(gid)
                for field in CFB[cat]:
                    v=n(r.get(field));metric=cat+":"+field
                    if v is None:g["stats"][metric]=None
                    elif g["stats"].get(metric,0) is not None:g["stats"][metric]=g["stats"].get(metric,0)+v
            for (pid,tid,k),rec in grouped.items():
                rec["observedGames"]=len(rec["observedGames"]);players[pid]["seasons"].append(rec);count+=1
                if k=="regularseason":teams[tid]["leaderRows"][pid].append(rec["stats"])
        if count:coverage.append([y,count])
        if any(any(key[0]==y for key in t["seasons"]) for t in teams.values()):teamcoverage.append(y)
        print(l,y,"player season records",count,flush=True)
    assert len(coverage)>=2 and len(players)>=100,(l,coverage,len(players))
    index=[];shards=collections.defaultdict(dict)
    for pid,p in players.items():
        p["seasons"].sort(key=lambda s:(s["year"],s["type"],s.get("teamId") or ""))
        ys=[s["year"] for s in p["seasons"]]
        p["totals"]={}
        if l in ("ncaab","wnba"):
            allowed={"totalpoints","totalrebounds","totalassists","totalsteals","totalblocks","totalturnovers","gamesplayed"}
            groups=[]
            for rec in p["seasons"]:
                metrics={}
                for k,v in rec["stats"].items():
                    short=norm(k.split(":",1)[-1])
                    if short in allowed:metrics[short]=n(v)
                groups.append(metrics)
            if groups:p["reportedCountingTotals"]={k:sum(r[k] for r in groups) for k in sorted(allowed) if all(r.get(k) is not None for r in groups)}
        for kind in ("regularseason","playoffs"):
            group=[s["stats"] for s in p["seasons"] if s["type"]==kind]
            if group:
                keys=set.union(*(set(s) for s in group))
                p["totals"][kind]={k:sum(v[k] for v in group) if all(v.get(k) is not None and isinstance(v[k],(int,float)) for v in group) else None for k in sorted(keys)}
        index.append([pid,p["name"],p["position"],min(ys),max(ys)]);shards[pid[-2:].zfill(2)][pid]=p
    for shard,d in shards.items():save(root,pathlib.Path("players")/(shard+".json"),d)
    save(root,pathlib.Path("players-index.json"),sorted(index,key=lambda x:x[1]))
    ti=[]
    for tid,t in teams.items():
        roster=t.pop("participants");lr=t.pop("leaderRows");leaders=collections.defaultdict(list)
        for pid,statrows in lr.items():
            for k in set.union(*(set(r) for r in statrows)):
                vals=[r[k] for r in statrows if k in r and isinstance(r[k],(float,int))]
                if vals and len(vals)==len(statrows) and sum(vals)>0:
                    leaders[k].append([pid,players[pid]["name"],round(sum(vals),3)])
        t["seasons"]=[{"year":y,"type":k,"stats":v} for (y,k),v in sorted(t["seasons"].items())]
        t["rosters"]={str(y):sorted(d.items(),key=lambda r:r[1]) for y,d in roster.items()}
        t["leaders"]={k:sorted(v,key=lambda x:(-x[2],x[1]))[:50] for k,v in leaders.items()}
        t["aliases"]=sorted(t["aliases"]);ti.append([tid,t["name"],t["aliases"]])
        save(root,pathlib.Path("teams")/(tid+".json"),t)
    save(root,pathlib.Path("teams-index.json"),sorted(ti,key=lambda r:r[1]))
    # Coverage is explicit, not assumed from requested season range.
    assert len(ti)>1 and teamcoverage,(l,"No team records")
    if l=="nba":
        assert any(p["name"]=="LeBron James" and len(p["seasons"])>10 for p in players.values())
    if l=="wnba":
        assert any("Taurasi" in p["name"] for p in players.values())
    if l=="ncaab":
        assert any("Arizona" in t["name"] for t in teams.values())
    if l=="ncaaf":
        assert any("Arizona" in t["name"] for t in teams.values())
    save(root,pathlib.Path("manifest.json"),{"league":l.upper(),"players":len(index),"teams":len(ti),"playerSeasons":coverage,"teamSeasons":teamcoverage,"excludedConflictingPlayerSeasons":conflicts,"source":source,"sourceUrl":"https://github.com/sportsdataverse/"+repo,"license":"CC BY 4.0","licenseUrl":"https://creativecommons.org/licenses/by/4.0/","note":"Source records transformed to indexed JSON; totals only across imported seasons. Team participants are observed statistical players, not complete rosters. Combined traded-player seasons are excluded from professional basketball team leaders. ESPN reported season averages are never summed as career totals; explicitly identified counting totals only."})
    (root/"LICENSE.txt").write_text("SportsDataverse "+repo+" contributors, CC BY 4.0. Source: https://github.com/sportsdataverse/"+repo+"\nhttps://creativecommons.org/licenses/by/4.0/\nTransformed into searchable season, career and team indexes.\n",encoding="utf-8")
    print(l,"VALIDATED",len(index),len(ti),coverage,flush=True)
if __name__=="__main__":main(sys.argv[1])
