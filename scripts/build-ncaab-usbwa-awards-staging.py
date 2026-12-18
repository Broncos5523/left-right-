#!/usr/bin/env python3
"""Stage USBWA men's award history from the official 2026 announcement."""
import hashlib,json,pathlib,re,urllib.request,urllib.robotparser
from html.parser import HTMLParser
URL="https://www.usbwa.com/usbwa/news/2026/03/24/dukes-boozer-earns-2025-26-oscar-robertson-trophy-and-wayman-tisdale-award"
UA="ManCaveSportsBookHistoryAudit/1.0"
OUT=pathlib.Path("ncaab-usbwa-awards-staging")
class Text(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True);self.parts=[];self.hidden=0
    def handle_starttag(self,tag,attrs):
        if tag in ("script","style"):self.hidden+=1
        if tag in ("br","p","div","tr","li","h1","h2","h3","h4"):self.parts.append("\n")
    def handle_endtag(self,tag):
        if tag in ("script","style"):self.hidden=max(0,self.hidden-1)
        if tag in ("p","div","tr","li","h1","h2","h3","h4"):self.parts.append("\n")
    def handle_data(self,data):
        if not self.hidden:self.parts.append(data)
def get(url,limit):
    with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":UA}),timeout=45) as r:raw=r.read(limit+1)
    if len(raw)>limit:raise RuntimeError("Source too large")
    return raw
def parse_section(body,heading,first,last,bench,none_years):
    start=body.index(heading)+len(heading)
    segment=body[start:]
    pattern=r"(?m)^\s*(\d{4})[-–](\d{2}|\d{4})[ \t\u00a0]+([^\n]+)"
    matches=list(re.finditer(pattern,segment))
    seasons={};rows=[];no_award=[]
    for m in matches:
        y=int(m.group(1))+1
        if y<first or y>last:break
        assert int(m.group(2)) in (y,y%100),m.group(0)
        if y in seasons:break
        raw=" ".join(m.group(3).split())
        seasons[y]=raw
        if raw.casefold()=="none selected":
            no_award.append(y);continue
        for entry in raw.split(";"):
            name,school=(s.strip() for s in entry.split(",",1))
            assert name and school,(y,entry)
            rows.append({"year":y,"recipient":name,"school":school})
        if y==first:break
    assert set(seasons)==set(range(first,last+1)),(heading,sorted(set(range(first,last+1))-set(seasons)))
    assert set(no_award)==set(none_years),(heading,no_award)
    for y,names in bench.items():
        assert {r["recipient"] for r in rows if r["year"]==y}==set(names),(heading,y,seasons[y])
    assert len({(r["year"],r["recipient"]) for r in rows})==len(rows)
    return sorted(rows,key=lambda r:(r["year"],r["recipient"])),sorted(no_award)
def main():
    robots=urllib.robotparser.RobotFileParser()
    robots.parse(get("https://www.usbwa.com/robots.txt",500000).decode("utf-8").splitlines())
    if not robots.can_fetch(UA,URL):raise RuntimeError("Source access not permitted by robots policy")
    raw=get(URL,4000000);parser=Text();parser.feed(raw.decode("utf-8"));body="".join(parser.parts)
    body=re.sub(r"[ \t\u00a0]+"," ",body)
    configs=[
      ("usbwa-player","Oscar Robertson Trophy","ALL-TIME USBWA MEN'S PLAYERS OF THE YEAR",1959,2026,{1959:["Oscar Robertson"],1979:["Larry Bird"],1984:["Michael Jordan"],2006:["Adam Morrison","J.J. Redick"],2026:["Cameron Boozer"]},[]),
      ("usbwa-freshman","Wayman Tisdale Award / USBWA freshman award","ALL-TIME USBWA MEN'S FRESHMAN PLAYERS OF THE YEAR",1989,2026,{1989:["Chris Jackson"],2000:["Jason Gardner"],2026:["Cameron Boozer"]},[1995,1996,1997])]
    series=[]
    for key,award,heading,first,last,bench,none in configs:
        rows,no_award=parse_section(body,heading,first,last,bench,none)
        series.append({"id":key,"award":award,"firstYear":first,"lastYear":last,"source":URL,"rows":rows,"noAwardYears":no_award})
    assert len(series[0]["rows"])==69
    assert len(series[1]["rows"])==35
    report={"league":"NCAAB","source":URL,"sourceSha256":hashlib.sha256(raw).hexdigest(),"series":series,"productionPromotionAllowed":False,"policy":"Official factual records only; source names retained, historical award names are series labels, no identity merge. Source lists freshman history from 1988-89 despite narrative describing a later start. Publication rights review required."}
    OUT.mkdir(parents=True,exist_ok=True);(OUT/"awards.json").write_text(json.dumps(report,ensure_ascii=False,separators=(",",":"))+"\n")
    print("NCAAB_USBWA_STAGING",json.dumps({"series":[{"id":s["id"],"rows":len(s["rows"]),"firstYear":s["firstYear"],"lastYear":s["lastYear"],"noAwardYears":s["noAwardYears"]} for s in series],"productionPromotionAllowed":False}),flush=True)
if __name__=="__main__":main()
