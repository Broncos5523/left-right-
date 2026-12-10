#!/usr/bin/env python3
"""Import attributed factual season tables from selected historical athlete articles.
No biographies or copyrighted prose copied; retain reported table fields and source context.
Do not join to other providers by name or sum rates/duplicate split seasons.
"""
import concurrent.futures, hashlib, json, pathlib, re, time, urllib.parse, urllib.request
from bs4 import BeautifulSoup
GROUPS={
'NFL / AFL / AAFC': ['John Elway','Dan Marino','Joe Montana','Johnny Unitas','Bart Starr','Otto Graham','Sammy Baugh','Y. A. Tittle','Fran Tarkenton','Roger Staubach','Terry Bradshaw','Joe Namath','Ken Stabler','Len Dawson','Jim Kelly','Warren Moon','Steve Young','Troy Aikman','Jim Brown','Walter Payton','Barry Sanders','Eric Dickerson','Gale Sayers','O. J. Simpson','Earl Campbell','Tony Dorsett','Marcus Allen','Thurman Thomas','Terrell Davis','Jerry Rice','Steve Largent','Don Hutson','Lance Alworth','Fred Biletnikoff','Shannon Sharpe','Art Monk','Paul Warfield','Randy Gradishar','Karl Mecklenburg','Steve Atwater','Lawrence Taylor','Reggie White','Bruce Smith','Deacon Jones','Dick Butkus','Jack Lambert','Ronnie Lott','Mike Haynes','Frank Tripucka','Lionel Taylor','Floyd Little'],
'ABA / NBA': ['Julius Erving','Artis Gilmore','Rick Barry','Dan Issel','George Gervin','Moses Malone','David Thompson (basketball)','Connie Hawkins','Louie Dampier','Mel Daniels','Roger Brown (basketball, born 1942)','Spencer Haywood','Billy Cunningham','Maurice Lucas','George McGinnis','Bob Netolicky','James Silas','Bobby Jones (basketball, born 1951)','Larry Kenon','Caldwell Jones','Swenn Nater','Don Buse','Freddie Lewis'],
'College basketball': ['Kareem Abdul-Jabbar','Bill Walton','Pete Maravich','Oscar Robertson','Bill Russell','Wilt Chamberlain','Larry Bird','Magic Johnson','Christian Laettner','Ralph Sampson','Patrick Ewing','David Robinson','Tim Duncan','Danny Manning','Sean Elliott','Mike Bibby','Jason Terry','Steve Kerr'],
'College football': ['Herschel Walker','Archie Griffin','Bo Jackson','Tony Dorsett','Barry Sanders','Earl Campbell','Jim Brown','Roger Staubach','Doug Flutie','Desmond Howard','Charles Woodson','Ricky Williams','Tommie Frazier','Peyton Manning','John Elway','Tim Tebow','Reggie Bush']
}
URL='https://en.wikipedia.org/wiki/'
LICENSE='https://creativecommons.org/licenses/by-sa/4.0/'
ROOT=pathlib.Path('historical-data/selected-careers')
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
            v=clean(el);rs=int(el.get('rowspan',1));cs=int(el.get('colspan',1))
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
        if not re.search(r'statistic|career stats',context,re.I):continue
        for sup in el.select('sup,.reference,.sortkey'):sup.decompose()
        try:g=grid(el)
        except (ValueError,TypeError):continue
        first=next((i for i,r in enumerate(g) if r and YEAR.fullmatch(r[0])),None)
        if first is None or first==0 or first>4:continue
        width=len(g[first])
        if width<4 or width>45:continue
        headers=[]
        for col in range(width):
            labels=[]
            for h in g[:first]:
                if col<len(h) and h[col] and (not labels or h[col]!=labels[-1]):labels.append(h[col])
            headers.append(' / '.join(labels) or 'Column '+str(col+1))
        if not re.search(r'year|season',headers[0],re.I):continue
        if not re.search(r'pts|point|yard|yds|gp|games|reb|ast|pass|rush|tackle|sack|reception', ' '.join(headers),re.I):continue
        seasons=[];totals=[]
        for row in g[first:]:
            if len(row)!=width:continue
            if YEAR.fullmatch(row[0]):seasons.append(row)
            elif TOTAL.fullmatch(row[0]):totals.append(row)
        if not seasons:continue
        tables.append(dict(context=context,headers=headers,seasons=seasons,reportedTotals=totals))
    if not tables:raise ValueError('no verified season table shape')
    return dict(id=title.replace(' ','_'),name=name,sourceUrl=canonical.get('href',final_url) if canonical else final_url,revision=rev.get('content') if rev else None,sourceSha256=hashlib.sha256(raw).hexdigest(),tables=tables,groups=[g for g,players in GROUPS.items() if title in players])
titles=list(dict.fromkeys(t for ts in GROUPS.values() for t in ts));profiles=[];missing=[]
def task(t):
    try:return t,fetch(t),None
    except Exception as e:return t,None,str(e)[:240]
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
    for title,p,error in ex.map(task,titles):
        if p:profiles.append(p)
        else:missing.append(dict(title=title,reason=error))
        print('OK' if p else 'GAP',title,flush=True)
def source_profile(name):
    return next(p for p in profiles if p['id']==name.replace(' ','_'))
def season_values(p):return [v.replace(',','') for t in p['tables'] for r in t['reportedTotals'] for v in r]
elway=source_profile('John Elway');barry=source_profile('Barry Sanders');erving=source_profile('Julius Erving')
assert '51475' in season_values(elway), 'Elway career passing yards anchor'
assert '15269' in season_values(barry), 'Sanders career rushing yards anchor'
assert any(any(r[0].startswith('1971') for r in t['seasons']) for t in erving['tables']), 'Erving ABA seasons anchor'
assert len(profiles)>=45,(len(profiles),missing)
ROOT.mkdir(parents=True,exist_ok=True)
data=dict(source='Wikipedia contributors',license='CC BY-SA 4.0',licenseUrl=LICENSE,note='Selected article season tables only; original source labels retained. Reported totals are not recalculated, never added across overlapping tables, and not linked to other provider IDs by name. College and professional sections remain separate. Missing articles are listed.',requested=len(titles),profiles=sorted(profiles,key=lambda p:p['name']),missing=missing)
(ROOT/'archive.json').write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
print('VALIDATED',len(profiles),'profiles',sum(len(p['tables']) for p in profiles),'tables',sum(len(t['seasons']) for p in profiles for t in p['tables']),'source season rows')
