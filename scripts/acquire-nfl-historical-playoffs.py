#!/usr/bin/env python3
"""Single-pass historical playoff numeric-fact staging. No production writes."""
import argparse, collections, datetime, hashlib, json, re, time
from pathlib import Path
from urllib.parse import urljoin, urlparse
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from urllib.robotparser import RobotFileParser
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / "historical-data/nfl-gamebook"
HOST = "https://www.profootballarchives.com"
UA = "MCSB-Historical-Research/1.0"
LAST = 0
STOP = False
ROBOTS = None
# Keep names era-specific, while matching the archive's franchise codes.
CODES = {
"Arizona Cardinals":"ARI","Phoenix Cardinals":"ARI","St. Louis Cardinals":"ARI","Chicago Cardinals":"ARI",
"Atlanta Falcons":"ATL","Baltimore Ravens":"BAL","Baltimore Colts":"IND BCL BAL","Indianapolis Colts":"IND",
"Buffalo Bills":"BUF BBA","Carolina Panthers":"CAR","Chicago Bears":"CHI","Cincinnati Bengals":"CIN",
"Cleveland Browns":"CLE","Cleveland Rams":"LAR LA STL","Dallas Cowboys":"DAL","Denver Broncos":"DEN",
"Detroit Lions":"DET","Green Bay Packers":"GB","Houston Oilers":"TEN HOU","Tennessee Oilers":"TEN",
"Jacksonville Jaguars":"JAX JAC","Kansas City Chiefs":"KC","Dallas Texans":"KC DTX",
"Oakland Raiders":"OAK LV","Los Angeles Raiders":"OAK LV","Los Angeles Rams":"LAR LA STL",
"St. Louis Rams":"LAR LA STL","Miami Dolphins":"MIA","Minnesota Vikings":"MIN",
"Boston Patriots":"NE","New England Patriots":"NE","New Orleans Saints":"NO",
"New York Giants":"NYG","New York Jets":"NYJ","New York Titans":"NYJ","Philadelphia Eagles":"PHI",
"Pittsburgh Steelers":"PIT","Pittsburgh Pirates":"PIT","San Diego Chargers":"SD LAC",
"Los Angeles Chargers":"SD LAC","San Francisco 49ers":"SF","Seattle Seahawks":"SEA",
"Tampa Bay Buccaneers":"TB","Washington Redskins":"WAS WSH","Boston Redskins":"WAS WSH",
"Brooklyn Dodgers":"BDA BKN","Brooklyn Tigers":"BKN","New York Yankees":"NAA NYY",
"Los Angeles Dons":"LAD","Chicago Rockets":"CRA CHR","Chicago Hornets":"CRA CHR",
"Buffalo Bisons":"BBA","Boston Yanks":"BOS BYA","New York Bulldogs":"NYB",
"Portsmouth Spartans":"DET","Frankford Yellow Jackets":"FRA","Pottsville Maroons":"POT",
"Akron Pros":"AKR","Chicago Staleys":"CHI","Decatur Staleys":"CHI"}
# Only fields with known meanings in the identified table are captured.
FIELDS = {
"RUSHING":{"ATT":"carries","YDS":"rushing_yards","LG":"rushing_long","TD":"rushing_tds"},
"PASSING":{"ATT":"attempts","COM":"completions","INT":"passing_interceptions","YDS":"passing_yards","LG":"passing_long","TD":"passing_tds","TS":"sacks_taken","YL":"sack_yards_lost","RTG":"passer_rating"},
"RECEIVING":{"NO":"receptions","YDS":"receiving_yards","LG":"receiving_long","TD":"receiving_tds"},
"INTERCEPTIONS":{"NO":"defensive_interceptions","YDS":"interception_return_yards","LG":"interception_return_long","TD":"interception_return_tds"},
"PUNTING":{"NO":"punts","YDS":"punting_yards","LG":"punting_long","TB":"punting_touchbacks","I20":"punts_inside_20","BL":"punts_blocked"},
"PUNT RETURNS":{"NO":"punt_returns","FC":"punt_return_fair_catches","YDS":"punt_return_yards","LG":"punt_return_long","TD":"punt_return_tds"},
"KICKOFFS":{"NO":"kickoffs","YDS":"kickoff_yards","TB":"kickoff_touchbacks"},
"KICKOFF RETURNS":{"NO":"kickoff_returns","FC":"kickoff_return_fair_catches","YDS":"kickoff_return_yards","LG":"kickoff_return_long","TD":"kickoff_return_tds"},
"SACKS":{"NO":"defensive_sacks","YDS":"defensive_sack_yards"},
}
ADDITIVE = {"carries","rushing_yards","rushing_tds","attempts","completions","passing_interceptions","passing_yards","passing_tds","sacks_taken","sack_yards_lost","receptions","receiving_yards","receiving_tds","defensive_interceptions","interception_return_yards","interception_return_tds","punts","punting_yards","punting_touchbacks","punts_inside_20","punt_returns","punt_return_yards","punt_return_tds","kickoffs","kickoff_yards","kickoff_touchbacks","kickoff_returns","kickoff_return_yards","kickoff_return_tds","defensive_sacks","defensive_sack_yards"}
def norm(v): return " ".join(v.split())
def fetch(url, robots=False):
    global LAST,STOP
    if STOP: raise RuntimeError("source_access_stopped")
    p=urlparse(url)
    if p.scheme!="https" or p.hostname not in ("www.profootballarchives.com","profootballarchives.com"):
        raise ValueError("unexpected_source_host")
    if not robots and (ROBOTS is None or not ROBOTS.can_fetch(UA,url)):
        raise PermissionError("robots_not_permitted")
    time.sleep(max(0,2.5-(time.monotonic()-LAST)))
    LAST=time.monotonic()
    try:
        with urlopen(Request(url,headers={"User-Agent":UA}),timeout=15) as r:
            if urlparse(r.geturl()).hostname not in ("www.profootballarchives.com","profootballarchives.com"):
                raise ValueError("unexpected_redirect")
            b=r.read(4*1024*1024+1)
            if len(b)>4*1024*1024: raise ValueError("response_too_large")
            return b
    except HTTPError as e:
        if e.code in (401,403,429,503): STOP=True
        raise
def init_robots():
    global ROBOTS
    try: raw=fetch(HOST+"/robots.txt",True).decode("utf-8",errors="replace")
    except HTTPError as e:
        if e.code!=404: raise
        raw="User-agent: *\nDisallow:"
    ROBOTS=RobotFileParser()
    ROBOTS.parse(raw.splitlines())
    if not ROBOTS.can_fetch(UA,HOST+"/boxscores.html"): raise PermissionError("source_disallows_access")
def cells(tr):
    return tr.find_all(["td","th"],recursive=False)
def texts(tr):
    return [norm(c.get_text(" ",strip=True)) for c in cells(tr)]
def dateval(s):
    for f in ("%m/%d/%Y","%B %d, %Y","%b %d, %Y"):
        try: return datetime.datetime.strptime(s,f).date().isoformat()
        except ValueError: pass
    return None
def number(v):
    s=v.strip().replace(",","")
    if re.fullmatch(r"-?\d+(?:\.\d+)?[tT]?",s):
        n=float(s.rstrip("tT")); return int(n) if n.is_integer() else n
    return None
def team_matches(name,code):
    return code in CODES.get(name,"").split()
def match_index(row,g):
    if row["date"]!=g["date"]:return False
    a,b=row["visitor"],row["home"]; x,y=row["visitor_score"],row["home_score"]
    return ((team_matches(a,g["team1"]) and team_matches(b,g["team2"]) and (x,y)==(g["score1"],g["score2"])) or
            (team_matches(b,g["team1"]) and team_matches(a,g["team2"]) and (y,x)==(g["score1"],g["score2"])))
def index_rows(html,url):
    soup=BeautifulSoup(html,"html.parser"); rows=[]; label=None
    for tr in soup.find_all("tr"):
        cs=cells(tr); v=texts(tr)
        if len(v)<5:
            if len(v)==1 and re.search(r"playoff|championship|super bowl|tiebreak",v[0],re.I): label=v[0]
            continue
        d=dateval(v[0]); x=number(v[2]);y=number(v[4])
        if not d or x is None or y is None: continue
        a=cs[0].find("a",href=True)
        href=urljoin(url,a["href"]) if a else None
        if href and not re.search(r"/nflboxscores[12]/",urlparse(href).path):href=None
        rows.append({"date":d,"visitor":v[1],"visitor_score":x,"home":v[3],"home_score":y,"url":href,"source_round":label,"ordinal":len(rows)+1})
    # Infer only an evidenced same-season public filename pattern, validated by
    # every observed numeric date-link ordinal. Never use it after denied access.
    patterns=collections.Counter()
    for r in rows:
        if r["url"]:
            m=re.fullmatch(r"(https://[^/]+/nflboxscores[12]/\d{4}(?:nfl|afl|aafc))(\d+)(\.html)",r["url"],re.I)
            if m:patterns[(m[1],len(m[2]),m[3],int(m[2])-r["ordinal"])]+=1
    if len(patterns)==1:
        (prefix,width,suffix,offset),n=patterns.most_common(1)[0]
        if n>=3:
            for r in rows:
                if not r["url"]:
                    r["url"]=prefix+str(r["ordinal"]+offset).zfill(width)+suffix
                    r["url_method"]="verified_index_filename_pattern"
    return rows
def parse_box(html,g,index):
    soup=BeautifulSoup(html,"html.parser")
    page=norm(soup.get_text(" ",strip=True))
    d=datetime.date.fromisoformat(g["date"])
    date_label=d.strftime("%B")+" "+str(d.day)+", "+str(d.year)
    if not re.search(r"Date:\s*"+re.escape(date_label),page,re.I):raise ValueError("box_date_mismatch")
    a,b=index["visitor"],index["home"]
    if a+" at "+b not in page and b+" at "+a not in page:raise ValueError("box_matchup_mismatch")
    rows=[texts(tr) for tr in soup.find_all("tr")]
    # Validate printed final scores independently of the season index.
    score_rows=[]
    for i,r in enumerate(rows):
        if r and r[0].lower()=="score by quarters" and "Final" in r:
            j=r.index("Final")
            for rr in rows[i+1:i+5]:
                if len(rr)>j and number(rr[j]) is not None:
                    score_rows.append((rr[0],number(rr[j])))
                if len(score_rows)==2:break
            break
    if len(score_rows)!=2 or sorted(v for _,v in score_rows)!=sorted([g["score1"],g["score2"]]):
        raise ValueError("printed_final_score_mismatch")
    # Verify the score association using source codes where unambiguous.
    sm=dict(score_rows)
    if g["team1"] in sm and sm[g["team1"]]!=g["score1"]:raise ValueError("team_score_mismatch")
    if g["team2"] in sm and sm[g["team2"]]!=g["score2"]:raise ValueError("team_score_mismatch")
    names={a:g["team1"] if team_matches(a,g["team1"]) else g["team2"],
           b:g["team1"] if team_matches(b,g["team1"]) else g["team2"]}
    if len(set(names.values()))!=2:raise ValueError("team_ambiguity")
    players={};totals={};conflicts=[];section=None;columns=[];team=None
    for v in rows:
        if not v:continue
        first=v[0]
        if first in FIELDS and len(v)>1:
            section=first;columns=v[1:];team=None;continue
        if first in ("TEAM STATS","LINEUPS","SCORING","FUMBLES","TACKLES","KICKING","FIELD GOALS","EXTRA POINTS","DEFENSIVE STATS"):
            section=None;team=None;continue
        if section is None:continue
        if first in names and all(not x for x in v[1:]):
            team=names[first];continue
        if not team or len(v)<2:continue
        vals=v[1:]
        # Receiving rows occasionally contain a blank spacer cell.
        if len(vals)==len(columns)+1 and not vals[0]:vals=vals[1:]
        if len(vals)!=len(columns):continue
        stat={FIELDS[section][k]:n for k,x in zip(columns,vals) if k in FIELDS[section] and (n:=number(x)) is not None}
        if not stat:continue
        if first=="Team Totals":
            target=totals.setdefault(team,{})
        else:
            if not re.search(r"[A-Za-z]",first) or first.upper()==first:continue
            target=players.setdefault((team,first),{"team":team,"sourcePlayerLabel":first,"canonicalPlayerId":None,"stats":{}})["stats"]
        for k,n in stat.items():
            if k in target and target[k]!=n:
                conflicts.append({"team":team,"label":first,"metric":k,"values":[target[k],n]})
            else:target[k]=n
    ps=list(players.values())
    if not ps:raise ValueError("no_recognized_player_rows")
    checks=[]
    for t,stats in totals.items():
        for k,n in stats.items():
            if k not in ADDITIVE:continue
            observed=[p["stats"][k] for p in ps if p["team"]==t and k in p["stats"]]
            if not observed:continue
            actual=sum(observed)
            checks.append({"team":t,"metric":k,"printed":n,"row_sum":actual,"match":abs(n-actual)<.0001})
    return {"gameId":g["id"],"season":g["season"],"date":g["date"],"phase":"POST",
            "sourceUrl":index["url"],"sourceRound":index["source_round"],"sourceLinkMethod":index.get("url_method","index_link"),
            "sourceSha256":hashlib.sha256(html).hexdigest(),"players":ps,
            "teams":[{"team":t,"stats":v} for t,v in totals.items()],"checks":checks,"conflicts":conflicts,
            "officialRecordEligible":False,"productionIntegrated":False}
def main():
    ap=argparse.ArgumentParser();ap.add_argument("--coverage",type=Path,required=True);ap.add_argument("--output",type=Path,required=True);args=ap.parse_args()
    coverage=json.loads(args.coverage.read_text())
    historical=[r for r in coverage["games"] if r["game"]["season"]<1999]
    missing=[r["game"] for r in historical if r["coverage_status"]=="no_player_box_in_index"]
    byyear=collections.defaultdict(list)
    for g in missing:byyear[g["season"]].append(g)
    accepted=[];unresolved=[];index_issues=[]
    # Existing partial and modern games remain included in the overall coverage
    # report but are not fetched again in this acquisition pass.
    try:init_robots()
    except Exception as e:index_issues.append({"source":"robots","reason":str(e)[:160]})
    if ROBOTS is None:
        unresolved=[{"gameId":g["id"],"reason":"source_permission_or_access_unverified"} for g in missing]
    else:
        for year,gs in sorted(byyear.items()):
            indexes=[]
            for league in (["nfl","aafc"] if 1946<=year<=1949 else ["nfl","afl"] if 1960<=year<=1969 else ["nfl"]):
                url=HOST+f"/{year}{league}-boxscores.html"
                try:indexes.extend(index_rows(fetch(url),url))
                except Exception as e:index_issues.append({"season":year,"league":league,"reason":str(e)[:160]})
            for g in gs:
                candidates=[r for r in indexes if match_index(r,g)]
                linked={r["url"]:r for r in candidates if r["url"]}
                if len(linked)!=1:
                    unresolved.append({"gameId":g["id"],"reason":"no_unique_source_link","matching_index_rows":len(candidates)})
                    continue
                r=next(iter(linked.values()))
                try:accepted.append(parse_box(fetch(r["url"]),g,r))
                except Exception as e:unresolved.append({"gameId":g["id"],"sourceUrl":r["url"],"reason":str(e)[:160]})
            print(f"{year}: {len(gs)} targets; cumulative accepted={len(accepted)} unresolved={len(unresolved)}",flush=True)
    assert len(accepted)+len(unresolved)==len(missing)
    counts={"archived_playoff_games":coverage["counts"]["catalog_playoff_games"],"historical_targets":len(missing),
            "new_games_with_candidate_player_rows":len(accepted),"unresolved_targets":len(unresolved),
            "player_rows":sum(len(g["players"]) for g in accepted),
            "player_numeric_cells":sum(len(p["stats"]) for g in accepted for p in g["players"]),
            "team_numeric_cells":sum(len(t["stats"]) for g in accepted for t in g["teams"]),
            "arithmetic_checks_passed":sum(c["match"] for g in accepted for c in g["checks"]),
            "arithmetic_checks_failed":sum(not c["match"] for g in accepted for c in g["checks"]),
            "complete_boxes_certified":0,"production_writes":0}
    out={"schema":"mcsb.nfl.bulk-historical-playoff-candidates.v1","status":"private_review_artifact_not_production",
         "notes":["Only selected numeric facts and source identifiers; no source HTML retained. Existing source rights and canonical player identities require review before publication. Access restrictions stop the source. Missing values are not zero. No guarantee of exhaustive historical coverage or independent authentication."],
         "counts":counts,"games":accepted,"unresolved":unresolved,"index_issues":index_issues}
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_text(json.dumps(out,indent=2)+"\n")
    print(json.dumps(counts,indent=2))
if __name__=="__main__":main()
