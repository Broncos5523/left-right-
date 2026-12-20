#!/usr/bin/env python3
"""Stage Retrosheet game outcomes and recorded pitcher decisions, keeping source game types."""
import collections,csv,gzip,hashlib,io,json,pathlib,re,zipfile
SRC=pathlib.Path("mlb-retrosheet-daily-staging")
OUT=pathlib.Path("mlb-game-decisions-staging")
NOTICE="The information used here was obtained free of charge from and is copyrighted by Retrosheet. Interested parties may contact Retrosheet at 20 Sunset Rd., Newark, DE 19711."
def rows(d,m):
    a=next(x for x in m["assets"] if x["dataset"]==d);p=SRC/f"{d}.zip";h=hashlib.sha256()
    with p.open("rb") as f:
        for chunk in iter(lambda:f.read(1024*1024),b""):h.update(chunk)
    assert h.hexdigest()==a["sha256"]
    with zipfile.ZipFile(p) as z:
        names=[x for x in z.namelist() if pathlib.PurePosixPath(x).name==d+".csv"];assert len(names)==1
        with z.open(names[0]) as f:yield from csv.DictReader(io.TextIOWrapper(f,encoding="utf-8-sig",newline=""))
def integer(v):
    s=str(v or "").strip()
    return int(s) if re.fullmatch(r"\d+",s) else None
def write(name,header,data):
    with gzip.open(OUT/name,"wt",encoding="utf-8",newline="") as f:
        w=csv.writer(f);w.writerow(header);w.writerows(data)
def main():
    OUT.mkdir(exist_ok=True);(OUT/"RETROSHEET-NOTICE.txt").write_text(NOTICE+"\n")
    m=json.loads((SRC/"manifest.json").read_text());assert not m["gaps"]
    info={};issues=collections.Counter();types=collections.Counter();totals=collections.Counter();decisions=collections.Counter();pitchers=collections.defaultdict(set)
    for r in rows("pitching",m):
        if r["stattype"]=="value" and r.get("id") and r.get("team"):pitchers[(r["gid"],r["id"])].add(r["team"])
    def add(y,k,t,p,metric,v):
        for scope,season in (("season",y),("team-history",0)):
            totals[(scope,season,k,t,p,metric)]+=v
    def games():
        for r in rows("gameinfo",m):
            g=r["gid"];y=integer(r.get("season"));k=r.get("gametype","");h=r.get("hometeam");v=r.get("visteam");hs=integer(r.get("hruns"));vs=integer(r.get("vruns"))
            if not g or not y or not k or not h or not v or h==v:
                issues["invalid_game_identity"]+=1;continue
            assert g not in info
            info[g]=(y,k,h,v);types[k]+=1
            outcome="unknown";winner=r.get("wteam","");loser=r.get("lteam","")
            if winner in (h,v) and loser in (h,v) and winner!=loser:
                outcome="recorded_decision"
                if hs is not None and vs is not None and not r.get("forfeit") and (hs==vs or winner!=(h if hs>vs else v)):
                    outcome="conflict";issues["score_decision_conflict"]+=1
            elif hs is not None and hs==vs and not winner and not loser and not r.get("forfeit"):
                outcome="score_tie"
            else:issues["unresolved_game_outcome"]+=1
            if outcome in ("recorded_decision","score_tie"):
                for t,own,opp in ((h,hs,vs),(v,vs,hs)):
                    add(y,k,t,"","gamesWithOutcome",1)
                    add(y,k,t,"","wins",int(outcome=="recorded_decision" and t==winner))
                    add(y,k,t,"","losses",int(outcome=="recorded_decision" and t==loser))
                    add(y,k,t,"","ties",int(outcome=="score_tie"))
                    if own is not None and opp is not None:
                        add(y,k,t,"","runsScored",own);add(y,k,t,"","runsAllowed",opp)
            credited=[]
            for field,metric,expected in (("wp","pitcherWins",winner),("lp","pitcherLosses",loser),("save","pitcherSaves",winner)):
                p=(r.get(field) or "").strip()
                if not p:continue
                ts=pitchers[(g,p)]
                if outcome!="recorded_decision" or len(ts)!=1 or expected not in ts:
                    issues["unconfirmed_"+field]+=1;continue
                add(y,k,expected,p,metric,1);decisions[metric]+=1;credited.append((metric,p,expected))
            by={metric:p for metric,p,t in credited}
            yield (y,k,g,h,v,hs,vs,outcome,winner,loser,r.get("forfeit",""),by.get("pitcherWins",""),by.get("pitcherLosses",""),by.get("pitcherSaves",""))
    write("game-results.csv.gz",["season","sourceGameType","gameId","homeTeam","awayTeam","homeRuns","awayRuns","outcomeStatus","winner","loser","forfeit","winningPitcher","losingPitcher","savingPitcher"],games())
    assert len(info)==next(x["rows"] for x in m["assets"] if x["dataset"]=="gameinfo")
    write("observed-outcome-totals.csv.gz",["scope","season","sourceGameType","teamId","playerId","metric","value"],((*k,v) for k,v in sorted(totals.items())))
    report={"sourceRun":48923912823,"games":len(info),"sourceGameTypes":dict(types),"decisionCounts":dict(decisions),"totalRows":len(totals),"issues":dict(issues),"productionPromotionAllowed":False,"policy":"Recorded winners and losers checked against score where present; forfeits preserve recorded outcomes. Pitching decisions require exact player/game/team corroboration from value pitching rows. Missing decisions never fabricated. Tie inference only from equal observed scores with no winner/loser or forfeit. Source game types kept separate; no canonical franchise or official all-time league rollup."}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("MLB_GAME_DECISIONS",json.dumps(report),flush=True)
if __name__=="__main__":main()
