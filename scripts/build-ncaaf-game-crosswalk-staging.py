#!/usr/bin/env python3
"""Reconcile published source game IDs without inferring player identities."""
import collections,csv,hashlib,importlib.util,json,pathlib,math
import pyarrow.parquet as pq
root=pathlib.Path(__file__).parent
spec=importlib.util.spec_from_file_location("espn",root/"build-ncaaf-espn-box-history-staging.py")
e=importlib.util.module_from_spec(spec);spec.loader.exec_module(e)
N=pathlib.Path("ncaaf-ncaa-game-data-staging")
E=pathlib.Path("ncaaf-espn-box-history-staging")
OUT=pathlib.Path("ncaaf-game-crosswalk-staging")
def ident(v):
    if v is None:return ""
    s=str(v).strip()
    if s.endswith(".0") and s[:-2].isdigit():s=s[:-2]
    return s if s.isdigit() and int(s)>0 else ""
def numeric(v):
    if v is None or isinstance(v,bool):return False
    try:return math.isfinite(float(str(v).strip().replace(",","").rstrip("%")))
    except (ValueError,TypeError):return False
def checked(root,manifest,dataset,season,filename):
    row=next(a for a in manifest["assets"] if a["dataset"]==dataset and a["season"]==season)
    p=root/filename
    h=hashlib.sha256()
    with p.open("rb") as f:
        for chunk in iter(lambda:f.read(1024*1024),b""):h.update(chunk)
    assert h.hexdigest()==row["sha256"],p
    return pq.ParquetFile(p)
def main():
    OUT.mkdir(exist_ok=True)
    nm=json.loads((N/"manifest.json").read_text());em=json.loads((E/"manifest.json").read_text())
    assert not nm["gaps"] and not em["gaps"]
    coverage=[];rows=[];conflicts=[]
    for y in range(2004,2026):
        es={}
        for dataset,(required,metrics) in e.CONFIG.items():
            pf=checked(E,em,dataset,y,f"{dataset}_{y}.parquet")
            cols=sorted(set(pf.schema_arrow.names)&set(metrics))
            games=set()
            for batch in pf.iter_batches(columns=sorted(required|set(cols))):
                for r in batch.to_pylist():
                    if not any(e.numeric(r[k]) for k in cols):continue
                    if not e.ident(r["team_id"]):continue
                    if dataset=="player_box" and (not e.ident(r["athlete_id"]) or not e.ident(r["category"])):continue
                    game=ident(r["game_id"])
                    if game:games.add(game)
            es[dataset]=games
        ns={};links=collections.defaultdict(set);reverse=collections.defaultdict(set);schedule=set()
        if y>=2013:
            pf=checked(N,nm,"schedule",y,f"ncaa_mfb_schedule_{y}.parquet")
            schedule={ident(v) for v in pf.read(columns=["contest_id"])["contest_id"].to_pylist()}-{""}
            for dataset in ("player_stats","team_stats","schedule"):
                pf=checked(N,nm,dataset,y,f"ncaa_mfb_{dataset}_{y}.parquet")
                columns=set(pf.schema_arrow.names)
                stat_cols=(sorted(columns-{"contest_id","team_id","number","name","position","category","espn_game_id","season","g"}) if dataset=="player_stats" else ["away_value","home_value"] if dataset=="team_stats" else [])
                games=set()
                for batch in pf.iter_batches(columns=["contest_id"]+(["espn_game_id"] if "espn_game_id" in columns else [])+stat_cols):
                    for r in batch.to_pylist():
                        nc,ep=ident(r["contest_id"]),ident(r.get("espn_game_id"))
                        if nc and ep:links[nc].add(ep);reverse[ep].add(nc)
                        if nc and stat_cols and any(numeric(r[k]) for k in stat_cols):games.add(nc)
                if dataset!="schedule":ns[dataset]=games
        np=ns.get("player_stats",set());nt=ns.get("team_stats",set());ep=es["player_box"];et=es["team_box"]
        valid={nc:next(iter(v)) for nc,v in links.items() if len(v)==1 and len(reverse[next(iter(v))])==1}
        for nc,v in sorted(links.items()):
            if nc not in valid:conflicts.append({"season":y,"ncaaContestId":nc,"espnCandidates":sorted(v),"reason":"non-bijective explicit source link"})
        ncaa_games=schedule|np|nt
        for nc in sorted(ncaa_games):
            eid=valid.get(nc,"")
            rows.append({"season":y,"ncaaContestId":nc,"espnGameId":eid,"linkStatus":"explicit-one-to-one" if eid else "conflict" if nc in links else "unmapped","ncaaScheduled":int(nc in schedule),"ncaaPlayerNumeric":int(nc in np),"ncaaTeamNumeric":int(nc in nt),"espnPlayerNumeric":int(eid in ep),"espnTeamNumeric":int(eid in et)})
        for eid in sorted((ep|et)-set(valid.values())):
            rows.append({"season":y,"ncaaContestId":"","espnGameId":eid,"linkStatus":"conflict" if eid in reverse else "unmapped-espn","ncaaScheduled":0,"ncaaPlayerNumeric":0,"ncaaTeamNumeric":0,"espnPlayerNumeric":int(eid in ep),"espnTeamNumeric":int(eid in et)})
        recovered={nc for nc in schedule-np if valid.get(nc) in ep}
        mapped_player={nc for nc in schedule if valid.get(nc) in ep}
        mapped_team={nc for nc in schedule if valid.get(nc) in et}
        coverage.append({"season":y,"ncaaScheduled":len(schedule),"ncaaPlayerGames":len(np),"ncaaTeamGames":len(nt),"espnPlayerGames":len(ep),"espnTeamGames":len(et),"explicitLinks":len(valid),"conflictedNcaaIds":len(links)-len(valid),"recoveredScheduledPlayerGames":len(recovered),"scheduledWithPlayerEitherSource":len(schedule&(np|mapped_player)),"scheduledWithBothEitherSource":len(schedule&(np|mapped_player)&(nt|mapped_team)),"scheduledStillWithoutPlayer":len(schedule-(np|mapped_player)),"espnNumericGamesUnmapped":len((ep|et)-set(valid.values())),"playerOverlapExplicit":sum(nc in np and eid in ep for nc,eid in valid.items()),"teamOverlapExplicit":sum(nc in nt and eid in et for nc,eid in valid.items())})
    assert len(coverage)==22
    assert len({(r["season"],r["ncaaContestId"]) for r in rows if r["ncaaContestId"]})==sum(bool(r["ncaaContestId"]) for r in rows)
    assert len({(r["season"],r["espnGameId"]) for r in rows if r["espnGameId"]})==sum(bool(r["espnGameId"]) for r in rows)
    with (OUT/"game-crosswalk.csv").open("w",newline="",encoding="utf-8") as f:
        w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)
    totals={k:sum(r[k] for r in coverage) for k in coverage[0] if k!="season"}
    report={"league":"NCAAF","sourceRuns":[48917996618,48918272574],"sourceArtifacts":[16591414270,16592128889],"validation":"SHA256 verified source files; explicit one-to-one game IDs only; no fuzzy matches or inferred player identities. Numeric presence is not full box score completeness.","productionPromotionAllowed":False,"coverage":coverage,"totals":totals,"conflicts":conflicts}
    (OUT/"manifest.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NCAAF_GAME_CROSSWALK",json.dumps({"totals":totals,"coverage":coverage,"conflicts":len(conflicts),"rows":len(rows)}),flush=True)
if __name__=="__main__":main()
