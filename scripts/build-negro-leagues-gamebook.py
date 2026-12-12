#!/usr/bin/env python3
"""Import the Retrosheet Negro Leagues CSV archive without conflating exhibition or uncertain stats with official MLB totals."""
import collections,csv,hashlib,io,json,pathlib,re,tempfile,urllib.request,zipfile
ROOT=pathlib.Path("historical-data/negro-leagues-gamebook")
URL="https://www.retrosheet.org/downloads/negroleagues.zip"
NOTICE='The information used here was obtained free of charge from and is copyrighted by Retrosheet. Interested parties may contact Retrosheet at "www.retrosheet.org".'
def put(path,obj):
    p=ROOT/path;p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(obj,ensure_ascii=False,allow_nan=False,separators=(",",":"))+"\n",encoding="utf-8")
def records(z,kind):
    candidates=[n for n in z.namelist() if re.fullmatch(r"(?:negroleagues|ngl|nl|[0-9]{4})?[_-]?"+kind+r"\.csv",pathlib.PurePosixPath(n).name.lower())]
    if len(candidates)!=1:raise ValueError(("CSV member not uniquely identified",kind,z.namelist()[:30]))
    with z.open(candidates[0]) as f:
        reader=csv.DictReader(io.TextIOWrapper(f,encoding="utf-8-sig",newline=""))
        assert reader.fieldnames and "gid" in reader.fieldnames,(kind,reader.fieldnames)
        yield from reader
def clean(v):
    if v is None or not str(v).strip():return None
    return v
def main():
    with tempfile.TemporaryDirectory() as tmp:
        p=pathlib.Path(tmp)/"source.zip"
        digest=hashlib.sha256()
        with urllib.request.urlopen(URL,timeout=180) as f,p.open("wb") as dst:
            while chunk:=f.read(1024*1024):
                digest.update(chunk);dst.write(chunk)
        with zipfile.ZipFile(p) as z:
            print("Members",z.namelist()[:35],flush=True)
            games={}
            for r in records(z,"gameinfo"):
                gid=r["gid"]
                if not re.fullmatch(r"[A-Za-z0-9]{3}\d{9}",gid):raise ValueError(("game identifier",gid))
                if gid in games:raise ValueError(("duplicate game",gid))
                games[gid]={"game":{k:clean(v) for k,v in r.items()},"batting":[],"pitching":[],"fielding":[],"teamstats":[]}
            assert len(games)>1000,len(games)
            coverage=collections.defaultdict(collections.Counter);stats=collections.Counter();unlinked=collections.Counter();schemas={}
            for kind in ("batting","pitching","fielding","teamstats"):
                cols=None
                for r in records(z,kind):
                    if cols is None:
                        cols=list(r);schemas[kind]=cols
                    gid=r["gid"]
                    if gid not in games:unlinked[kind]+=1;continue
                    if kind!="teamstats" and not r.get("id"):raise ValueError(("missing player id",kind,gid))
                    typ=r.get("stattype") or "unspecified"
                    stats[typ]+=1
                    games[gid][kind].append([clean(r.get(k)) for k in cols])
            assert sum(bool(g["batting"]) for g in games.values())>1000
            months=collections.defaultdict(list);types=collections.Counter()
            for gid,g in sorted(games.items()):
                year=int(gid[3:7]);month=gid[3:9]
                c=coverage[year];c["games"]+=1
                c["sourceBoxScoreGames"]+=g["game"].get("box")=="y"
                c["sourcePlayByPlayGames"]+=g["game"].get("pbp")=="y"
                c["gamesWithBatting"]+=bool(g["batting"])
                c["gamesWithPitching"]+=bool(g["pitching"])
                c["gamesWithBattingAndPitching"]+=bool(g["batting"] and g["pitching"])
                c["gamesWithFielding"]+=bool(g["fielding"])
                c["gamesWithTeamStats"]+=bool(g["teamstats"])
                for kind in schemas:c[kind+"Rows"]+=len(g[kind])
                types[str(g["game"].get("gametype"))]+=1
                months[(year,month)].append(g)
            for (year,month),rows in months.items():
                put(pathlib.Path("seasons")/str(year)/(month+".json"),{"year":year,"month":month,"columns":schemas,"games":rows,"attribution":NOTICE})
            for year,c in coverage.items():
                put(pathlib.Path("seasons")/str(year)/"index.json",{"year":year,"months":[[m,len(rs)] for (y,m),rs in months.items() if y==year],"coverage":dict(c)})
            put(pathlib.Path("manifest.json"),{"ecosystem":"MLB","collection":"Negro Leagues","source":"Retrosheet","sourceUrl":URL,"sha256":digest.hexdigest(),"attribution":NOTICE,"years":sorted(coverage),"games":len(games),"gamesWithBattingAndPitching":sum(c["gamesWithBattingAndPitching"] for c in coverage.values()),"sourceBoxScoreGames":sum(c["sourceBoxScoreGames"] for c in coverage.values()),"sourcePlayByPlayGames":sum(c["sourcePlayByPlayGames"] for c in coverage.values()),"coverage":[{"year":y,**c} for y,c in sorted(coverage.items())],"gameTypes":dict(types),"statTypes":dict(stats),"unlinked":dict(unlinked),"sourceColumns":schemas,"policy":"Source game classifications and all stattype observations preserved. Includes exhibitions and all-star games where supplied. Do not include these automatically in recognized major league totals; use separately verified league and counting eligibility. Unknown and estimated values are not interchangeable with official values. Coverage is not complete."})
            print("Negro Leagues",len(games),"games",dict(stats),dict(unlinked),flush=True)
if __name__=="__main__":main()
