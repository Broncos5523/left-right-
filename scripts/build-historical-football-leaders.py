#!/usr/bin/env python3
"""Import attributed annual statistical leader tables, not complete careers."""
import collections,hashlib,json,pathlib,re,urllib.request
from bs4 import BeautifulSoup
BASE='https://en.wikipedia.org/wiki/'
METRICS={'passing_yards':'passing yards','passing_tds':'passing touchdowns','rushing_yards':'rushing yards','receiving_yards':'receiving yards','receptions':'receptions','receiving_tds':'receiving touchdowns'}
def clean(x):return re.sub(r'\s+',' ',x.get_text(' ',strip=True)).strip()
def download(slug):
    url=BASE+slug
    with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'ManCaveSportsBook historical research (personal noncommercial archive)'}),timeout=45) as r:raw=r.read(6000000)
    return url,hashlib.sha256(raw).hexdigest(),BeautifulSoup(raw,'html.parser')
def tables(soup,metric=None):
    heading=''
    for t in soup.find_all(['h2','h3','table']):
        if t.name!='table':
            heading=clean(t).replace('[edit]','').strip()
            continue
        if 'wikitable' not in t.get('class',[]) or t.find_parent('table'):continue
        cap=t.find('caption')
        title=clean(cap) if cap else heading
        category=metric or next((label for label in METRICS.values() if label==heading.lower() or re.search(r'\b'+re.escape(label)+r'\b',title,re.I)),None)
        if not category:continue
        for sup in t.select('sup,.reference,.sortkey'):sup.decompose()
        headers=[];rows=[];occupied={}
        for i,tr in enumerate(t.find_all('tr')):
            if tr.find_parent('table') is not t:continue
            j=0
            for cell in tr.find_all(['th','td'],recursive=False):
                while (i,j) in occupied:j+=1
                value=clean(cell);rs=int(cell.get('rowspan',1));cs=int(cell.get('colspan',1))
                assert 1<=rs<=100 and 1<=cs<=30,(title,rs,cs)
                for a in range(i,i+rs):
                    for b in range(j,j+cs):
                        assert (a,b) not in occupied,(title,i,j)
                        occupied[a,b]=value
                j+=cs
            active=[b for a,b in occupied if a==i]
            if not active:continue
            vals=[occupied.get((i,b),'') for b in range(max(active)+1)]
            if vals[0].lower() in ('season','year'):
                headers=vals
                continue
            if not headers or not re.fullmatch(r'(19|20)\d{2}',vals[0]):continue
            current=int(vals[0])
            if not 1932<=current<=2025:continue
            # Identify fields by headings, not their position: rushing uses Team before Yards.
            names=[h.lower() for h in headers]
            pi=next((n for n,h in enumerate(names) if re.match(r'(leader|winner|player)\b',h)),None)
            vi=next((n for n,h in enumerate(names) if re.match(r'(yds|yards|tds?|touchdowns|rec|receptions)\b',h)),None)
            if pi is None or vi is None:continue
            if max(pi,vi)>=len(vals):raise ValueError((title,current,vals,headers))
            player=re.sub(r'\s*\(\d+\)\s*',' ',vals[pi]).strip(' ^†‡*')
            value=vals[vi].strip(' ^†‡*').replace(',','')
            assert player and re.fullmatch(r'\d+(?:\.\d+)?%?',value),(title,current,vals)
            cols=list(zip(headers,vals))
            row=dict(year=current,player=player,value=value,team=next((v for h,v in cols if h.lower().startswith('team')),''),games=next((v for h,v in cols if h.lower().startswith(('gp','games'))),''))
            if row not in rows:rows.append(row)
        if not rows:continue
        years={r['year'] for r in rows}
        # Entire season range uniquely identifies each league; heading/caption is supporting context.
        expected={ 'NFL':set(range(1932,2026)), 'AFL':set(range(1960,1970)), 'AAFC':set(range(1946,1950))}
        league=next((l for l,ys in expected.items() if ys==years),None)
        print('TABLE',title,category,len(rows),min(years),max(years),league,flush=True)
        if league:yield league,category,rows
data={};sources=[]
for metric,label in METRICS.items():
    url,sha,soup=download('List_of_NFL_annual_'+label.replace(' ','_')+'_leaders')
    sources.append(dict(url=url,sha256=sha))
    for league,category,rows in tables(soup,label):
        if category==label and league in ('NFL','AFL'):
            data[league+'|'+metric]=dict(league=league,metric=label,sourceUrl=url,rows=rows)
url,sha,soup=download('List_of_AAFC_annual_statistics_leaders')
sources.append(dict(url=url,sha256=sha))
for league,category,rows in tables(soup):
    if league=='AAFC':
        key=next((k for k,v in METRICS.items() if category==v),None)
        if key:data['AAFC|'+key]=dict(league=league,metric=category,sourceUrl=url,rows=rows)
for league,first,last in [('NFL',1932,2025),('AFL',1960,1969),('AAFC',1946,1949)]:
    for metric in ('passing_yards','passing_tds','rushing_yards','receiving_yards'):
        k=league+'|'+metric
        assert k in data,('missing',k)
        assert set(r['year'] for r in data[k]['rows'])==set(range(first,last+1)),('coverage',k)
def anchor(k,y,who,value):
    assert any(r['year']==y and who in r['player'] and r['value']==str(value) for r in data[k]['rows']),(k,y,who,value)
anchor('NFL|passing_yards',2013,'Peyton Manning',5477)
anchor('NFL|passing_tds',2013,'Peyton Manning',55)
anchor('NFL|rushing_yards',1984,'Eric Dickerson',2105)
anchor('NFL|receiving_yards',2012,'Calvin Johnson',1964)
anchor('AFL|passing_yards',1960,'Frank Tripucka',3038)
anchor('AAFC|passing_tds',1948,'Frankie Albert',29)
anchor('AAFC|rushing_yards',1947,'Spec Sanders',1432)
p=pathlib.Path('historical-data/annual-leaders/football.json');p.parent.mkdir(parents=True,exist_ok=True)
p.write_text(json.dumps(dict(source='Wikipedia contributors',license='CC BY-SA 4.0',licenseUrl='https://creativecommons.org/licenses/by-sa/4.0/',sources=sources,series=data,note='Annual league leaders only; separate NFL, AFL and AAFC. Source tie entries and historical team names retained. No career totals inferred.'),ensure_ascii=False,separators=(',',':'))+'\n')
print('VALIDATED',len(data),'league/category series',sum(len(x['rows']) for x in data.values()),'leader records')
