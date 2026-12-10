#!/usr/bin/env python3
"""Selected coaching careers with attributed reported seasons; do not aggregate overlapping tables."""
import concurrent.futures,hashlib,json,pathlib,re,urllib.parse,urllib.request
from bs4 import BeautifulSoup
GROUPS={
'NFL / AFL / AAFC':['Bill Belichick','Don Shula','George Halas','Vince Lombardi','Tom Landry','Chuck Noll','Bill Walsh (American football coach)','Joe Gibbs','Bill Parcells','Mike Shanahan','Gary Kubiak','Red Miller','Dan Reeves','Sean Payton','Andy Reid','Mike Tomlin','Pete Carroll','John Harbaugh','Tony Dungy','Jimmy Johnson (American football coach)','Bud Grant','Sid Gillman','Hank Stram','Paul Brown','Weeb Ewbank','Marv Levy','Wade Phillips','Marty Schottenheimer','Curly Lambeau','George Allen (American football coach)'],
'NBA / ABA':['Phil Jackson','Red Auerbach','Gregg Popovich','Pat Riley','Larry Brown (basketball)','Steve Kerr','Erik Spoelstra','Doc Rivers','Lenny Wilkens','Jerry Sloan','Don Nelson','Rick Carlisle','Rudy Tomjanovich','Chuck Daly','K. C. Jones','Bill Russell','Mike D’Antoni','George Karl','Tom Heinsohn','Hubie Brown','Billy Cunningham'],
'NHL':['Scotty Bowman','Joel Quenneville','Barry Trotz','Al Arbour','Ken Hitchcock','Lindy Ruff','Paul Maurice','Jon Cooper (ice hockey)','Bruce Cassidy','Claude Julien','Pat Burns','Don Cherry','Mike Babcock','Jacques Lemaire','Darryl Sutter','Peter Laviolette','Jack Adams','Toe Blake'],
'WNBA':['Cheryl Reeve','Van Chancellor','Mike Thibault','Becky Hammon','Bill Laimbeer','Dan Hughes (basketball)','Lin Dunn','Sandy Brondello','Stephanie White','Nate Tibbetts','Curt Miller','Brian Agler','Michael Cooper','Anne Donovan','Marianne Stanley'],
'College football':['Nick Saban','Bear Bryant','Bobby Bowden','Joe Paterno','Urban Meyer','Knute Rockne','Woody Hayes','Bo Schembechler','Tom Osborne','Lou Holtz','Steve Spurrier','Dabo Swinney','Kirby Smart','Darrell Royal','Barry Switzer','Frank Leahy','Ara Parseghian','Bud Wilkinson','John McKay (American football)','Eddie Robinson (American football coach)','Jedd Fisch','Dick Tomey','Rich Rodriguez','Mike Stoops','Brent Brennan'],
'College basketball':['John Wooden','Mike Krzyzewski','Dean Smith','Bob Knight','Roy Williams (basketball)','Jim Boeheim','Jim Calhoun','Rick Pitino','John Calipari','Tom Izzo','Bill Self','Lute Olson','Sean Miller (basketball)','Tommy Lloyd','Jay Wright (basketball)','Jim Valvano','Denny Crum','Adolph Rupp','Phog Allen','Jerry Tarkanian','Mark Few','Dan Hurley','Kelvin Sampson','Rick Barnes','Tom Crean (basketball)']
}
URL='https://en.wikipedia.org/wiki/'
LICENSE='https://creativecommons.org/licenses/by-sa/4.0/'
ROOT=pathlib.Path('historical-data/coaches')
YEAR=re.compile(r'^(?:18|19|20)\d{2}(?:\s*[–—-]\s*\d{2,4})?(?:\s*[*†‡#]+)?$')
TOTAL=re.compile(r'^(?:career(?: totals?)?|totals?|ABA(?: career)?|NBA(?: career)?|combined|ABA and NBA|ABA/NBA)$',re.I)
def clean(el):return re.sub(r'\s+',' ',el.get_text(' ',strip=True)).strip()
def grid(table):
    occupied={};out=[]
    for i,tr in enumerate(table.find_all('tr')):
        if tr.find_parent('table') is not table:continue
        j=0
        for el in tr.find_all(['th','td'],recursive=False):
            while (i,j) in occupied:j+=1
            v=clean(el);rs=int(str(el.get('rowspan',1)).strip('“”"'));cs=int(str(el.get('colspan',1)).strip('“”"'))
            if not (1<=rs<=50 and 1<=cs<=60):raise ValueError('oversized cell')
            for r in range(i,i+rs):
                for c in range(j,j+cs):
                    if (r,c) in occupied:raise ValueError('overlapping cells')
                    occupied[r,c]=v
            j+=cs
        cells=[v for (r,c),v in occupied.items() if r==i]
        if cells:
            width=max(c for r,c in occupied if r==i)+1
            out.append([occupied.get((i,c),'') for c in range(width)])
    return out
def fetch(title):
    url=URL+urllib.parse.quote(title.replace(' ','_'),safe='()')
    request=urllib.request.Request(url,headers={'User-Agent':'ManCaveSportsBook historical research (personal noncommercial project)'})
    with urllib.request.urlopen(request,timeout=30) as r:
        raw=r.read(5000001);final_url=r.geturl()
    if len(raw)>5000000:raise ValueError('source too large')
    soup=BeautifulSoup(raw,'html.parser')
    canonical=soup.find('link',rel='canonical')
    rev=soup.find('meta',property='mw:revisionId')
    actual=soup.find('h1',id='firstHeading')
    name=clean(actual) if actual else title
    if not name:raise ValueError('no source identity')
    tables=[];sections={}
    for el in soup.find_all(['h2','h3','h4','h5','h6','table']):
        if el.name!='table':
            rank=int(el.name[1]);sections={k:v for k,v in sections.items() if k<rank}
            sections[rank]=clean(el).replace('[edit]','').strip();continue
        if 'wikitable' not in el.get('class',[]) or el.find_parent('table'):continue
        context=' / '.join(sections.values())
        if not re.search(r'coach|managerial|head coaching',context,re.I):continue
        for sup in el.select('sup,.reference,.sortkey'):sup.decompose()
        try:g=grid(el)
        except (ValueError,TypeError):continue
        yearcol=next((j for j in range(min(5,len(g[0]) if g else 0)) if any(j<len(row) and re.search(r'^year$|^season
        if first is None or first==0 or first>5:continue
        width=len(g[first])
        if width<4 or width>45:continue
        headers=[]
        for col in range(width):
            labels=[]
            for h in g[:first]:
                if col<len(h) and h[col] and (not labels or h[col]!=labels[-1]):labels.append(h[col])
            headers.append(' / '.join(labels) or 'Column '+str(col+1))
        if not re.search(r'year|season',headers[0],re.I):continue
        if not re.search(r'\b(?:w|l|wins?|losses|won|lost|record|pct|games|finish|conference)\b|%', ' '.join(headers),re.I):continue
        seasons=[];totals=[]
        for row in g[first:]:
            if len(row)!=width:continue
            if YEAR.fullmatch(row[0]):seasons.append(row)
            elif TOTAL.fullmatch(row[0]):totals.append(row)
        if not seasons:continue
        tables.append(dict(context=context,headers=headers,seasons=seasons,reportedTotals=totals))
    if not tables:raise ValueError('no verified season table shape')
    return dict(id=title.replace(' ','_'),name=name,sourceUrl=canonical.get('href',final_url) if canonical else final_url,revision=rev.get('content') if rev else None,sourceSha256=hashlib.sha256(raw).hexdigest(),tables=tables,groups=[g for g,players in GROUPS.items() if title in players])
,row[j],re.I) for row in g[:4]) and any(j<len(row) and YEAR.fullmatch(row[j]) for row in g[1:])),None)
        if yearcol is None:continue
        if yearcol:g=[[r[yearcol]]+r[:yearcol]+r[yearcol+1:] for r in g if len(r)>yearcol]
        first=next((i for i,r in enumerate(g) if r and YEAR.fullmatch(r[0])),None)
        if first is None or first==0 or first>5:continue
        width=len(g[first])
        if width<4 or width>45:continue
        headers=[]
        for col in range(width):
            labels=[]
            for h in g[:first]:
                if col<len(h) and h[col] and (not labels or h[col]!=labels[-1]):labels.append(h[col])
            headers.append(' / '.join(labels) or 'Column '+str(col+1))
        if not re.search(r'year|season',headers[0],re.I):continue
        if not re.search(r'\b(?:w|l|wins?|losses|won|lost|record|pct|games|finish|conference)\b|%', ' '.join(headers),re.I):continue
        seasons=[];totals=[]
        for row in g[first:]:
            if len(row)!=width:continue
            if YEAR.fullmatch(row[0]):seasons.append(row)
            elif TOTAL.fullmatch(row[0]):totals.append(row)
        if not seasons:continue
        tables.append(dict(context=context,headers=headers,seasons=seasons,reportedTotals=totals))
    if not tables:raise ValueError('no verified season table shape')
    return dict(id=title.replace(' ','_'),name=name,sourceUrl=canonical.get('href',final_url) if canonical else final_url,revision=rev.get('content') if rev else None,sourceSha256=hashlib.sha256(raw).hexdigest(),tables=tables,groups=[g for g,players in GROUPS.items() if title in players])

titles=list(dict.fromkeys(t for ts in GROUPS.values() for t in ts))
profiles=[];missing=[]
def task(t):
    try:return t,fetch(t),None
    except Exception as e:return t,None,str(e)[:240]
with concurrent.futures.ThreadPoolExecutor(max_workers=3) as ex:
    for title,p,error in ex.map(task,titles):
        if p:profiles.append(p)
        else:missing.append(dict(title=title,reason=error))
        print('OK' if p else 'GAP',title,flush=True)
def anchor(title):
    p=next(p for p in profiles if p['id']==title.replace(' ','_'))
    assert p['tables'] and sum(len(t['seasons']) for t in p['tables'])>=5
for title in ['Mike Shanahan','Phil Jackson','John Wooden','Nick Saban']:anchor(title)
assert len(profiles)>=60
assert len({p['sourceUrl'] for p in profiles})==len(profiles)
ROOT.mkdir(parents=True,exist_ok=True)
out=ROOT/'selected-coaches.json'
if out.exists():assert {p['id'] for p in json.loads(out.read_text())['profiles']}<={p['id'] for p in profiles}
out.write_text(json.dumps(dict(source='Wikipedia contributors',license='CC BY-SA 4.0',licenseUrl=LICENSE,note='Selected coaches only. Original table headers, season rows, and reported totals retained. No aggregation across overlapping team or playoff tables. Missing tables explicitly listed.',requested=len(titles),profiles=sorted(profiles,key=lambda p:p['name']),missing=missing),ensure_ascii=False,separators=(',',':'))+'\n')
print('VALIDATED',len(profiles),'coaches',sum(len(p['tables']) for p in profiles),'tables',sum(len(t['seasons']) for p in profiles for t in p['tables']),'season rows')
