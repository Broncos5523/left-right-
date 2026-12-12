#!/usr/bin/env python3
"""Stage men's Wooden Award history; reconcile source typo and verify award organizer."""
import hashlib,json,pathlib,re,importlib.util
from html.parser import HTMLParser
from urllib.parse import urlsplit
from urllib.error import HTTPError
root=pathlib.Path(__file__).parent
def load(name,file):
    spec=importlib.util.spec_from_file_location(name,root/file)
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
u=load("usbwa","build-ncaab-usbwa-awards-staging.py")
t=load("tables","build-ncaab-championship-staging.py")
PRIMARY="https://www.woodenaward.com/winners/?gender=men&tab=john-r-wooden-award-winners"
TABLE="https://coachwooden.com/wooden_award"
OUT=pathlib.Path("ncaab-wooden-awards-staging")
def fetch(url):
    p=urlsplit(url);robots=u.urllib.robotparser.RobotFileParser()
    robots_url=f"{p.scheme}://{p.netloc}/robots.txt"
    try:
        robots.parse(u.get(robots_url,500000).decode("utf-8").splitlines())
    except HTTPError as exc:
        if exc.code not in (404,410):raise
        # RFC 9309: missing robots resource is not an explicit disallow.
        # Fail closed on authentication, rate limits and server errors.
        robots.allow_all=True
        print("WOODEN_ROBOTS_MISSING",robots_url,exc.code,flush=True)
    if not robots.can_fetch(u.UA,url):raise RuntimeError("Robots policy denies source")
    return u.get(url,24000000)
class Anchors(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True);self.current=None;self.links=[]
    def handle_starttag(self,tag,attrs):
        if tag=="a":self.current=[]
    def handle_data(self,data):
        if self.current is not None:self.current.append(data)
    def handle_endtag(self,tag):
        if tag=="a" and self.current is not None:
            self.links.append(" ".join(" ".join(self.current).split()));self.current=None
def main():
    a,b=fetch(PRIMARY),fetch(TABLE)
    p=Anchors();p.feed(a.decode("utf-8"));links=p.links
    q=t.Tables();q.feed(b.decode("utf-8"))
    candidates=[]
    for tab in q.tables:
        rows=[{"year":int(r[0]),"recipient":r[1],"school":r[2]} for r in tab if len(r)==3 and re.fullmatch(r"\d{4}",r[0])]
        if {r["year"] for r in rows} in (set(range(1977,2026)),set(range(1977,2027))) and len(rows)==len({r["year"] for r in rows}):candidates.append(rows)
    assert len(candidates)==1,"Historical men's table ambiguous or absent"
    rows=candidates[0];by={r["year"]:r for r in rows}
    corrections=[]
    def verify_name(name,school=None):
        return any(name.casefold() in x.casefold() and (school is None or school.casefold() in x.casefold()) for x in links)
    if by[2014]["recipient"]=="Craig McDermott":
        assert verify_name("Doug McDermott","Creighton")
        corrections.append({"year":2014,"sourceValue":"Craig McDermott","correctedValue":"Doug McDermott","authority":PRIMARY})
        by[2014]["recipient"]="Doug McDermott"
    assert verify_name("Cameron Boozer","Duke")
    if 2026 not in by:rows.append({"year":2026,"recipient":"Cameron Boozer","school":"Duke","source":PRIMARY})
    else:assert by[2026]["recipient"]=="Cameron Boozer"
    assert len(rows)==50 and {r["year"] for r in rows}==set(range(1977,2027))
    aliases={"Alfonso \"Trey\" Burke":"Trey Burke"}
    for r in rows:
        n=aliases.get(r["recipient"],r["recipient"])
        assert verify_name(n),(r["year"],n)
    by={r["year"]:r for r in rows}
    for y,n in {1977:"Marques Johnson",1984:"Michael Jordan",1989:"Sean Elliott",2014:"Doug McDermott",2024:"Zach Edey",2026:"Cameron Boozer"}.items():
        assert by[y]["recipient"]==n,(y,by[y])
    report={"league":"NCAAB","source":PRIMARY,"secondarySource":TABLE,"sourceHashes":{PRIMARY:hashlib.sha256(a).hexdigest(),TABLE:hashlib.sha256(b).hexdigest()},"series":[{"id":"wooden-player","award":"John R. Wooden Award","firstYear":1977,"lastYear":2026,"rows":sorted(rows,key=lambda r:r["year"])}],"corrections":corrections,"productionPromotionAllowed":False,"policy":"Factual winners only. Cross-check names against award organizer; no class labels or automatic identity merges. Publication rights review required."}
    OUT.mkdir(parents=True,exist_ok=True);(OUT/"awards.json").write_text(json.dumps(report,ensure_ascii=False,separators=(",",":"))+"\n")
    print("NCAAB_WOODEN_STAGING",json.dumps({"rows":len(rows),"firstYear":1977,"lastYear":2026,"corrections":corrections,"productionPromotionAllowed":False}),flush=True)
if __name__=="__main__":main()
