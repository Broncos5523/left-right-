#!/usr/bin/env python3
"""Build explicitly dated WNBA franchise and player-franchise records; retain unknown names."""
import collections,importlib.util,pathlib,re
spec=importlib.util.spec_from_file_location("recordbook",pathlib.Path(__file__).with_name("build-wnba-recordbook-staging.py"))
rb=importlib.util.module_from_spec(spec);spec.loader.exec_module(rb)
ROOT=pathlib.Path("wnba-expanded-staging")
CROSS=pathlib.Path("wnba-player-crosswalk")
OUT=pathlib.Path("wnba-franchise-staging")
# Franchise key, displayed historical name, inclusive first/last seasons.
ERAS=[
("aces","Utah Starzz",1997,2002),("aces","San Antonio Silver Stars",2003,2013),("aces","San Antonio Stars",2014,2017),("aces","Las Vegas Aces",2018,2026),
("wings","Detroit Shock",1998,2009),("wings","Tulsa Shock",2010,2015),("wings","Dallas Wings",2016,2026),
("sun","Orlando Miracle",1999,2002),("sun","Connecticut Sun",2003,2026),
("portland_original","Portland Fire",2000,2002),("portland_expansion","Portland Fire",2026,2026),
("sting","Charlotte Sting",1997,2006),("rockers","Cleveland Rockers",1997,2003),("comets_original","Houston Comets",1997,2008),("liberty","New York Liberty",1997,2026),("sparks","Los Angeles Sparks",1997,2026),("mercury","Phoenix Mercury",1997,2026),("monarchs","Sacramento Monarchs",1997,2009),("mystics","Washington Mystics",1998,2026),("lynx","Minnesota Lynx",1999,2026),("fever","Indiana Fever",2000,2026),("sol","Miami Sol",2000,2002),("storm","Seattle Storm",2000,2026),("sky","Chicago Sky",2006,2026),("dream","Atlanta Dream",2008,2026),("valkyries","Golden State Valkyries",2025,2026),("tempo","Toronto Tempo",2026,2026)]
SOURCES=["https://www.wnba.com/history","https://www.wnba.com/news/history-of-the-wnba-2002","https://www.wnba.com/faq","https://www.wnba.com/news/aces-win-first-championship-in-franchise-and-las-vegas-history","https://sun.wnba.com/sun-history","https://www.si.com/wnba/a-brief-history-of-wnba-expansion","https://fire.wnba.com/news/portland-fire-reborn","https://www.shrpsports.com/wnba/franch.htm"]
def norm(v):return " ".join(re.sub(r"[^a-z0-9]+"," ",str(v).lower()).split())
def main():
    lookup={}
    for fid,name,a,b in ERAS:
        for y in range(a,b+1):
            k=(y,norm(name));assert k not in lookup,k;lookup[k]=fid
    links={str(r["espnPlayerId"]):str(r["wnbaStatsPlayerId"]) for r in rb.read(CROSS/"player-crosswalk.json") if r["status"]in ("repeated_game_stat_match","official_profile_game_match","reviewed_collision_primary")}
    careers=collections.defaultdict(rb.bucket);seasons=collections.defaultdict(rb.bucket)
    pc=collections.defaultdict(rb.bucket);ps=collections.defaultdict(rb.bucket)
    standings=collections.defaultdict(collections.Counter);unknown=collections.Counter();totals=collections.Counter()
    for y in range(1997,2027):
        for row in rb.read(ROOT/"seasons"/f"{y}.json")["games"]:
            g=row["game"];phase=g["phase"];teams={};player_teams={};player_provider=None
            if phase=="SPECIAL":
                totals["excludedSpecialEventGames"]+=1
                totals["excludedSpecialEventTeamRows"]+=2
                totals["excludedSpecialEventPlayerRows"]+=len(g["players"])
                continue
            if row["kind"]=="existing_spine":
                t=g["espnTeams"];player_provider=g["playerProvider"]
                for side in ("home","away"):
                    eid=str(t[side+"Id"]);name=t[side];score=t[side+"Score"]
                    stats=dict((g.get("espnTeamStats") or {}).get(eid) or {});stats["pts"]=score
                    provider="espn";wid=None
                    matches=[(str(i),v) for i,v in (g.get("wnbaStatsTeams") or {}).items() if norm(v["name"])==norm(name)]
                    if len(matches)==1:
                        wid,v=matches[0]
                        if not g["sourceIssues"] and v["stats"].get("pts")==score:stats=v["stats"];provider="wnba_stats"
                    teams[eid]=(name,score,stats,provider)
                    if player_provider=="espn":player_teams[eid]=name
                    elif player_provider=="wnba_stats" and wid:player_teams[wid]=name
            else:
                player_provider="wnba_stats"
                for i,t in g["teams"].items():
                    teams[str(i)]=(t["name"],t["stats"]["pts"],t["stats"],"wnba_stats")
                    player_teams[str(i)]=t["name"]
            assert len(teams)==2
            scores={i:v[1] for i,v in teams.items()}
            for i,(name,score,stats,provider) in teams.items():
                totals["teamGameRows"]+=1
                fid=lookup.get((y,norm(name)))
                if not fid:unknown[(y,name)]+=1;totals["unresolvedTeamRows"]+=1;continue
                other=next(v for k,v in scores.items() if k!=i)
                for k in [(fid,str(y),phase),(fid,"career",phase)]:
                    s=standings[k];s["games"]+=1;s["wins"]+=score>other;s["losses"]+=score<other;s["ties"]+=score==other;s["pointsFor"]+=score;s["pointsAgainst"]+=other
                p={"name":name,"stats":stats}
                rb.add(careers[(fid,phase)],p,provider);rb.add(seasons[(fid,str(y),phase)],p,provider);totals["mappedTeamRows"]+=1
            for p in g["players"]:
                totals["playerRows"]+=1
                name=player_teams.get(str(p["teamId"]));fid=lookup.get((y,norm(name))) if name else None
                raw=str(p["playerId"] if player_provider=="wnba_stats" else p["id"])
                pid=raw if player_provider=="wnba_stats" else links.get(raw)
                if not fid or not pid:totals["unresolvedPlayerFranchiseRows"]+=1;continue
                ident="wnba_stats:"+pid
                rb.add(pc[(fid,ident,phase)],p,player_provider);rb.add(ps[(fid,ident,str(y),phase)],p,player_provider);totals["mappedPlayerFranchiseRows"]+=1
    assert totals["mappedTeamRows"]+totals["unresolvedTeamRows"]==totals["teamGameRows"]
    assert totals["mappedPlayerFranchiseRows"]+totals["unresolvedPlayerFranchiseRows"]==totals["playerRows"]
    assert sum(b["games"] for b in careers.values())==totals["mappedTeamRows"]
    assert sum(b["games"] for b in pc.values())==totals["mappedPlayerFranchiseRows"]
    for n,b in [("franchise-career",careers),("franchise-season",seasons),("player-franchise-career",pc),("player-franchise-season",ps)]:rb.write_buckets(OUT/(n+".json"),b)
    # Standings results and played-game stats are separate: the 2018 forfeit
    # counts as one win and one loss but supplies no player or scoring stats.
    forfeit=rb.read(pathlib.Path("wnba-unified-staging")/"administrative-forfeit.json")["resolution"]
    assert forfeit["countsInStandings"] and not forfeit["countsAsPlayedGame"]
    y=forfeit["year"];assert y==2018
    for name,result in ((forfeit["winner"],"wins"),(forfeit["loser"],"losses")):
        fid=lookup[(y,norm(name))]
        for k in ((fid,str(y),"REG"),(fid,"career","REG")):
            standings[k]["administrativeResults"]+=1
            standings[k]["administrativeWins" if result=="wins" else "administrativeLosses"]+=1
    output=[]
    for k,v in sorted(standings.items()):
        output.append({"key":list(k),**v,"playedGames":v["games"],"standingsGames":v["games"]+v["administrativeResults"],"standingsWins":v["wins"]+v["administrativeWins"],"standingsLosses":v["losses"]+v["administrativeLosses"]})
    assert sum(v["administrativeResults"] for k,v in standings.items() if k[1]!="career")==2
    rb.put(OUT/"standings.json",output)
    rb.put(OUT/"administrative-results.json",[forfeit])
    totals["administrativeForfeitsApplied"]=1
    rb.put(OUT/"unresolved-teams.json",[{"year":y,"name":n,"rows":c} for (y,n),c in sorted(unknown.items())])
    report={"schema":1,"totals":dict(totals),"franchiseKeys":len({k[0] for k in careers}),"playerFranchiseCareerPhaseRows":len(pc),"playerFranchiseSeasonPhaseRows":len(ps),"eras":[{"id":i,"name":n,"first":a,"last":b} for i,n,a,b in ERAS],"sources":SOURCES,"productionPromotionAllowed":False,"policy":"Provisional observed game totals. Explicit name-and-season mappings, no fuzzy aliases. Portland original and 2026 expansion kept as separate franchise entities, with shared brand history possible. Provider IDs never establish relocation history by themselves. Special events excluded from franchise standings and player-franchise aggregates. Standings wins/losses include the documented 2018 forfeit separately from played games and scoring totals. Records remain incomplete pending independent game and player validation."}
    rb.put(OUT/"manifest.json",report)
    print("WNBA_FRANCHISE_STAGE",__import__("json").dumps({k:v for k,v in report.items() if k not in ("eras","sources")},sort_keys=True),flush=True)
    print("WNBA_FRANCHISE_UNMAPPED",__import__("json").dumps([{"year":y,"name":n,"rows":c} for (y,n),c in sorted(unknown.items())]),flush=True)
if __name__=="__main__":main()
