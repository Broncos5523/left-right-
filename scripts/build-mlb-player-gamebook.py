#!/usr/bin/env python3
"""Retrosheet player-game box scores, preserving source-defined game type and uncertainty."""
import argparse,collections,csv,io,json,pathlib,re,tempfile,urllib.request,zipfile
ROOT=pathlib.Path("historical-data/mlb-player-gamebook")
NOTICE='The information used here was obtained free of charge from and is copyrighted by Retrosheet. Interested parties may contact Retrosheet at "www.retrosheet.org".'
FIELDS={
"batting":"b_lp b_seq b_pa b_ab b_r b_h b_d b_t b_hr b_rbi b_sh b_sf b_hbp b_w b_iw b_k b_sb b_cs b_gdp b_xi b_roe".split(),
"pitching":"p_seq p_ipouts p_noout p_bfp p_h p_d p_t p_hr p_r p_er p_w p_iw p_k p_hbp p_wp p_bk p_sh p_sf p_sb p_cs p_pb wp lp save p_gs p_gf p_cg".split(),
"fielding":"d_seq d_pos d_ifouts d_po d_a d_e d_dp d_tp d_pb d_wp d_sb d_cs d_gs".split()}
TEAM_FIELDS=(" ".join("inn"+str(i) for i in range(1,29))+" lob mgr b_pa b_ab b_r b_h b_d b_t b_hr b_rbi b_sh b_sf b_hbp b_w b_iw b_k b_sb b_cs b_gdp b_xi b_roe p_ipouts p_noout p_bfp p_h p_d p_t p_hr p_r p_er p_w p_iw p_k p_hbp p_wp p_bk p_sh p_sf p_sb p_cs p_pb d_po d_a d_e d_dp d_tp d_pb d_wp d_sb d_cs "+" ".join("start_l"+str(i) for i in range(1,10))+" "+" ".join("start_f"+str(i) for i in range(1,11))).split()
def number(v):
    if v is None or not str(v).strip():return None
    try:return int(v)
    except ValueError:return v
def put(path,obj):
    p=ROOT/path;p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(obj,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n",encoding="utf-8")
def read(z,name):
    matches=[n for n in z.namelist() if re.fullmatch(r"(?:\d{4})?"+re.escape(name)+r"\.csv",pathlib.PurePosixPath(n).name.lower())]
    assert len(matches)==1,(name,z.namelist()[:20])
    with z.open(matches[0]) as f:
        yield from csv.DictReader(io.TextIOWrapper(f,encoding="utf-8-sig",errors="strict",newline=""))
def build(y):
    url=f"https://www.retrosheet.org/downloads/{y}/{y}csvs.zip"
    with tempfile.TemporaryDirectory() as tmp:
        p=pathlib.Path(tmp)/"source.zip"
        with urllib.request.urlopen(url,timeout=180) as f,p.open("wb") as dest:
            while chunk:=f.read(1024*1024):dest.write(chunk)
        with zipfile.ZipFile(p) as z:
            games={}
            for r in read(z,"gameinfo"):
                gid=r.get("gid","")
                if not re.fullmatch(r"[A-Z0-9]{3}\d{9}",gid):continue
                if gid in games:raise ValueError(("duplicate gameinfo",gid))
                games[gid]={"game":{k:number(v) for k,v in r.items() if k in {"gid","date","number","site","visteam","hometeam","vteam","hteam","gametype","vruns","hruns","season","box","pbp","forfeit"}},"batting":[],"pitching":[],"fielding":[],"teamstats":[]}
            assert games,("no gameinfo",y)
            counts=collections.Counter();types=collections.Counter();seen=set();checks={}
            for kind,fields in FIELDS.items():
                for r in read(z,kind):
                    gid,pid,team=r.get("gid"),r.get("id"),r.get("team")
                    if gid not in games or not pid or not team:counts[kind+"Unlinked"]+=1;continue
                    typ=r.get("stattype","")
                    if typ not in ("value","official","lower","upper"):raise ValueError(("unknown stattype",typ))
                    vals=[number(r.get(k)) for k in fields]
                    key=(gid,kind,pid,team,typ,tuple(vals))
                    if key in seen:counts[kind+"ExactDuplicate"]+=1;continue
                    seen.add(key);games[gid][kind].append([pid,team,typ,*vals]);counts[kind]+=1;types[typ]+=1
                    if y==2025 and kind=="batting" and typ=="value" and gid[3:11]=="20250404" and pid=="judga001":
                        checks["Judge_2025_04_04_HR"]=vals[fields.index("b_hr")]
            for r in read(z,"teamstats"):
                gid,team,typ=r.get("gid"),r.get("team"),r.get("stattype")
                if gid not in games or not team:counts["teamstatsUnlinked"]+=1;continue
                if typ not in ("value","official","lower","upper"):raise ValueError(("unknown team stattype",typ))
                games[gid]["teamstats"].append([team,typ,*[number(r.get(k)) for k in TEAM_FIELDS]])
                counts["teamstats"]+=1
            # Independent cross-check against the existing Lahman archive; use the
            # known Retrosheet/Lahman identity pair, not a fuzzy name match.
            if y==2025:
                fields=FIELDS["batting"]
                ix=3+fields.index("b_hr")
                hrs=sum(row[ix] or 0 for g in games.values()
                        if g["game"].get("gametype")=="regular"
                        for row in g["batting"]
                        if row[0]=="judga001" and row[2]=="value")
                lahman=json.loads(pathlib.Path("historical-data/mlb/players/ju.json").read_text(encoding="utf-8"))
                expected=next(r["HR"] for r in lahman["judgeaa01"]["stats"]["batting"]["seasons"] if r["year"]==y)
                assert hrs==expected==53,("Judge regular season HR mismatch",hrs,expected)
                checks["Judge_2025_regular_HR"]=hrs
            months=collections.defaultdict(list);game_types=collections.Counter();with_boxes=0;source_boxes=0;team_games=0
            for gid,g in sorted(games.items()):
                month=gid[3:9]
                months[month].append(g);game_types[str(g["game"].get("gametype"))]+=1
                with_boxes+=bool(g["batting"] and g["pitching"])
                source_boxes+=g["game"].get("box")=="y"
                team_games+=len({r[0] for r in g["teamstats"] if r[1]=="value"})==2
            assert counts["batting"]>10000 and counts["pitching"]>1000 if y>=2000 else counts["batting"]>0
            for month,rs in months.items():
                put(pathlib.Path("seasons")/str(y)/(month+".json"),{"year":y,"month":month,"columns":{**{k:["playerId","teamId","statType",*v] for k,v in FIELDS.items()},"teamstats":["teamId","statType",*TEAM_FIELDS]},"games":rs,"attribution":NOTICE})
            if y>=2000:assert with_boxes/len(games)>0.9,(y,with_boxes,len(games))
            put(pathlib.Path("seasons")/str(y)/"index.json",{"year":y,"months":[[k,len(v)] for k,v in sorted(months.items())],"games":len(games),"gamesWithBattingAndPitching":with_boxes,"sourceBoxScoreGames":source_boxes,"gamesWithBothTeamRows":team_games,"rows":dict(counts),"statTypes":dict(types),"gameTypes":dict(game_types),"checks":checks,"source":url,"attribution":NOTICE})
            print("Retrosheet",y,len(games),with_boxes,dict(counts),dict(game_types),checks,flush=True)
def main():
    p=argparse.ArgumentParser();p.add_argument("--start",type=int,default=2025);p.add_argument("--end",type=int,default=2025);args=p.parse_args()
    assert 1897<=args.start<=args.end<=2025
    for y in range(args.start,args.end+1):build(y)
    indexes=[json.loads(p.read_text()) for p in sorted((ROOT/"seasons").glob("*/index.json"))]
    put(pathlib.Path("manifest.json"),{"league":"MLB","source":"Retrosheet season CSV downloads","sourceUrl":"https://www.retrosheet.org/downloads/csvdownloads.html","attribution":NOTICE,"years":[r["year"] for r in indexes],"games":sum(r["games"] for r in indexes),"gamesWithBattingAndPitching":sum(r["gamesWithBattingAndPitching"] for r in indexes),"sourceBoxScoreGames":sum(r.get("sourceBoxScoreGames",0) for r in indexes),"gamesWithBothTeamRows":sum(r.get("gamesWithBothTeamRows",0) for r in indexes),"coverage":indexes,"limitations":"Source game types preserved; includes non-regular games where available. Player IDs are Retrosheet identifiers, not automatically linked to Lahman. Value, official, lower and upper rows remain distinct and must never be summed together. Source completeness varies, and individual historical games may be incomplete. This archive is separate from the existing 1871–2025 team gamebook."})
if __name__=="__main__":main()
