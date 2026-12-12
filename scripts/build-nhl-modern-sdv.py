#!/usr/bin/env python3
"""Build modern NHL encyclopedia data from SportsDataverse published CSV releases.
Source uses season END year. No direct MoneyPuck or NHL endpoint access."""
import csv,io,json,collections,pathlib,urllib.request,math,re
ROOT=pathlib.Path("historical-data/nhl-modern-sdv")
BASE="https://github.com/sportsdataverse/sportsdataverse-data/releases/download/"
SETS={"skaters":("nhl_skater_boxscores","skater_box"),"goalies":("nhl_goalie_boxscores","goalie_box"),"teams":("nhl_team_boxscores","team_box"),"schedule":("nhl_schedules","nhl_schedule")}
SK="goals assists points plus_minus pim hits power_play_goals shots_on_goal blocked_shots shifts giveaways takeaways".split()
GO="goals_against shots_against saves pim".split()
TE="goals shots_on_goal pim hits blocked_shots giveaways takeaways power_play_goals saves goals_against".split()
def load(kind,y):
    tag,prefix=SETS[kind];url=f"{BASE}{tag}/{prefix}_{y}.csv"
    with urllib.request.urlopen(url,timeout=120) as f:
        data=list(csv.DictReader(io.StringIO(f.read().decode("utf-8-sig"))))
    if not data:raise ValueError(("empty",url))
    print(y,kind,len(data),list(data[0]),flush=True)
    return data
def num(v):
    try:
        n=float(v)
        return (int(n) if n.is_integer() else n) if math.isfinite(n) else None
    except (TypeError,ValueError):return None
def toi(v):
    if not v:return None
    if re.fullmatch(r"\d+:\d{2}",v):
        m,s=map(int,v.split(":"));return m*60+s if s<60 else None
    return None
def gid(r):
    v=num(r.get("game_id"))
    if not isinstance(v,int) or len(str(v))!=10:raise ValueError(("invalid game ID",v))
    return str(v)
def identity(r,kind):
    v=num(r.get("team_id" if kind=="teams" else "player_id"))
    if not isinstance(v,int):raise ValueError(("missing id",kind,r))
    return str(v)
def phase(g):return {"02":"regular","03":"postseason"}.get(g[4:6])
def write(p,obj):
    path=ROOT/p;path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(obj,ensure_ascii=False,allow_nan=False,separators=(",",":"))+"\n",encoding="utf-8")
def summarize(rows):
    fields=set().union(*(r["stats"] for r in rows))
    s={k:sum(r["stats"][k] for r in rows) if all(r["stats"].get(k) is not None for r in rows) else None for k in sorted(fields)}
    s["games"]=len(rows)
    return s
def ranks(rows,fields):
    out={}
    for k in fields:
        rr=[r for r in rows if r["stats"].get(k) is not None]
        rr.sort(key=lambda r:(-r["stats"][k],r["id"],r.get("gameId","")))
        result=[];prev=None;rank=0
        for i,r in enumerate(rr,1):
            v=r["stats"][k]
            if v!=prev:rank=i
            prev=v
            result.append([rank,r["id"],r["name"],v,r.get("gameId")])
            if i>=50 and (i==len(rr) or rr[i]["stats"][k]!=v):break
        if result:out[k]={"eligible":len(rr),"rows":result}
    return out
def main():
    coverage=[];checks={};careers=collections.defaultdict(list)
    for y in range(2019,2028):
        games={};box=collections.defaultdict(lambda:collections.defaultdict(list))
        for r in load("schedule",y):
            g=gid(r)
            if not phase(g):continue
            if int(g[:4])!=y-1:raise ValueError(("wrong season",y,g))
            if str(r.get("game_state")).upper() not in ("OFF","FINAL"):continue
            h,a=num(r.get("home_score")),num(r.get("away_score"))
            if h is None or a is None:raise ValueError(("missing score",y,g))
            if g in games:raise ValueError(("duplicate game",g))
            games[g]={"id":g,"date":r.get("game_date"),"phase":phase(g),"home":r.get("home_team_abbr") or r.get("home_team_abbrev"),"away":r.get("away_team_abbr") or r.get("away_team_abbrev"),"homeScore":h,"awayScore":a}
        if len(games)<50 or len({(r["homeScore"],r["awayScore"]) for r in games.values()})<10:raise ValueError(("insufficient or placeholder schedule",y,len(games)))
        cov={"seasonEnd":y,"partial":y==2027,"games":len(games),"types":{}}
        for kind,metrics in [("skaters",SK),("goalies",GO),("teams",TE)]:
            source=load(kind,y);seen=set();group=collections.defaultdict(list);single=collections.defaultdict(list);orphans=0
            required={"game_id","team_id"}|({"player_id","goals","points"} if kind=="skaters" else {"player_id","toi","goals_against","saves"} if kind=="goalies" else {"goals"})
            if not required<=source[0].keys():raise ValueError(("missing columns",kind,required-source[0].keys()))
            for r in source:
                g=gid(r);ph=phase(g)
                if not ph:continue
                if int(g[:4])!=y-1:raise ValueError(("wrong box season",y,g))
                if g not in games:orphans+=1;continue
                ident=identity(r,kind);key=(g,ident)
                if key in seen:raise ValueError(("duplicate",kind,key))
                seen.add(key)
                name=r.get("team_name" if kind=="teams" else "player_name") or ident
                team=r.get("team_abbrev") or r.get("team_abbr")
                stats={k:num(r.get(k)) for k in metrics}
                if kind!="teams":stats["toiSeconds"]=toi(r.get("toi"))
                if kind=="goalies":
                    # Dressed backup goalies with no ice time are not appearances.
                    if not stats["toiSeconds"]:continue
                    decision=str(r.get("decision","")).upper()
                    stats["wins"]=1 if decision=="W" else 0
                    stats["lossDecisions"]=1 if decision=="L" else 0
                    stats["otLossDecisions"]=1 if decision in ("O","OT","OTL") else 0
                if kind=="teams":
                    game=games[g];side=r.get("home_away","").lower()
                    if side not in ("home","away"):raise ValueError(("unknown side",g,side))
                    own=game[side+"Score"];opp=game[("away" if side=="home" else "home")+"Score"]
                    stats["wins"]=int(own>opp);stats["lossesAll"]=int(own<opp)
                    stats["scoreFor"]=own;stats["scoreAgainst"]=opp
                row={"id":ident,"name":name,"team":team,"gameId":g,"stats":stats}
                if kind=="skaters":row["position"]=r.get("position")
                box[g][kind].append(row)
                group[(ph,ident)].append(row);single[ph].append(row)
            seasonrows=collections.defaultdict(list)
            for (ph,ident),rr in group.items():
                totals=summarize(rr)
                p={"id":ident,"name":rr[-1]["name"],"teams":sorted({r["team"] for r in rr if r["team"]}),"stats":totals}
                if kind=="goalies" and totals.get("shots_against") and totals.get("saves") is not None:p["savePct"]=totals["saves"]/totals["shots_against"]
                seasonrows[ph].append(p)
                careers[(kind,ph,ident)].append({"year":y,**p})
                if kind=="skaters" and ph=="regular" and y==2024 and ident=="8478402":checks["McDavid_2023_24_points"]=totals["points"]
                if kind=="skaters" and ph=="regular" and y==2025 and ident=="8471214":checks["Ovechkin_2024_25_goals"]=totals["goals"]
            for ph,rr in seasonrows.items():
                fields=sorted(set().union(*(r["stats"] for r in rr)))
                write(pathlib.Path("seasons")/str(y)/(kind+"-"+ph+".json"),{"seasonEnd":y,"phase":ph,"partial":y==2027,"rows":rr,"leaders":ranks(rr,fields),"singleGameLeaders":ranks(single[ph],[k for k in fields if k!="games"])})
            cov["types"][kind]={"gamesWithData":sum(kind in b for b in box.values()),"orphanRows":orphans,"sourceRows":len(source)}
        months=collections.defaultdict(dict)
        for g,game in games.items():
            date=game["date"]
            if not date:raise ValueError(("missing date",g))
            months[date[:7]][g]={"game":game,"box":dict(box[g])}
        for month,rr in months.items():write(pathlib.Path("games")/str(y)/(month+".json"),rr)
        write(pathlib.Path("games")/str(y)/"index.json",sorted(games.values(),key=lambda r:(r["date"],r["id"])))
        coverage.append(cov)
    assert checks=={"McDavid_2023_24_points":132,"Ovechkin_2024_25_goals":44},checks
    shards=collections.defaultdict(dict);index=collections.defaultdict(dict)
    for (kind,ph,ident),rows in sorted(careers.items()):
        p=shards[(kind,ident[-2:])].setdefault(ident,{"id":ident,"name":rows[-1]["name"],"sections":{}})
        p["sections"][ph]=rows
        index[kind][ident]=p["name"]
    for (kind,shard),rows in shards.items():write(pathlib.Path("profiles")/kind/(shard+".json"),rows)
    for kind,rows in index.items():write(pathlib.Path("profiles")/(kind+"-index.json"),rows)
    write(pathlib.Path("manifest.json"),{"league":"NHL","seasonEndYears":[2019,2027],"currentSeasonPartial":True,"source":"SportsDataverse fastRhockey","sourceUrl":"https://github.com/sportsdataverse/fastRhockey-nhl-data","license":"CC BY 4.0 as published by SportsDataverse; source attribution and upstream rights apply","attribution":"Data: SportsDataverse (sportsdataverse.org), CC BY 4.0. Transformed into encyclopedia season tables and game indexes.","coverage":coverage,"checks":checks,"identities":{k:len(v) for k,v in index.items()},"limitations":"Separate modern NHL numeric IDs; no automatic legacy identity merge. Display names may be abbreviated. Team losses include OT/SO; not official standings. Goalie shutouts and qualified rate leaders not generated. No missing games or fields imputed. Source-level coverage shown; current season partial."})
    print("Validated",checks,"identities",{k:len(v) for k,v in index.items()},flush=True)
if __name__=="__main__":main()
