#!/usr/bin/env python3
"""Extract earliest consensus All-America selections from NCAA record book."""
import collections,hashlib,json,pathlib,re,subprocess,tempfile,urllib.request,urllib.robotparser
from urllib.error import HTTPError
URL="https://s3.amazonaws.com/fs.ncaa.org/Docs/stats/m_basketball_RB/Awards.pdf"
UA="ManCaveSportsBookHistoryAudit/1.0"
OUT=pathlib.Path("ncaab-early-allamerica-staging")
def fetch(url,limit):
    with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":UA}),timeout=60) as r: data=r.read(limit+1)
    assert len(data)<=limit
    return data
def main():
    robots=urllib.robotparser.RobotFileParser()
    try:robots.parse(fetch("https://s3.amazonaws.com/robots.txt",500000).decode("utf-8").splitlines())
    except HTTPError as e:
        if e.code not in (404,410):raise
        robots.allow_all=True
    if not robots.can_fetch(UA,URL):raise RuntimeError("Source access not permitted")
    raw=fetch(URL,30000000);assert raw.startswith(b"%PDF")
    rows=[];year=None;done=False
    with tempfile.TemporaryDirectory() as tmp:
        file=pathlib.Path(tmp)/"awards.pdf";file.write_bytes(raw)
        # The visual source has three columns, at x=36,220,404 points.
        # Crop below header and above footer; read columns in order.
        for page in (2,3):
            for x in (28,212,396):
                text=subprocess.check_output(["pdftotext","-f",str(page),"-l",str(page),"-r","72","-x",str(x),"-y",str(265 if page==2 and x==28 else 90 if page==2 else 40),"-W","184","-H",str(753-(265 if page==2 and x==28 else 90 if page==2 else 40)),"-layout","-nopgbrk",str(file),"-"],text=True)
                for line in text.splitlines():
                    line=line.strip()
                    if not line:continue
                    if re.fullmatch(r"19\d{2}",line):
                        y=int(line)
                        if y>1928:done=True;break
                        assert y==(1905 if year is None else year+1),(year,y)
                        year=y;continue
                    if year is None:continue
                    assert "," in line,(page,x,year,line)
                    name,school=map(str.strip,line.split(",",1))
                    assert name and school,(page,year,line)
                    rows.append({"year":year,"recipient":name,"school":school,"teamTier":None,"sourcePage":page})
                if done:break
            if done:break
    counts=collections.Counter(r["year"] for r in rows)
    assert counts=={y:10 for y in range(1905,1929)},counts
    assert len({(r["year"],r["recipient"],r["school"]) for r in rows})==240
    for y,n,s in [(1905,"Oliver deGray Vanderbilt","Princeton"),(1905,"Chris Steinmetz","Wisconsin"),(1919,"Tony Hinkle","Chicago"),(1927,"Bennie Oosterbaan","Michigan"),(1928,"Charley Hyatt","Pittsburgh")]:
        assert any(r["year"]==y and r["recipient"]==n and r["school"]==s for r in rows),(y,n,s)
    report={"league":"NCAAB","id":"consensus-all-america-early","source":URL,"sourceSha256":hashlib.sha256(raw).hexdigest(),"firstYear":1905,"lastYear":1928,"rows":rows,"productionPromotionAllowed":False,"policy":"NCAA consensus selections as listed. No team tier assigned where source omits it. Preserve source labels. Publication review required; no identity merges."}
    OUT.mkdir(parents=True,exist_ok=True);(OUT/"all-america.json").write_text(json.dumps(report,ensure_ascii=False,separators=(",",":"))+"\n")
    print("NCAAB_EARLY_ALLAMERICA",json.dumps({"rows":len(rows),"seasons":len(counts),"firstYear":1905,"lastYear":1928,"productionPromotionAllowed":False}),flush=True)
if __name__=="__main__":main()
