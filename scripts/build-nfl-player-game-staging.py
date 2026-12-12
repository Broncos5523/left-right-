#!/usr/bin/env python3
"""Normalize previously used nflverse weekly player stats with schedule-confirmed team keys."""
import collections,csv,gzip,hashlib,io,json,pathlib,re,urllib.request,urllib.robotparser
from decimal import Decimal,ROUND_HALF_UP
AUDIT=pathlib.Path("nfl-team-identity-audit")
OUT=pathlib.Path("nfl-player-game-staging")
BASE="https://github.com/nflverse/nflverse-data/releases/download/stats_player/"
UA="ManCaveSportsBookHistoryAudit/1.0"
FIELDS="completions attempts passing_yards passing_tds passing_interceptions interceptions passing_first_downs sacks_suffered sack_yards_lost carries rushing_yards rushing_tds rushing_first_downs receptions targets receiving_yards receiving_tds receiving_first_downs sack_fumbles sack_fumbles_lost rushing_fumbles rushing_fumbles_lost receiving_fumbles receiving_fumbles_lost def_tackles_solo def_tackles_with_assist def_tackle_assists def_sacks def_interceptions def_pass_defended def_fumbles_forced fg_made fg_att pat_made pat_att".split()
SIGNED={"passing_yards","rushing_yards","receiving_yards","sack_yards_lost"}
def value(v,k):
    try:d=Decimal(str(v))
    except Exception:return None
    if not d.is_finite() or (d<0 and k not in SIGNED):return None
    if k=="def_sacks":
        if d*2!=(d*2).to_integral_value():return None
    elif d!=d.to_integral_value():return None
    return d
def write(name,header,rows):
    with gzip.open(OUT/name,"wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(header);w.writerows(rows)
def main():
    OUT.mkdir(exist_ok=True)
    a=json.loads((AUDIT/"manifest.json").read_text());assert a["sourceRun"]==48924072213
    assert hashlib.sha256((AUDIT/"schedule.csv").read_bytes()).hexdigest()==a["scheduleSHA256"]
    index=collections.defaultdict(set)
    with (AUDIT/"matched-identity-rows.csv").open(newline="") as f:
        for r in csv.DictReader(f):
            y=int(r["season"]);st=r["seasonType"];g=r["gameId"];week=int(g.split("_")[1])
            index[(y,st,week,r["sourceTeam"])].add((g,r["scheduleTeam"],r["sourceOpponent"],r["scheduleOpponent"]))
    robot=urllib.robotparser.RobotFileParser()
    with urllib.request.urlopen(urllib.request.Request("https://github.com/robots.txt",headers={"User-Agent":UA}),timeout=30) as r:robot.parse(r.read().decode().splitlines())
    issues=collections.Counter();counts=collections.Counter();metric_counts=collections.Counter();players=set();games=set();assets=[];names=collections.defaultdict(set)
    totals=collections.defaultdict(lambda:[Decimal(0),0]);rates=collections.defaultdict(lambda:[Decimal(0),Decimal(0),0])
    def add(keys,s):
        for key in keys:
            for k,v in s.items():
                a=totals[(*key,k)];a[0]+=v;a[1]+=1
            for rate,n,d,scale in (("completionPct","completions","attempts",100),("passYardsPerAttempt","passing_yards","attempts",1),("rushYardsPerCarry","rushing_yards","carries",1),("receivingYardsPerCatch","receiving_yards","receptions",1),("catchPct","receptions","targets",100),("fgPct","fg_made","fg_att",100),("patPct","pat_made","pat_att",100)):
                if n not in s or d not in s:continue
                if rate.endswith("Pct") and not 0<=s[n]<=s[d]:issues["invalid_"+rate]+=1;continue
                a=rates[(*key,rate)];a[0]+=scale*s[n];a[1]+=s[d];a[2]+=1
    def facts():
        for y in range(1999,2026):
            url=BASE+f"stats_player_week_{y}.csv"
            assert robot.can_fetch(UA,url)
            with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":UA}),timeout=120) as r:b=r.read(100_000_001)
            assert len(b)<=100_000_000
            (OUT/f"stats_player_week_{y}.csv").write_bytes(b)
            reader=csv.DictReader(io.StringIO(b.decode("utf-8-sig")));cols=set(reader.fieldnames or [])
            assert {"player_id","season","season_type","week","team","passing_yards"}<=cols
            fields=sorted(cols&set(FIELDS));data={};bad=set();per_player=collections.defaultdict(set);n=0
            for r in reader:
                n+=1;counts["rawRows"]+=1
                assert int(r["season"])==y
                p=r["player_id"];st=r["season_type"];t=r["team"]
                if not re.fullmatch(r"\d{2}-\d+",p or "") or st not in ("REG","POST") or not t or not str(r["week"]).isdigit():
                    issues["unresolved_identity"]+=1;continue
                opts=index[(y,st,int(r["week"]),t)]
                if r.get("game_id"):opts={x for x in opts if x[0]==r["game_id"]}
                if r.get("opponent_team"):opts={x for x in opts if r["opponent_team"] in x[2:]}
                if len(opts)!=1:issues["no_unique_schedule_match"]+=1;continue
                g,ht,_,_=next(iter(opts));key=(st,g,ht,p)
                per_player[(g,p)].add(ht)
                s={k:v for k in fields if (v:=value(r.get(k),k)) is not None}
                if not s:issues["no_numeric_fields"]+=1;continue
                if key in data:
                    if data[key]!=s:bad.add(key);issues["conflicting_duplicate_rows"]+=1
                    else:issues["identical_duplicate_rows"]+=1
                else:data[key]=s
                name=r.get("player_display_name") or r.get("player_name")
                if name:names[p].add(name)
            for k in bad:data.pop(k,None)
            for k in list(data):
                if len(per_player[(k[1],k[3])])!=1:
                    data.pop(k);issues["multi_team_player_game"]+=1
            assert data
            for (st,g,t,p),s in sorted(data.items()):
                counts["normalizedRows"]+=1;players.add(p);games.add(g);metric_counts.update(s.keys())
                add([(st,"player-season",y,t,p),(st,"player-career",0,"",p),(st,"player-team-career",0,t,p)],s)
                yield (y,st,g,t,p,*[s.get(k,"") for k in FIELDS])
            assets.append({"season":y,"source":url,"sha256":hashlib.sha256(b).hexdigest(),"rows":n,"normalizedRows":len(data),"columns":sorted(cols)})
    # Count each observed numeric field, not the sum of the statistical values.
    # Counter.update must consume keys rather than a mapping of metric values.
    write("player-game-facts.csv.gz",["season","seasonType","gameId","historicalTeam","playerId",*FIELDS],facts())
    header=["seasonType","scope","season","historicalTeam","playerId","metric"]
    write("player-observed-totals.csv.gz",header+["observedTotal","gamesWithMetric","coverageStatus"],((*k,v[0],v[1],"observed-not-certified") for k,v in sorted(totals.items())))
    def rate_rows():
        for k,(n,d,g) in sorted(rates.items()):
            if d>0:
                counts["rateRows"]+=1
                yield (*k,(n/d).quantize(Decimal(".001"),rounding=ROUND_HALF_UP),g,d,"observed-not-certified")
    write("player-observed-rates.csv.gz",header+["value","gamesWithAllInputs","denominator","coverageStatus"],rate_rows())
    write("player-source-names.csv.gz",["playerId","sourceName"],((p,n) for p in sorted(players) for n in sorted(names[p])))
    report={"league":"NFL","identityAuditRun":48924330527,"counts":dict(counts),"gameFacts":sum(metric_counts.values()),"metricCounts":dict(metric_counts),"sourceGames":len(games),"playerIds":len(players),"totalRows":len(totals),"issues":dict(issues),"assets":assets,"productionPromotionAllowed":False,"policy":"Previously used weekly player source, not new unique acquired source records. Exact season/type/week/source team schedule crosswalk; optional explicit game and opponent fields must agree. Source rows not proof of all player appearances. No missing-as-zero, no merging historically different franchise codes, no official all-time rank claims. Regular season and postseason separate."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NFL_PLAYER_GAME_STATS",json.dumps({k:v for k,v in report.items() if k!="assets"}),flush=True)
if __name__=="__main__":main()
