#!/usr/bin/env python3
"""Generate comparable team records and head-to-head summaries from seven gamebooks.
Use source identities only; do not infer historical franchise continuity.
"""
import collections,json,pathlib,math
ROOT=pathlib.Path("historical-data")
OUT=pathlib.Path("team-derived-records")
LEAGUES=("NFL","NBA","MLB","NHL","WNBA","NCAAF","NCAAB")
def load(p):return json.loads(p.read_text(encoding="utf-8"))
def put(p,obj):
    p=OUT/p;p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(obj,ensure_ascii=False,allow_nan=False,separators=(",",":"))+"\n",encoding="utf-8")
def normalize(league,g):
    if league=="NBA":
        gid,date,phase,a,b,sa,sb=g
    elif league=="NFL":
        gid,date,phase,a,b,sa,sb=(g[k] for k in ("id","date","phase","team1","team2","score1","score2"))
    elif league=="MLB":
        gid,date,a,b,sa,sb=(g[k] for k in ("id","date","home","away","homeScore","awayScore"));phase="REG"
    else:
        gid,date,phase,a,b,sa,sb=(g[k] for k in ("id","date","phase","homeId","awayId","homeScore","awayScore"))
    assert gid and a and b and a!=b and phase in ("REG","POST"),(league,gid)
    assert all(isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v) and v>=0 for v in (sa,sb)),(league,gid,sa,sb)
    return str(gid),date,phase,str(a),str(b),sa,sb
def empty():return {"games":0,"wins":0,"losses":0,"ties":0,"pointsFor":0,"pointsAgainst":0}
def add(r,sc,opp):
    r["games"]+=1;r["wins"]+=int(sc>opp);r["losses"]+=int(sc<opp);r["ties"]+=int(sc==opp)
    r["pointsFor"]+=sc;r["pointsAgainst"]+=opp
def merge(dst,src):
    for k,v in src.items():dst[k]+=v
def verify(r):
    assert r["games"]==r["wins"]+r["losses"]+r["ties"],r
def year_files(root,league,year):
    if league=="NFL":return [root/"seasons"/(str(year)+".json")]
    return sorted(p for p in (root/"seasons"/str(year)).glob("*.json") if p.name!="index.json")
def main():
    summaries={}
    for league in LEAGUES:
        root=ROOT/(league.lower()+"-gamebook");m=load(root/"manifest.json")
        raw=m["coverage"];expected={str(x["year"]):x["games"] for x in raw} if isinstance(raw,list) else {str(y):x["games"] for y,x in raw.items()}
        if league=="NFL":
            years=range(m["gameYears"][0],m["gameYears"][1]+1)
        else:years=sorted(map(int,expected))
        total=m.get("games",sum(expected.values()));seen=set();all_teams=collections.defaultdict(empty);all_pairs=collections.defaultdict(empty);coverage=[];checks={}
        for y in years:
            teams=collections.defaultdict(empty);pairs=collections.defaultdict(empty);counts=collections.Counter()
            for p in year_files(root,league,y):
                for item in load(p)["games"]:
                    rawgame=item["game"] if league=="NBA" else item
                    gid,date,phase,a,b,sa,sb=normalize(league,rawgame)
                    assert gid not in seen,(league,y,gid);seen.add(gid);counts[phase]+=1
                    for t,o,sc,opp in ((a,b,sa,sb),(b,a,sb,sa)):
                        add(teams[(phase,t)],sc,opp);add(pairs[(phase,t,o)],sc,opp)
            n=sum(counts.values())
            if str(y) in expected:assert n==expected[str(y)],(league,y,n,expected[str(y)])
            for k,v in teams.items():verify(v);merge(all_teams[k],v)
            for (phase,t,o),v in pairs.items():
                verify(v);r=pairs[(phase,o,t)]
                assert v["games"]==r["games"] and v["wins"]==r["losses"] and v["ties"]==r["ties"] and v["pointsFor"]==r["pointsAgainst"]
                merge(all_pairs[(phase,t,o)],v)
            for phase in counts:
                rows=[v for (ph,t),v in teams.items() if ph==phase]
                assert sum(r["games"] for r in rows)==2*counts[phase]
                assert sum(r["wins"] for r in rows)==sum(r["losses"] for r in rows)
                assert sum(r["pointsFor"] for r in rows)==sum(r["pointsAgainst"] for r in rows)
            if league=="NFL" and y==1998:
                d=teams[("REG","DEN")];assert (d["wins"],d["losses"])==(14,2),d;checks["Denver_1998"]=[14,2]
            if league=="MLB" and y==2007:
                d=teams[("REG","BOS")];assert (d["wins"],d["losses"])==(96,66),d;checks["Boston_2007"]=[96,66]
            if league=="NBA" and y==2016:
                d=teams[("REG","1610612744")];assert (d["wins"],d["losses"])==(73,9),d;checks["GoldenState_2015_16"]=[73,9]
            byphase={}
            for (phase,t),v in sorted(teams.items()):
                byphase.setdefault(phase,{})[t]={**v,"opponents":{}}
            for (phase,t,o),v in sorted(pairs.items()):byphase[phase][t]["opponents"][o]=v
            put(pathlib.Path(league)/"season"/(str(y)+".json"),{"league":league,"season":y,"phases":byphase,"recordedGames":n})
            coverage.append({"year":y,"games":n,"phaseGames":dict(counts)})
        assert len(seen)==total,(league,len(seen),total)
        byphase={}
        for (phase,t),v in sorted(all_teams.items()):
            byphase.setdefault(phase,{})[t]={**v,"opponents":{}}
        for (phase,t,o),v in sorted(all_pairs.items()):byphase[phase][t]["opponents"][o]=v
        for phase,teams in byphase.items():
            for t,record in teams.items():
                # Encode source identifier safely for the filename, and retain original identity inside.
                import urllib.parse
                put(pathlib.Path(league)/"history"/phase/(urllib.parse.quote(t,safe="")+".json"),{"league":league,"phase":phase,"sourceTeamId":t,**record})
        summaries[league]={"games":total,"coverage":coverage,"checks":checks,"source":m.get("source",m.get("sourceUrls")),"license":m.get("license"),"attribution":m.get("attribution"),"limitations":m.get("note",m.get("limitations")),"policy":"Recorded final score wins/losses/ties, not official standings points or NHL overtime-loss classifications. No home/away or neutral-site claims. Source team IDs/codes not verified franchise identities. MLB regular season only; college division eligibility not verified."}
        print(league,total,"games",len(all_teams),"phase/team identities",checks,flush=True)
    put(pathlib.Path("manifest.json"),{"schema":1,"totalGames":sum(x["games"] for x in summaries.values()),"leagues":summaries})
if __name__=="__main__":
    a=empty();add(a,3,3);add(a,0,7);add(a,10,0);verify(a)
    assert (a["wins"],a["losses"],a["ties"],a["pointsFor"],a["pointsAgainst"])==(1,1,1,13,10)
    main()
