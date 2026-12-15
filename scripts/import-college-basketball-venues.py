"""Import public factual arena data; fail closed on 2026–27 membership discrepancies."""
import collections, json, re, pathlib, urllib.request
from bs4 import BeautifulSoup
SOURCE="https://en.wikipedia.org/wiki/List_of_NCAA_Division_I_basketball_arenas"
EXPECTED={"ACC":18,"America East":9,"American":13,"ASUN":8,"Atlantic 10":14,"Big 12":16,"Big East":11,"Big Sky":11,"Big South":9,"Big Ten":18,"Big West":12,"CAA":13,"CUSA":10,"Horizon":12,"Ivy":8,"MAC":12,"MEAC":8,"Metro":13,"Missouri Valley":11,"Mountain West":10,"NEC":9,"Ohio Valley":9,"Pac-12":9,"Patriot":10,"SEC":16,"Southern":11,"Southland":12,"Summit":8,"Sun Belt":14,"SWAC":12,"UAC":9,"West Coast":10}
ALIASES={"the american":"American","american athletic":"American","american conference":"American","a-10":"Atlantic 10","a10":"Atlantic 10","atlantic 10":"Atlantic 10","atlantic sun":"ASUN","ivy league":"Ivy","maac":"Metro","wac":"UAC","united athletic":"UAC","west coast conference":"West Coast","wcc":"West Coast","mvc":"Missouri Valley","mw":"Mountain West","mwc":"Mountain West","ovc":"Ohio Valley","socon":"Southern","patriot league":"Patriot","summit league":"Summit","conference usa":"CUSA","horizon league":"Horizon"}
def clean(s): return re.sub(r"\s+"," ",s).strip()
def norm(s): return clean(s).casefold()
def conf(s):
    s=re.sub(r"\s*\([^)]*\bin 20\d{2}[^)]*\)","",s).strip()
    return ALIASES.get(norm(s),next((k for k in EXPECTED if norm(k)==norm(s)),s))
def read_table(table):
    pending={}
    for tr in table.find_all("tr"):
        cells=tr.find_all(["th","td"],recursive=False)
        if not cells: continue
        values={}; new={}; col=0
        def advance():
            nonlocal col
            while col in pending:
                v,left=pending[col];values[col]=v
                if left>1:new[col]=(v,left-1)
                col+=1
        advance()
        for cell in cells:
            for sup in cell.select("sup, .reference, .sortkey"):sup.decompose()
            v=clean(cell.get_text(" ",strip=True))
            for _ in range(int(cell.get("colspan",1))):
                advance();values[col]=v
                n=int(cell.get("rowspan",1))
                if n>1:new[col]=(v,n-1)
                col+=1
        advance();pending=new
        yield [values.get(i,"") for i in range(max(values,default=-1)+1)]
def parse(html):
    soup=BeautifulSoup(html,"html.parser")
    current=None
    for t in soup.find_all("table"):
        rows=list(read_table(t))
        for idx,row in enumerate(rows[:5]):
            names=[norm(x) for x in row]
            if all(x in names for x in ("arena","team","conference","city","state")):
                current=(rows[idx+1:],{x:names.index(x) for x in ("arena","team","conference","city","state")});break
        if current:break
    if current is None:raise ValueError("Current arenas table missing")
    rows,ix=current
    entries={}
    for row in rows:
        if len(row)<=max(ix.values()):continue
        values={k:row[i] for k,i in ix.items()}
        school=values["team"].strip(" []")
        if re.search(r"\b(?:women|women's|female)\b",school,re.I) and not re.search(r"\b(?:men|men's)\b",school,re.I):continue
        school=re.sub(r"\s*\(?\bmen(?:'s)?\b\)?\s*$","",school,flags=re.I).strip()
        school=re.sub(r"\s*\(?men and women\)?\s*$","",school,flags=re.I).strip()
        conference=conf(values["conference"])
        if not school or not values["arena"] or conference not in EXPECTED:continue
        key=(conference,school.casefold())
        venue={"venue":values["arena"],"city":values["city"],"state":values["state"]}
        if key not in entries:entries[key]={"school":school,"conference":conference,"venues":[]}
        if venue not in entries[key]["venues"]:entries[key]["venues"].append(venue)
    return list(entries.values())
req=urllib.request.Request(SOURCE,headers={"User-Agent":"ManCaveSportsBookVenueResearch/1.0 (https://github.com/Broncos5523/left-right-; factual arena inventory)"})
with urllib.request.urlopen(req,timeout=40) as r:html=r.read()
schools=parse(html)
counts=dict(collections.Counter(x["conference"] for x in schools))
out=pathlib.Path("venue-research-output");out.mkdir(exist_ok=True)
report={"season":"2026–27","source":SOURCE,"expectedCounts":EXPECTED,"observedCounts":counts,"schools":schools,"status":"validated" if counts==EXPECTED else "membership reconciliation required"}
(out/"inventory.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf8")
print("INVENTORY "+json.dumps({"schools":len(schools),"expected":365,"observedCounts":counts,"mismatches":{k:{"expected":v,"actual":counts.get(k,0)} for k,v in EXPECTED.items() if counts.get(k,0)!=v}}))
if counts!=EXPECTED:raise SystemExit("Conference counts differ; do not silently drop or invent schools")
