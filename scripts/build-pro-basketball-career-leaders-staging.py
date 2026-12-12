#!/usr/bin/env python3
"""Build observed professional basketball careers and team leaders from normalized box scores."""
import argparse,collections,csv,gzip,json,pathlib
from decimal import Decimal,ROUND_HALF_UP
SRC=None
OUT=None
STATUS="observed-source-coverage-not-certified"
METRICS=("points","rebounds","offRebounds","defRebounds","assists","steals","blocks","turnovers","fouls","fgMade","fgAttempts","threeMade","threeAttempts","ftMade","ftAttempts")
RATES={"fgPct":("fgMade","fgAttempts"),"threePct":("threeMade","threeAttempts"),"ftPct":("ftMade","ftAttempts")}
def read(name):
    with gzip.open(SRC/name,"rt",encoding="utf-8",newline="") as f:yield from csv.DictReader(f)
def write(name,header,rows):
    with gzip.open(OUT/name,"wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(header);return sum(1 for row in rows if not w.writerow(row) is None)
def main():
    global SRC,OUT
    parser=argparse.ArgumentParser();parser.add_argument("league",choices=["nba","wnba"]);args=parser.parse_args()
    league=args.league;SRC=pathlib.Path(f"{league}-season-stats-staging");OUT=pathlib.Path(f"{league}-career-leaders-staging")
    OUT.mkdir(exist_ok=True)
    manifest=json.loads((SRC/"manifest.json").read_text())
    assert manifest["league"]==league.upper() and manifest["sourceRun"]==48923059872
    totals=collections.defaultdict(lambda:[0,0])
    rates=collections.defaultdict(lambda:[0,0,0])
    player_seasons=collections.defaultdict(set);player_schools=collections.defaultdict(set)
    appearances=collections.Counter();issues=collections.Counter();seen=0;facts=0
    # Source is sorted by season, then dataset, then game/team/player ID.
    # Keep careers scoped to the observed period, not official all-time totals.
    last=None;current_game=None;game_players=set()
    for r in read("game-box-facts.csv.gz"):
        if r["dataset"]!="player_box":continue
        y=int(r["season"]);g=r["gameId"];t=r["teamId"];p=r["athleteId"];st=r["sourceSeasonType"]
        assert st and st not in ("unknown","None","nan")
        assert (1994 if league=="nba" else 2002)<=y<=2026 and g and t and p
        key=(y,g,t,p)
        assert last is None or last<key,"duplicate or unsorted player-game row"
        last=key;seen+=1
        if current_game!=(y,g):current_game=(y,g);game_players=set()
        assert p not in game_players,"athlete appears twice in game"
        game_players.add(p)
        stats={m:int(r[m]) for m in METRICS if r.get(m,"")!=""}
        assert stats and all(v>=0 for v in stats.values())
        facts+=len(stats);player_seasons[p].add(y);player_schools[p].add(t)
        for scope,season,team in [("career","",""),("team-career","",t),("team-season",str(y),t)]:
            prefix=(st,scope,season,team,p)
            appearances[prefix]+=1
            for metric,v in stats.items():
                a=totals[(*prefix,metric)];a[0]+=v;a[1]+=1
            for metric,(num,den) in RATES.items():
                if num not in stats or den not in stats:continue
                a,b=stats[num],stats[den]
                if not 0<=a<=b:issues[metric+":invalid_pair"]+=1;continue
                rr=rates[(*prefix,metric)];rr[0]+=a;rr[1]+=b;rr[2]+=1
            if {"fgMade","fgAttempts","threeMade"}<=stats.keys():
                a,b,c=stats["fgMade"],stats["fgAttempts"],stats["threeMade"]
                if 0<=c<=a<=b:
                    rr=rates[(*prefix,"effectiveFgPct")];rr[0]+=2*a+c;rr[1]+=2*b;rr[2]+=1
                else:issues["effectiveFgPct:invalid_inputs"]+=1
    assert seen==manifest["counts"]["player_box_game_rows"]
    assert facts==manifest["counts"]["player_box_facts"]
    assert len(player_seasons)==manifest["playerIds"]
    def dec(v):return v.quantize(Decimal(".01"),rounding=ROUND_HALF_UP)
    fields=["sourceSeasonType","scope","season","teamId","athleteId","metric","observedTotal","gamesWithMetric","observedPerGame","coverageStatus"]
    n=write("player-observed-totals.csv.gz",fields,((*k,v[0],v[1],dec(Decimal(v[0])/v[1]),STATUS) for k,v in sorted(totals.items())))
    assert n==len(totals)
    rr=write("player-observed-shooting.csv.gz",["sourceSeasonType","scope","season","teamId","athleteId","metric","percentage","gamesWithAllInputs","attempts","coverageStatus"],((*k,dec(Decimal(v[0])*100/v[1]),v[2],v[1]//2 if k[-1]=="effectiveFgPct" else v[1],STATUS) for k,v in sorted(rates.items()) if v[1]>0))
    groups=collections.defaultdict(list)
    for (st,scope,y,t,p,m),v in totals.items():
        if scope!="career":groups[(st,scope,y,t,m)].append((p,v))
    def leaderrows():
        for key,entries in sorted(groups.items()):
            prior=None;rank=0
            for i,(p,v) in enumerate(sorted(entries,key=lambda x:(-x[1][0],x[0])),1):
                if v[0]!=prior:rank=i;prior=v[0]
                if rank>25:break
                yield (*key,rank,p,v[0],v[1],STATUS)
    ll=write("team-observed-leaders.csv.gz",["sourceSeasonType","scope","season","teamId","metric","rank","athleteId","observedTotal","gamesWithMetric","coverageStatus"],leaderrows())
    player_appearance_totals=collections.Counter()
    for (st,scope,y,t,p),n in appearances.items():
        if scope=="career":player_appearance_totals[p]+=n
    write("player-coverage.csv.gz",["athleteId","firstObservedSeason","lastObservedSeason","seasonsObserved","teamIdsObserved","gameAppearancesObserved","coverageStatus"],((p,min(ys),max(ys),len(ys),len(player_schools[p]),player_appearance_totals[p],STATUS) for p,ys in sorted(player_seasons.items())))
    by_scope=collections.Counter(k[1] for k in totals)
    by_type=collections.Counter(k[0] for k in totals)
    report={"league":league.upper(),"sourceRun":48923217393,"sourceCollectionRun":48923059872,"totalsBySourceSeasonType":dict(by_type),"gameRows":seen,"gameFacts":facts,"playerIds":len(player_seasons),"teamIds":len({t for ts in player_schools.values() for t in ts}),"careerAndSeasonTotals":dict(by_scope),"shootingRows":rr,"leaderboardGroups":len(groups),"leaderboardRows":ll,"rateIssues":dict(issues),"productionPromotionAllowed":False,"policy":"Observed source-period totals and ranks only. All career/season totals and rankings partitioned by source season type; coverage file counts participation across types only. No franchise identity merges. No complete career claims, no merging distinct provider identities, no missing-as-zero, no qualification claims for official rate records. Counting ranks include ties. Per-game averages use games with recorded metric. Derived outputs do not increase acquired source-row counts."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("PRO_BASKETBALL_CAREER_LEADERS",json.dumps(report),flush=True)
if __name__=="__main__":main()
