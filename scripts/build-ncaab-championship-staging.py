#!/usr/bin/env python3
"""Stage factual NCAA DI men's title game results; never infer unlisted champions."""
import collections,hashlib,json,pathlib,re,urllib.request,urllib.robotparser
from html.parser import HTMLParser
URL="https://www.ncaa.com/history/basketball-men/d1"
UA="ManCaveSportsBookHistoryAudit/1.0"
OUT=pathlib.Path("ncaab-championship-staging")
class Tables(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True);self.tables=[];self.table=None;self.row=None;self.cell=None
    def handle_starttag(self,tag,attrs):
        if tag=="table":self.table=[]
        elif tag=="tr" and self.table is not None:self.row=[]
        elif tag in ("td","th") and self.row is not None:self.cell=[]
    def handle_data(self,s):
        if self.cell is not None:self.cell.append(s)
    def handle_endtag(self,tag):
        if tag in ("td","th") and self.cell is not None:
            self.row.append(" ".join("".join(self.cell).split()));self.cell=None
        elif tag=="tr" and self.row is not None:
            self.table.append(self.row);self.row=None
        elif tag=="table" and self.table is not None:
            self.tables.append(self.table);self.table=None
def acquire():
    # Honor robots policy; stop on denial. No alternate host or bypass.
    robots=urllib.robotparser.RobotFileParser()
    robots.set_url("https://www.ncaa.com/robots.txt");robots.read()
    if robots.errcode if hasattr(robots,"errcode") else False:raise RuntimeError("Robots policy unavailable")
    if not robots.can_fetch(UA,URL):raise RuntimeError("Source access not permitted by robots policy")
    with urllib.request.urlopen(urllib.request.Request(URL,headers={"User-Agent":UA}),timeout=45) as r:
        raw=r.read(4000001)
    assert len(raw)<=4000000
    return raw
def parse(raw):
    parser=Tables();parser.feed(raw.decode("utf-8"))
    tables=[t for t in parser.tables if any(len(row)>=6 and row[0].strip()=="1939" for row in t)]
    assert len(tables)==1,"Championship table missing or ambiguous"
    results={}
    for row in tables[0]:
        if len(row)<6 or not re.fullmatch(r"\d{4}",row[0]):continue
        y=int(row[0]);assert y not in results
        if y==2020:
            assert "cancel" in row[1].lower()
            results[y]={"year":y,"status":"canceled","officialChampion":None};continue
        assert 1939<=y<=2026,(y,row)
        winner=re.fullmatch(r"(.+?)\s*\((\d+)-(\d+)\)\s*(\*)?",row[1])
        score=re.fullmatch(r"(\d+)\s*[-–]\s*(\d+)(?:\s*\(([^)]+)\))?",row[3])
        assert winner and score and all(row[i] not in ("","--") for i in (2,4,5)),(y,row)
        name,w,l,asterisk=winner.groups();pf,pa=map(int,score.groups()[:2])
        assert pf>pa and (y==2013 or not asterisk)
        status="vacated" if y==2013 else "recognized"
        results[y]={"year":y,"status":status,"onCourtWinner":name,"officialChampion":name if status=="recognized" else None,"runnerUp":row[4],"winnerScore":pf,"runnerUpScore":pa,"overtime":score.group(3),"coach":row[2],"winnerSeasonWins":int(w),"winnerSeasonLosses":int(l),"site":row[5]}
    assert set(results)==set(range(1939,2027)),sorted(set(range(1939,2027))-set(results))
    assert results[2013]["onCourtWinner"]=="Louisville" and results[2013]["officialChampion"] is None
    assert results[2020]["status"]=="canceled"
    assert results[1939]["onCourtWinner"]=="Oregon"
    assert results[2026]["onCourtWinner"]=="Michigan" and results[2026]["winnerScore"]==69 and results[2026]["runnerUpScore"]==63
    return [results[y] for y in sorted(results)]
def main():
    raw=acquire();rows=parse(raw);status=collections.Counter(r["status"] for r in rows)
    assert status=={"recognized":86,"vacated":1,"canceled":1}
    schools=collections.defaultdict(lambda:{"recognizedTitles":[],"runnerUpYears":[],"vacatedWins":[]})
    for r in rows:
        if r["status"]=="canceled":continue
        winner=r["onCourtWinner"];runner=r["runnerUp"]
        schools[winner]["recognizedTitles" if r["status"]=="recognized" else "vacatedWins"].append(r["year"])
        schools[runner]["runnerUpYears"].append(r["year"])
    school_records=[{"sourceSchoolName":name,**v,"recognizedTitleCount":len(v["recognizedTitles"])} for name,v in schools.items()]
    school_records.sort(key=lambda v:(-v["recognizedTitleCount"],v["sourceSchoolName"]))
    assert sum(r["recognizedTitleCount"] for r in school_records)==86
    assert sum(len(r["runnerUpYears"]) for r in school_records)==87
    assert sum(len(r["vacatedWins"]) for r in school_records)==1
    # Source names are deliberately not merged into ESPN IDs by guessed aliases.
    # Factual fields only; no copied articles, videos or source HTML retained.
    report={"league":"NCAAB","scope":"NCAA Division I men's tournament championship game","firstYear":1939,"lastYear":2026,"counts":dict(status),"source":URL,"sourceSha256":hashlib.sha256(raw).hexdigest(),"productionPromotionAllowed":False,"policy":"Preserve on-court result and official title status separately; vacated title not awarded to runner-up. 2020 canceled. No pre-NCAA, NIT, conference or other championships claimed. Awards not included. Source use and publication review required.","rows":rows,"schoolRecords":school_records,"schoolIdentityPolicy":"Exact NCAA source labels; historical aliases not automatically merged."}
    OUT.mkdir(parents=True,exist_ok=True);(OUT/"championships.json").write_text(json.dumps(report,ensure_ascii=False,separators=(",",":"))+"\n")
    print("NCAAB_CHAMPIONSHIP_STAGING",json.dumps({k:v for k,v in report.items() if k not in ("rows","schoolRecords")},sort_keys=True),flush=True)
if __name__=="__main__":main()
