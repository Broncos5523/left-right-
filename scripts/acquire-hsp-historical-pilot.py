#!/usr/bin/env python3
"""Bounded Hockey Summary Project acquisition pilot; no bulk game-page crawl."""
import hashlib,json,pathlib,re,time,urllib.parse,urllib.request
from bs4 import BeautifulSoup
OUT=pathlib.Path("hsp-historical-pilot")
BASE="https://www.flyershistory.com"
INVENTORY=BASE+"/cgi-bin/hsp-inventory.cgi"
GAMES=BASE+"/cgi-bin/hspgames.cgi"
NOTICE=("The information used herein was obtained free of charge from and is copyrighted by The Hockey Summary Project. "
        "For more information about the Hockey Summary Project please visit: http://hsp.flyershistory.com or http://sports.groups.yahoo.com/group/hockey_summary_project/")
def fetch(url,label,params=None):
    req=urllib.request.Request(url,data=params,headers={"User-Agent":"Man Cave Sports Book historical research pilot (one season; no bulk crawl)"})
    with urllib.request.urlopen(req,timeout=45) as r:
        raw=r.read(2_000_001)
        assert len(raw)<=2_000_000
        final=r.geturl()
        assert urllib.parse.urlparse(final).hostname in ("www.flyershistory.com","flyershistory.com","hsp.flyershistory.com")
        charset=r.headers.get_content_charset() or "latin-1"
    (OUT/(label+".html")).write_bytes(raw)
    time.sleep(2)
    return BeautifulSoup(raw.decode(charset,errors="replace"),"html.parser"),{"url":final,"sha256":hashlib.sha256(raw).hexdigest(),"bytes":len(raw)}
def write(name,obj):
    (OUT/name).write_text(json.dumps(obj,indent=2,ensure_ascii=False)+"\n")
def rows(soup):
    return [[" ".join(c.stripped_strings) for c in tr.find_all(["td","th"],recursive=False)] for tr in soup.find_all("tr")]
def main():
    OUT.mkdir(exist_ok=True)
    inventory,meta=fetch(INVENTORY,"inventory")
    coverage=[]
    for r in rows(inventory):
        if len(r)>=3 and re.fullmatch(r"\d{4}-\d{2}",r[0]) and r[1].isdigit():
            coverage.append({"season":r[0],"regularSeasonGames":int(r[1]),"summariesReported":int(r[2]) if r[2].isdigit() else None,"sourceNotes":r[3] if len(r)>3 else ""})
    assert len(coverage)>80 and len({r["season"] for r in coverage})==len(coverage)
    assert any(r["season"]=="1917-18" and r["regularSeasonGames"]==36 and r["summariesReported"]==36 for r in coverage)
    old=[r for r in coverage if int(r["season"][:4])<2009]
    report={"attribution":NOTICE,"terms":"https://hsp.flyershistory.com/","sourceInventory":meta,"seasons":coverage,"pre2009RegularSeasonGamesReported":sum(r["regularSeasonGames"] for r in old),"pre2009SummariesReported":sum(r["summariesReported"] or 0 for r in old),"unreportedSummarySeasons":sum(r["summariesReported"] is None for r in old),"status":"source inventory only; counts not imported games","pilot":{}}
    write("inventory.json",report)
    print(json.dumps({k:v for k,v in report.items() if k!="seasons"},sort_keys=True),flush=True)
    soup,meta=fetch(GAMES,"game-search-form")
    forms=[]
    for form in soup.find_all("form"):
        selects=[]
        for sel in form.find_all("select"):
            opts=[{"value":o.get("value",o.get_text(strip=True)),"label":" ".join(o.stripped_strings)} for o in sel.find_all("option")]
            selects.append({"name":sel.get("name"),"options":opts})
        forms.append({"action":form.get("action"),"method":form.get("method","get").lower(),"selects":selects})
    write("forms.json",{"source":meta,"forms":forms})
    print("FORMS",json.dumps([{"action":f["action"],"method":f["method"],"selects":[{"name":s["name"],"count":len(s["options"]),"first":s["options"][:8],"early":[o for o in s["options"] if "1917" in o["label"]]} for s in f["selects"]]} for f in forms]),flush=True)
    # Only submit a public form with an explicit earliest-season option and
    # an explicit all-team option. Otherwise preserve form for manual review.
    for form in soup.find_all("form"):
        selects=form.find_all("select")
        if len(selects)!=2:continue
        y=[(s,o) for s in selects for o in s.find_all("option") if re.fullmatch(r"1917\s*[-–/]\s*(?:18|1918)",o.get_text(strip=True))]
        if len(y)!=1:continue
        ys,yo=y[0];ts=next(s for s in selects if s is not ys)
        allopts=[o for o in ts.find_all("option") if re.fullmatch(r"all(?:\s+(?:teams|games))?",o.get_text(strip=True),re.I)]
        if len(allopts)!=1:continue
        if not ys.get("name") or not ts.get("name"):continue
        params={ys["name"]:yo.get("value",yo.get_text(strip=True)),ts["name"]:allopts[0].get("value",allopts[0].get_text(strip=True))}
        for hidden in form.find_all("input",attrs={"type":"hidden"}):
            if hidden.get("name"):params[hidden["name"]]=hidden.get("value","")
        action=urllib.parse.urljoin(GAMES,form.get("action") or GAMES)
        assert urllib.parse.urlparse(action).hostname in ("www.flyershistory.com","flyershistory.com","hsp.flyershistory.com")
        method=form.get("method","get").lower()
        if method not in ("get","post"):continue
        encoded=urllib.parse.urlencode(params)
        result,source=fetch(action+("?" if "?" not in action else "&")+encoded if method=="get" else action,"1917-18-results",encoded.encode() if method=="post" else None)
        resultrows=rows(result)
        links=[{"text":" ".join(a.stripped_strings),"url":urllib.parse.urljoin(source["url"],a["href"])} for a in result.find_all("a",href=True)]
        write("1917-18-results.json",{"source":source,"rows":resultrows,"links":links,"attribution":NOTICE,"status":"raw structured table; pending result and boxscore parsing"})
        report["pilot"]={"source":source,"rows":len(resultrows),"links":len(links),"status":"response acquired; pending parsing"}
        print("PILOT",json.dumps(report["pilot"]),flush=True)
        break
    else:report["pilot"]={"status":"form requires manual selection review; no guessed request"}
    write("inventory.json",report)
if __name__=="__main__":main()
