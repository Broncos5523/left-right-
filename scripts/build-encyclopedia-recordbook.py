#!/usr/bin/env python3
"""Generate coverage-bounded expanded record tables from existing licensed archives.
Never publishes into the existing recordbook or production controller."""
import collections,json,pathlib,math,re
ROOT=pathlib.Path("historical-data")
OUT=ROOT/"encyclopedia-recordbook"
def read(p): return json.loads(p.read_text(encoding="utf-8"))
def write(p,data):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(data,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n",encoding="utf-8")
def number(v):
    if isinstance(v,bool) or v is None: return None
    try:
        n=float(v)
        return (int(n) if n.is_integer() else n) if math.isfinite(n) else None
    except (ValueError,TypeError): return None
def fields(s):
    return {k:k.replace("_"," ").replace(":"," ").title() for k in s.split()}
NFL=fields("completions attempts passing_yards passing_tds passing_interceptions passing_first_downs carries rushing_yards rushing_tds rushing_first_downs receptions targets receiving_yards receiving_tds receiving_first_downs sack_fumbles sack_fumbles_lost rushing_fumbles receiving_fumbles def_tackles_solo def_tackles_with_assist def_tackle_assists def_sacks def_interceptions def_pass_defended def_fumbles_forced fg_made fg_att pat_made pat_att")
NBA=dict(zip("gp pts ast reb oreb dreb stl blk tov pf fgm fga fg3m fg3a ftm fta".split(),"Games|Points|Assists|Rebounds|Offensive rebounds|Defensive rebounds|Steals|Blocks|Turnovers|Personal fouls|Field goals made|Field goal attempts|Three-pointers made|Three-point attempts|Free throws made|Free throw attempts".split("|")))
MLB=dict(zip("G AB R H 2B 3B HR RBI SB CS BB SO IBB HBP SH SF GIDP".split(),"Games|At bats|Runs|Hits|Doubles|Triples|Home runs|RBI|Stolen bases|Caught stealing|Walks|Strikeouts|Intentional walks|Hit by pitch|Sacrifice hits|Sacrifice flies|Grounded into double plays".split("|")))
PITCH=dict(zip("W L G GS CG SHO SV IPouts H ER HR BB SO WP HBP BK BFP R".split(),"Wins|Losses|Games pitched|Starts|Complete games|Shutouts|Saves|Outs recorded|Hits allowed|Earned runs|Home runs allowed|Walks allowed|Strikeouts|Wild pitches|Hit batters|Balks|Batters faced|Runs allowed".split("|")))
REPORTED={"totals:points":"Points","totals:offensiveRebounds":"Offensive rebounds","totals:defensiveRebounds":"Defensive rebounds","totals:totalRebounds":"Rebounds","totals:assists":"Assists","totals:steals":"Steals","totals:blocks":"Blocks","totals:turnovers":"Turnovers","totals:fouls":"Personal fouls","fgm":"Field goals made","fga":"Field goal attempts","fg3m":"Three-pointers made","fg3a":"Three-point attempts","ftm":"Free throws made","fta":"Free throw attempts","averages:gamesPlayed":"Games played"}
CFB=fields("passing:passing_yards passing:passing_touchdowns rushing:rushing_yards rushing:rushing_touchdowns rushing:rushing_attempts receiving:receiving_yards receiving:receiving_touchdowns receiving:receptions interceptions:interceptions defensive:sacks")
def reported_stats(stats):
    s=dict(stats)
    for field,keys in [("totals:fieldGoalsMade-fieldGoalsAttempted",("fgm","fga")),("totals:threePointFieldGoalsMade-threePointFieldGoalsAttempted",("fg3m","fg3a")),("totals:freeThrowsMade-freeThrowsAttempted",("ftm","fta"))]:
        m=re.fullmatch(r"(\d+)-(\d+)",str(s.get(field,"")))
        if m:s.update(zip(keys,m.groups()))
    return s
def combine(rows,metrics):
    # Any missing season input excludes that metric; never silently converts missing to zero.
    result={}
    for k in metrics:
        values=[number(r.get(k)) for r in rows]
        result[k]=sum(values) if values and all(v is not None for v in values) else None
    return result
class Book:
    def __init__(self,league,archive,metrics,note):
        self.league,self.archive,self.metrics,self.note=league,archive,metrics,note
        self.groups=collections.defaultdict(lambda:collections.defaultdict(list))
        self.years=set()
    def add(self,scope,period,id,name,stats,year=None):
        if year is not None:self.years.add(year)
        for k in self.metrics:
            v=number(stats.get(k))
            if v is not None and v>0:
                self.groups[(scope,period)][k].append([str(id),str(name),v])
    def finish(self):
        files=[]
        for (scope,period),cats in sorted(self.groups.items(), key=lambda item:(item[0][0],str(item[0][1]))):
            result={}
            for k,rows in sorted(cats.items()):
                rows.sort(key=lambda r:(-r[2],r[1].casefold(),r[0]))
                ranked=[]
                previous=None
                rank=0
                for i,row in enumerate(rows,1):
                    if row[2]!=previous:rank=i
                    previous=row[2]
                    ranked.append([rank,*row])
                result[k]={"label":self.metrics[k],"eligible":len(rows),"rows":ranked}
            p=OUT/self.league/(scope+"-"+str(period)+".json")
            write(p,{"league":self.league,"archive":self.archive,"scope":scope,"period":period,"coverageNote":self.note,"categories":result})
            files.append(str(p.relative_to(OUT)))
        return {"league":self.league,"archive":self.archive,"years":sorted(self.years),"files":files,"metrics":self.metrics,"coverageNote":self.note}
def players(archive):
    for p in sorted((ROOT/archive/"players").glob("*.json")):
        yield from read(p).values()
def nfl():
    b=Book("NFL","nfl",NFL,"1999–2025 imported player statistics, not official all-time records. Historic definitions and recording coverage vary. Known source discrepancies retained. Regular and postseason separate.")
    for p in players("nfl"):
        for typ,sec in p["sections"].items():
            if typ not in ("REG","POST"):continue
            scope="player-regular" if typ=="REG" else "player-postseason"
            b.add(scope,"career",p["id"],p["name"],sec["totals"])
            for row in sec["seasons"]:b.add(scope,row["year"],p["id"],p["name"],row,row["year"])
    return b.finish()
def basketball(league,archive,metrics,reported=False):
    b=Book(league,archive,metrics,"Imported coverage only; not official all-time records. NBA early records are partial and some stats were not historically tracked. Reported season type is not inferred; combined multi-row seasons are excluded for reported archives to avoid double counts.")
    for p in players(archive):
        grouped=collections.defaultdict(list)
        for r in p.get("seasons",[]):
            typ=r.get("type")
            if typ not in (("reported",) if reported else ("regularseason","playoffs")):continue
            grouped[(typ,r["year"])].append(reported_stats(r["stats"]) if reported else r["stats"])
        careers=collections.defaultdict(list)
        bad=set()
        for (typ,year),rows in grouped.items():
            if reported and len(rows)!=1:bad.add(typ);continue
            vals=combine(rows,metrics)
            b.add("player-"+typ,year,p["id"],p["name"],vals,year)
            careers[typ].append(vals)
        for typ,rows in careers.items():
            if typ not in bad:b.add("player-"+typ,"career",p["id"],p["name"],combine(rows,metrics))
    return b.finish()
def baseball():
    metrics={**{"batting:"+k:v for k,v in MLB.items()},**{"pitching:"+k:v for k,v in PITCH.items()}}
    b=Book("MLB","mlb",metrics,"SABR Lahman 1871–2025. Some historical leagues and stats are incomplete; missing metrics excluded. Counting stats only; no unqualified rate records. CC BY-SA 3.0, https://sabr.org/lahman-database/")
    for p in players("mlb"):
        i=p["identity"]
        for phase,suffix in [("regular",""),("postseason","Post")]:
            for kind in ("batting","pitching"):
                sec=p["stats"].get(kind+suffix)
                if not sec:continue
                def vals(r):return {kind+":"+k:v for k,v in r.items()}
                b.add("player-"+phase,"career",i["id"],i["name"],vals(sec["career"]))
                for r in sec.get("seasons",[]):b.add("player-"+phase,r["year"],i["id"],i["name"],vals(r),r["year"])
    return b.finish()
def team_book(league,archive,path,metrics,note):
    b=Book(league,archive,metrics,note)
    for file in sorted((ROOT/archive/path).glob("*.json")):
        p=read(file)
        grouped=collections.defaultdict(list)
        for r in p.get("seasons",[]):
            typ=r.get("type","recorded")
            if typ not in ("regularseason","playoffs","reported","recorded"):continue
            grouped[typ].append(r.get("stats",r))
            b.add("team-"+typ,r["year"],p["id"],r.get("name",p.get("name",p["id"])),r.get("stats",r),r["year"])
        # Archive team codes can represent relocated franchises separately; never silently merge.
        for typ,rows in grouped.items():
            b.add("team-"+typ,"archive-total",p["id"],p.get("name",p["id"]),combine(rows,metrics))
    return b.finish()
def selftest():
    assert combine([{"a":2},{"a":3}],{"a":""})=={"a":5}
    assert combine([{"a":2},{}],{"a":""})=={"a":None}
    assert reported_stats({"totals:threePointFieldGoalsMade-threePointFieldGoalsAttempted":"12-31"})["fg3m"]=="12"
    assert number("NaN") is None and number("0")==0
    assert len(NFL)==30 and len(NBA)==16
if __name__=="__main__":
    selftest()
    sources=[
        nfl(),basketball("NBA","nba-unified",NBA),baseball(),
        basketball("WNBA","wnba",REPORTED,True),basketball("NCAAB","ncaab",REPORTED,True),
        basketball("NCAAF","ncaaf",CFB),
        team_book("NFL","nfl","teams",fields("games W L T PF PA postW postL"),"Team codes as archived, not merged franchise identities. Game results extend to 1920; per-stat coverage varies."),
        team_book("NBA","nba","teams",{**NBA,"w":"Wins","l":"Losses"},"Modern team-season source, not complete franchise history."),
        team_book("MLB","mlb","franchises",fields("G W L R RA HR H"),"Lahman franchise-season coverage 1871–2025; historical leagues may be incomplete. CC BY-SA 3.0."),
        team_book("WNBA","wnba","teams",{"general:gamesPlayed":"Games","general:totalRebounds":"Rebounds","offensive:points":"Points","offensive:assists":"Assists","offensive:threePointFieldGoalsMade":"Three-pointers made","defensive:blocks":"Blocks","defensive:steals":"Steals"},"Reported season type; imported team coverage only."),
        team_book("NCAAB","ncaab","teams",{"general:gamesPlayed":"Games","general:totalRebounds":"Rebounds","offensive:points":"Points","offensive:assists":"Assists","defensive:blocks":"Blocks","defensive:steals":"Steals","offensive:threePointFieldGoalsMade":"Three-pointers made"},"Reported season type; imported team coverage only."),
        team_book("NCAAF","ncaaf","teams",fields("gp w l ties pf pa"),"Imported team-season results only.")
    ]
    write(OUT/"manifest.json",{"schema":1,"sources":sources,"missing":["NHL archive import","older NFL and college careers","single-game leader tables","official qualification thresholds for rate records","franchise identity reconciliation","historical data cross-validation"],"policy":"Coverage-bounded leader tables only; existing controller untouched. All rows retained; no claims of full historical coverage. Source licenses and notices apply; see each source archive manifest."})
    print("Generated",sum(len(s["files"]) for s in sources),"tables")
