#!/usr/bin/env python3
"""Stage attributed historical college football results; never infer box scores."""
import collections,csv,datetime,hashlib,io,json,pathlib,urllib.request
OUT=pathlib.Path("cfb-early-results")
BASE="https://aidb.si/d/college-football-games-"
SOURCES=[("1869-1929",1869,1929,16829),("1930-1969",1930,1969,24964),("1970-1999",1970,1999,21250)]
NOTICE="Scores from James Howell's FBS Historical Scores archive (jhowell.net/cf/scores), via AIDb (aidb.si)."
def put(p,obj):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(obj,ensure_ascii=False,separators=(",",":"))+"\n")
def main():
    years=collections.defaultdict(list); seen=set();sources=[];status=collections.Counter();counts=collections.Counter();teams=set()
    for slug,lo,hi,baseline in SOURCES:
        url=BASE+slug+".csv"
        with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"Man Cave Sports Book attributed factual data import"}),timeout=90) as f:
            raw=f.read(20_000_001)
        assert len(raw)<=20_000_000
        reader=csv.DictReader(io.StringIO(raw.decode("utf-8-sig")))
        required={"game_id","season","date","home_team","away_team","home_score","away_score","neutral_site","verification","flagged_fields"}
        assert required<=set(reader.fieldnames),reader.fieldnames
        meta={"url":url,"landingPage":BASE+slug,"sha256":hashlib.sha256(raw).hexdigest(),"columns":reader.fieldnames,"rows":0}
        for line,r in enumerate(reader,2):
            assert None not in r
            y=int(r["season"]);assert lo<=y<=hi
            d=datetime.date.fromisoformat(r["date"]);assert d.year in (y,y+1)
            gid=r["game_id"];assert gid and gid not in seen,(slug,gid)
            seen.add(gid)
            h,a=r["home_team"],r["away_team"];hs,vs=int(r["home_score"]),int(r["away_score"])
            assert h and a and h!=a and hs>=0 and vs>=0
            flag=r["verification"].strip().lower() or "unspecified"
            # Preserve source identity, verification flags and all factual fields.
            years[y].append({"sourceId":gid,"sourceLine":line,"sourceDataset":slug,"sourceValues":r,"season":y,"date":d.isoformat(),"team1":h,"team2":a,"score1":hs,"score2":vs,"sourceVerification":flag,"playerBoxScoreAvailable":False,"officialPromotionAllowed":False})
            status[flag]+=1;counts[y]+=1;teams.update((h,a));meta["rows"]+=1
        assert meta["rows"]>=baseline,(slug,meta["rows"],baseline)
        sources.append(meta)
        print(slug,meta["rows"],"source rows",flush=True)
    assert 1871 not in years
    first=[r for r in years[1869] if {r["team1"],r["team2"]}=={"Princeton","Rutgers"} and r["date"]=="1869-11-06"]
    assert len(first)==1 and sorted([first[0]["score1"],first[0]["score2"]])==[4,6],first
    for y,rs in sorted(years.items()):
        put(OUT/"seasons"/(str(y)+".json"),{"season":y,"games":sorted(rs,key=lambda g:(g["date"],g["sourceId"])),"attribution":NOTICE})
    report={"schema":1,"scope":"source-defined major college/FBS-equivalent games 1869–1999, including opponents outside the classification; not every college division","sources":sources,"attribution":NOTICE,"games":len(seen),"seasons":sorted(years),"sourceTeamNames":len(teams),"verificationCounts":dict(status),"bySeason":dict(counts),"newPublishedGameResults":0,"productionPromotionAllowed":False,"policy":"Reported scores, no inferred player or team box statistics. Source verification retained, no claim of independent verification or canonical team identity. Neutral-site order is not a home/away assignment. No automatic addition to primary catalog."}
    put(OUT/"manifest.json",report)
    print("EARLY_CFB",json.dumps({k:v for k,v in report.items() if k not in ("sources","bySeason","seasons")},sort_keys=True),flush=True)
if __name__=="__main__":main()
