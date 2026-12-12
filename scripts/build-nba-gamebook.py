#!/usr/bin/env python3
"""NBA/BAA historical game browser and recorded player boxes from CC0 dataset."""
import collections,csv,io,json,math,pathlib,re,tempfile,urllib.request,zipfile
ROOT=pathlib.Path("historical-data/nba-gamebook")
SLUG="eoinamoore/historical-nba-data-and-player-box-scores"
API="https://www.kaggle.com/api/v1/datasets/"
SOURCE="https://www.kaggle.com/datasets/"+SLUG
FIELDS={"pts":"points","ast":"assists","reb":"reboundsTotal","oreb":"reboundsOffensive","dreb":"reboundsDefensive","stl":"steals","blk":"blocks","tov":"turnovers","pf":"foulsPersonal","fgm":"fieldGoalsMade","fga":"fieldGoalsAttempted","fg3m":"threePointersMade","fg3a":"threePointersAttempted","ftm":"freeThrowsMade","fta":"freeThrowsAttempted"}
FIRST={"reb":1951,"oreb":1974,"dreb":1974,"stl":1974,"blk":1974,"tov":1978,"fg3m":1980,"fg3a":1980}
def fetch(url):return urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"MCSB historical archive import"}),timeout=180)
def records(name):
    with tempfile.TemporaryDirectory() as tmp:
        p=pathlib.Path(tmp)/"download"
        with fetch(API+"download/"+SLUG+"/"+name) as r,open(p,"wb") as f:
            while chunk:=r.read(1024*1024):f.write(chunk)
        if zipfile.is_zipfile(p):
            with zipfile.ZipFile(p) as z:
                matches=[v for v in z.namelist() if pathlib.Path(v).name==name]
                assert len(matches)==1,(name,z.namelist()[:10])
                with z.open(matches[0]) as f:yield from csv.DictReader(io.TextIOWrapper(f,encoding="utf-8-sig"))
        else:
            with p.open(encoding="utf-8-sig",newline="") as f:
                reader=csv.DictReader(f)
                assert reader.fieldnames and len(reader.fieldnames)>5
                yield from reader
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
def main():
    with fetch(API+"view/"+SLUG) as f:meta=json.load(f)
    license=meta.get("licenseName") or meta.get("license") or str(meta.get("licenses",[]))
    assert "cc0" in str(license).lower().replace(" ","") or "public domain" in str(license).lower(),license
    games={};names={};years=collections.defaultdict(list);seen=set();coverage=collections.defaultdict(collections.Counter);leaders=collections.defaultdict(list)
    for r in records("Players.csv"):
        pid=ident(r.get("personId"))
        if pid:names[pid]=" ".join(filter(None,(r.get("firstName"),r.get("lastName")))).strip()
    for r in records("Games.csv"):
        gid=ident(r.get("gameId"));date=r.get("gameDate","")[:10];typ=str(r.get("gameType","")).strip().lower()
        if not gid or not re.fullmatch(r"\d{4}-\d{2}-\d{2}",date) or typ not in ("regular season","playoffs"):continue
        code=gid.zfill(10)
        if not code.startswith(("002","004")):continue
        y=int(date[:4]);candidates=[s for s in (y-1,y) if s%100==int(code[3:5])]
        if len(candidates)!=1:continue
        y=candidates[0]+1;phase="REG" if typ=="regular season" else "POST"
        h,a=ident(r.get("hometeamId")),ident(r.get("awayteamId"));hs,as_=num(r.get("homeScore")),num(r.get("awayScore"))
        if not h or not a or hs is None or as_ is None or hs==as_:continue
        g=[gid,date,phase,h,a,hs,as_]
        if gid in games:
            assert games[gid][0]==g,("conflicting game",gid)
            continue
        games[gid]=(g,y,[]);years[y].append(gid)
    assert min(years)==1947 and len(games)>60000,(min(years),len(games))
    checks={};skipped=collections.Counter()
    for r in records("PlayerStatistics.csv"):
        gid=ident(r.get("gameId"));pid=ident(r.get("personId"));tid=ident(r.get("playerteamId"))
        if gid not in games or not pid or not tid:skipped["noGameOrIdentity"]+=1;continue
        g,y,box=games[gid]
        if tid not in g[3:5]:skipped["wrongTeam"]+=1;continue
        comment=str(r.get("comment") or "").lower().strip()
        if any(x in comment for x in ("dnp","did not play","did not dress","inactive","not with team","suspended")):skipped["nonparticipant"]+=1;continue
        vals=[num(r.get(col)) if y>=FIRST.get(k,1947) else None for k,col in FIELDS.items()]
        if vals[0] is None:skipped["missingPoints"]+=1;continue
        if (gid,pid) in seen:skipped["duplicate"]+=1;continue
        seen.add((gid,pid))
        if pid not in names:names[pid]=" ".join(filter(None,(r.get("firstName"),r.get("lastName")))).strip() or pid
        box.append([pid,tid,*vals])
        for k,v in zip(FIELDS,vals):
            if v is not None and v>0:leaders[(g[2],k)].append((v,gid,pid,tid,y))
        if names[pid]=="Kobe Bryant" and g[1]=="2006-01-22":checks["Kobe_81"]=vals[0]
        if names[pid]=="Michael Jordan" and g[1]=="1990-03-28":checks["Jordan_69"]=vals[0]
    assert len(seen)>1000000,len(seen)
    assert checks=={"Kobe_81":81,"Jordan_69":69},checks
    for y,gids in sorted(years.items()):
        months=collections.defaultdict(list);teams=collections.defaultdict(list)
        for gid in sorted(gids,key=lambda k:(games[k][0][1],k)):
            g,_,box=games[gid];month=g[1][5:7]
            months[month].append({"game":g,"players":box})
            for team in g[3:5]:teams[team].append([gid,month])
            c=coverage[y];c["games"]+=1;c["playerRows"]+=len(box);c["gamesWithPlayerRows"]+=bool(box)
            if box:
                points={t:sum(p[2] for p in box if p[1]==t) for t in g[3:5]}
                c["bothTeamPointsReconciled"]+=points[g[3]]==g[5] and points[g[4]]==g[6]
        for month,rows in months.items():
            put(pathlib.Path("seasons")/str(y)/(month+".json"),{"year":y,"month":month,"gameColumns":["id","date","phase","homeId","awayId","homeScore","awayScore"],"playerColumns":["playerId","teamId",*FIELDS],"games":rows})
        put(pathlib.Path("seasons")/str(y)/"index.json",{"year":y,"months":[[m,len(rs)] for m,rs in sorted(months.items())],"teams":dict(teams)})
    put(pathlib.Path("players-index.json"),names)
    for (phase,k),rows in leaders.items():
        rows.sort(key=lambda r:(-r[0],r[4],r[1],r[2]))
        out=[];prev=None;rank=0
        for i,row in enumerate(rows,1):
            if row[0]!=prev:rank=i
            prev=row[0];out.append([rank,*row])
            if i>=50 and (i==len(rows) or rows[i][0]!=prev):break
        put(pathlib.Path("leaders")/phase/(k+".json"),{"metric":k,"scope":"player-single-game","eligibleRows":len(rows),"columns":["rank","value","gameId","playerId","teamId","endingYear"],"rows":out})
    put(pathlib.Path("manifest.json"),{"league":"NBA","source":SOURCE,"license":"CC0 1.0","seasonConvention":"ending year","years":[min(years),max(years)],"games":len(games),"playerRows":len(seen),"checks":checks,"coverage":dict(coverage),"skipped":dict(skipped),"limitations":"Source has known early-era, defunct-franchise and 2021–22 coverage gaps. Game/player totals may not reconcile. Missing historical fields null; incomplete current season. No official all-time single-game claim. Regular and postseason separate."})
    print("NBA gamebook",len(games),"games",len(seen),"player rows",checks)
if __name__=="__main__":main()
