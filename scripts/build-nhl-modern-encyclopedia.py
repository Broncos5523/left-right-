#!/usr/bin/env python3
"""Import noncommercial MoneyPuck season-summary data. No automatic legacy merge."""
import collections,csv,io,json,math,pathlib,urllib.request
ROOT=pathlib.Path("historical-data/nhl-modern")
BASE="https://moneypuck.com/moneypuck/playerData/seasonSummary/"
FIELDS={
"skaters":["games_played","icetime","I_F_goals","I_F_primaryAssists","I_F_secondaryAssists","I_F_points","I_F_shotsOnGoal","I_F_penalityMinutes","I_F_hits","I_F_xGoals","I_F_blockedShotAttempts"],
"goalies":["games_played","icetime","goals","ongoal","xGoals"],
"teams":["games_played","iceTime","goalsFor","goalsAgainst","shotsOnGoalFor","shotsOnGoalAgainst","xGoalsFor","xGoalsAgainst"]}
REQUIRED={"skaters":["games_played","I_F_goals","I_F_points"],"goalies":["games_played","goals","ongoal"],"teams":["games_played","goalsFor","goalsAgainst"]}
def read(url):
    with urllib.request.urlopen(url,timeout=60) as f:
        return list(csv.DictReader(io.StringIO(f.read().decode("utf-8-sig"))))
def num(v):
    if v in ("",None):return None
    n=float(v)
    if not math.isfinite(n):raise ValueError("Nonfinite number")
    return int(n) if n.is_integer() else n
def save(path,data):
    p=ROOT/path;p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(data,ensure_ascii=False,allow_nan=False,separators=(",",":"))+"\n")
def main():
    summary=[];checks={}
    for year in range(2018,2027):
        for phase in ("regular","playoffs"):
            if year==2026 and phase=="playoffs":continue
            for kind,fields in FIELDS.items():
                url=f"{BASE}{year}/{phase}/{kind}.csv"
                src=read(url)
                if not src:raise ValueError(("empty",url))
                missing=set(REQUIRED[kind])-src[0].keys()
                if missing:raise ValueError(("missing fields",url,missing))
                rows=[];seen=set()
                for r in src:
                    if r.get("situation")!="all":continue
                    if r.get("season") and int(r["season"])!=year:raise ValueError(("year mismatch",url))
                    ident=r.get("playerId") if kind!="teams" else r.get("team") or r.get("name")
                    if not ident:raise ValueError(("no id",url))
                    if ident in seen:raise ValueError(("duplicate all-situations identity",url,ident))
                    seen.add(ident)
                    stats={k:num(r.get(k)) for k in fields}
                    rows.append({"id":ident,"name":r.get("name") or ident,"team":r.get("team"),"stats":stats})
                if not rows:raise ValueError(("no all situations",url))
                if kind=="skaters" and phase=="regular" and year==2023:
                    p=next(r for r in rows if r["id"]=="8478402")
                    checks["McDavid_2023_points"]=p["stats"]["I_F_points"]
                if kind=="skaters" and phase=="regular" and year==2024:
                    p=next(r for r in rows if r["id"]=="8471214")
                    checks["Ovechkin_2024_goals"]=p["stats"]["I_F_goals"]
                path=f"{year}/{phase}/{kind}.json"
                save(path,{"source":"MoneyPuck.com","sourceUrl":url,"seasonStart":year,"phase":phase,"partial":year==2026,"rows":rows})
                summary.append({"path":path,"rows":len(rows),"availableFields":[k for k in fields if any(r["stats"][k] is not None for r in rows)]})
    assert checks=={"McDavid_2023_points":132,"Ovechkin_2024_goals":44},checks
    save("manifest.json",{"league":"NHL","source":"MoneyPuck.com","terms":"https://moneypuck.com/data.htm","attribution":"Data: MoneyPuck.com. Noncommercial use only; credit required wherever displayed.","coverage":"2018–19 through 2025–26 completed seasons; 2026–27 regular season snapshot is partial.","seasonConvention":"start year","files":summary,"checks":checks,"limitations":"Not merged with legacy IDs. Goalie wins, shutouts and team standings are not provided by this importer. MoneyPuck definitions may differ from official totals. No claim of complete NHL career coverage."})
    print("Imported",len(summary),"season tables; checks",checks)
if __name__=="__main__":main()
