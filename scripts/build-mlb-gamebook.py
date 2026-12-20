#!/usr/bin/env python3
"""Retrosheet historical regular-season game browser, no individual player box-score claim."""
import collections,csv,datetime,io,json,pathlib,re,urllib.request,zipfile
ROOT=pathlib.Path("historical-data/mlb-gamebook")
URL="https://www.retrosheet.org/gamelogs/gl1871_2025.zip"
NOTICE='The information used here was obtained free of charge from and is copyrighted by Retrosheet. Interested parties may contact Retrosheet at "www.retrosheet.org".'
OFF="AB H 2B 3B HR RBI SH SF HBP BB IBB SO SB CS GIDP CI LOB".split()
PIT="pitchers individualER teamER WP BK".split()
DEF="PO A E PB DP TP".split()
def num(v):
    return int(v) if v.strip() else None
def put(path,obj):
    p=ROOT/path;p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(obj,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
def stats(r,start):
    return {k:num(r[start+i]) for i,k in enumerate(OFF+PIT+DEF)}
def person(r,i):
    return {"id":r[i] or None,"name":r[i+1] or None}
def main():
    with urllib.request.urlopen(URL,timeout=120) as f:
        z=zipfile.ZipFile(io.BytesIO(f.read()))
    years={};seen=set();checks={};leaders=collections.defaultdict(list)
    for name in sorted(z.namelist()):
        m=re.fullmatch(r"GL(\d{4})\.TXT",pathlib.PurePosixPath(name).name,re.I)
        if not m:continue
        year=int(m.group(1))
        if year in years:raise ValueError(("duplicate year",year))
        months=collections.defaultdict(list);teams=collections.defaultdict(list);detail=0
        with z.open(name) as f:
            for r in csv.reader(io.TextIOWrapper(f,encoding="latin-1",newline="")):
                if len(r)!=161:raise ValueError(("field count",name,len(r)))
                date=datetime.datetime.strptime(r[0],"%Y%m%d").date()
                if date.year!=year:raise ValueError(("year mismatch",name,r[0]))
                gid=r[6]+r[0]+r[1]
                if gid in seen:raise ValueError(("duplicate game",gid))
                seen.add(gid)
                away,home=r[3],r[6];a,h=num(r[9]),num(r[10])
                if a is None or h is None:raise ValueError(("missing score",gid))
                if a<0 or h<0:raise ValueError(("invalid score",gid))
                va,ha=stats(r,21),stats(r,49)
                g={"id":gid,"date":date.isoformat(),"gameNumber":r[1],"away":away,"awayLeague":r[4],"home":home,"homeLeague":r[7],"awayScore":a,"homeScore":h,"park":r[16] or None,"attendance":num(r[17]),"outs":num(r[11]),"durationMinutes":num(r[18]),"awayLine":r[19] or None,"homeLine":r[20] or None,"awayStats":va,"homeStats":ha,"winningPitcher":person(r,93),"losingPitcher":person(r,95),"savingPitcher":person(r,97),"awayStarter":person(r,101),"homeStarter":person(r,103),"completion":r[13] or None,"forfeit":r[14] or None,"sourceAcquisition":r[160] or None}
                months[date.month].append(g)
                if va["H"] is not None and ha["H"] is not None:detail+=1
                for team,opponent,score,opp,st in [(away,home,a,h,va),(home,away,h,a,ha)]:
                    teams[team].append([gid,date.isoformat(),opponent,score,opp,date.month])
                    if not g["forfeit"]:
                        for metric,value in {"R":score,**{k:st[k] for k in ("H","HR","2B","3B","RBI","SB","BB","SO")}}.items():
                            if value is not None:
                                leaders[metric].append([value,gid,team,opponent,date.isoformat()])
                if date.isoformat()=="2007-08-22" and away=="TEX" and home=="BAL" and a==30:checks["Texas_30_Baltimore_3"]=[a,h]
        for month,records in sorted(months.items()):
            records.sort(key=lambda g:(g["date"],g["id"]))
            put(pathlib.Path("seasons")/str(year)/f"{month:02}.json",{"year":year,"month":month,"phase":"regular","games":records,"attribution":NOTICE})
        put(pathlib.Path("seasons")/str(year)/"index.json",{"year":year,"months":[[m,len(g)] for m,g in sorted(months.items())],"teams":dict(teams),"attribution":NOTICE})
        years[year]={"games":sum(map(len,months.values())),"gamesWithTeamHits":detail}
    assert sorted(years)==list(range(1871,2026)),sorted(years)
    assert checks=={"Texas_30_Baltimore_3":[30,3]},checks
    for metric,rows in leaders.items():
        rows.sort(key=lambda r:(-r[0],r[4],r[1],r[2]))
        top=[];rank=0;prev=None
        for i,row in enumerate(rows,1):
            if row[0]!=prev:rank=i
            prev=row[0]
            top.append([rank,*row])
            if i>=50 and (i==len(rows) or rows[i][0]!=prev):break
        put(pathlib.Path("leaders")/(metric+".json"),{"metric":metric,"scope":"team-single-game","eligibleRows":len(rows),"columns":["rank","value","gameId","team","opponent","date"],"rows":top,"attribution":NOTICE})
    put(pathlib.Path("manifest.json"),{"league":"MLB","source":"Retrosheet","sourceUrl":URL,"attribution":NOTICE,"years":[1871,2025],"games":len(seen),"coverage":years,"checks":checks,"note":"Regular-season game logs only; historical team codes not reconciled with Lahman franchises. Missing fields are null. Team-level game statistics where available; no individual batter or pitcher box-score totals. Postseason, Negro Leagues and full individual game logs require separate imports. Forfeits excluded from single-game rankings."})
    print("MLB gamebook",len(seen),"games",len(years),"seasons",checks)
if __name__=="__main__":main()
