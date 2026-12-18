#!/usr/bin/env python3
"""NHL modern gamebook using published SportsDataverse CSV releases, with source fields retained."""
import collections,csv,io,json,math,pathlib,urllib.request
ROOT=pathlib.Path("historical-data/nhl-gamebook")
BASE="https://github.com/sportsdataverse/sportsdataverse-data/releases/download/"
SOURCE="https://github.com/sportsdataverse/fastRhockey-nhl-data"
FAMILIES={"linescore":("nhl_linescore","linescore"),"info":("nhl_game_info","game_info"),"skaters":("nhl_skater_boxscores","skater_box"),"goalies":("nhl_goalie_boxscores","goalie_box"),"teams":("nhl_team_boxscores","team_box")}
def load(kind,y):
    tag,stem=FAMILIES[kind]
    with urllib.request.urlopen(BASE+tag+"/"+stem+"_"+str(y)+".csv",timeout=120) as f:
        rows=list(csv.DictReader(io.StringIO(f.read().decode("utf-8-sig"))))
    assert rows,(kind,y,"empty data")
    return rows
def first(r,*keys):
    return next((r[k] for k in keys if r.get(k) not in ("",None,"NA")),None)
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
def clean(r):
    return {k:v if v not in ("","NA") else None for k,v in r.items()}
def main():
    coverage=[];checks={};names={};schemas={}
    for y in range(2010,2028):
        src={k:load(k,y) for k in FAMILIES}
        for k,rows in src.items():schemas.setdefault(k,{})[y]=list(rows[0])
        info={ident(r.get("game_id")):r for r in src["info"] if ident(r.get("game_id"))}
        games={}
        for r in src["linescore"]:
            gid=ident(r.get("game_id"))
            if not gid or len(gid)!=10 or gid[4:6] not in ("02","03") or int(gid[:4])+1!=y:continue
            h,a=ident(r.get("home_team_id")),ident(r.get("away_team_id"))
            hs,as_=num(r.get("home_goals")),num(r.get("away_goals"))
            if not h or not a or hs is None or as_ is None or hs==as_:continue
            meta=info.get(gid,{})
            date=first(meta,"game_date","gameDate","date") or first(r,"game_date","date")
            if not date or len(date)<10:continue
            g={"id":gid,"date":date[:10],"phase":"REG" if gid[4:6]=="02" else "POST","homeId":h,"awayId":a,"home":r.get("home_team_abbr") or h,"away":r.get("away_team_abbr") or a,"homeScore":hs,"awayScore":as_,"skaters":[],"goalies":[],"teams":[]}
            if gid in games:
                assert games[gid]==g,("conflicting game",gid)
                continue
            games[gid]=g
        assert games,("no accepted games",y,schemas["linescore"][y],schemas["info"][y])
        skipped=collections.Counter();seen=set();bad=set()
        for family in ("skaters","goalies","teams"):
            for r in src[family]:
                gid=ident(r.get("game_id"))
                if gid not in games:skipped[family+"Unlinked"]+=1;continue
                g=games[gid]
                tid=ident(first(r,"team_id","teamId"))
                abbr=first(r,"team_abbr","team_abbreviation","team","teamAbbrev")
                if tid not in (g["homeId"],g["awayId"]):
                    matches=[t for t,ab in [(g["homeId"],g["home"]),(g["awayId"],g["away"])] if ab==abbr]
                    if len(matches)!=1:skipped[family+"WrongTeam"]+=1;continue
                    tid=matches[0]
                pid=ident(first(r,"player_id","playerId","person_id","athlete_id")) if family!="teams" else tid
                if not pid:skipped[family+"MissingID"]+=1;continue
                key=(gid,family,tid,pid)
                if key in seen:bad.add(key);continue
                seen.add(key)
                name=first(r,"player_name","name","full_name","player_full_name","name_default","name.default") or pid
                obj={"id":pid,"teamId":tid,"name":name,"sourceStats":clean(r)}
                g[family].append(obj)
                if family!="teams":names[pid]=name
            if bad:
                for gid,fam,tid,pid in bad:
                    if fam==family:games[gid][family]=[r for r in games[gid][family] if (r["id"],r["teamId"])!=(pid,tid)]
        months=collections.defaultdict(list);teams=collections.defaultdict(list)
        for gid,g in sorted(games.items(),key=lambda z:(z[1]["date"],z[0])):
            month=g["date"][:7]
            months[month].append(g)
            for tid in (g["homeId"],g["awayId"]):teams[tid].append([gid,month])
            if y==2025 and g["date"]=="2025-04-06":
                for r in g["skaters"]:
                    if r["id"]=="8471214":
                        goals=num(first(r["sourceStats"],"goals","g","G"))
                        if goals==1:checks["Ovechkin_record_game"]=1
        for month,rows in months.items():
            put(pathlib.Path("seasons")/str(y)/(month+".json"),{"endingYear":y,"month":month,"games":rows})
        put(pathlib.Path("seasons")/str(y)/"index.json",{"endingYear":y,"months":[[m,len(v)] for m,v in sorted(months.items())],"teams":dict(teams)})
        c={"year":y,"games":len(games),"gamesWithSkaters":sum(bool(g["skaters"]) for g in games.values()),"gamesWithGoalies":sum(bool(g["goalies"]) for g in games.values()),"skaterRows":sum(len(g["skaters"]) for g in games.values()),"goalieRows":sum(len(g["goalies"]) for g in games.values()),"teamRows":sum(len(g["teams"]) for g in games.values()),"duplicateKeysExcluded":len(bad),"skipped":dict(skipped)}
        coverage.append(c);print(c,flush=True)
    assert sum(c["games"] for c in coverage)>10000,coverage
    assert sum(c["skaterRows"] for c in coverage)>100000,coverage
    assert sum(c["goalieRows"] for c in coverage)>10000,coverage
    assert checks.get("Ovechkin_record_game")==1,checks
    put(pathlib.Path("players-index.json"),names)
    put(pathlib.Path("manifest.json"),{"league":"NHL","source":SOURCE,"license":"CC BY 4.0 per producer repository; underlying NHL source attribution retained","attribution":"SportsDataverse / fastRhockey; upstream NHL public data","seasonConvention":"ending year","years":[2010,2027],"coverage":coverage,"checks":checks,"sourceSchemas":schemas,"games":sum(c["games"] for c in coverage),"note":"Source field names retained for schema reconciliation before deriving modern career totals. Current season incomplete. No automatic link to legacy player IDs. Historical games before 2009–10 require separate source. No complete all-time claim."})
if __name__=="__main__":main()
