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
def tables(soup):
    for t in soup.select('table.wikitable'):
        cap=t.find('caption')
        if not cap:continue
        title=clean(cap)
        m=re.search(r'\b(NFL|AFL|AAFC) annual (.+?) leaders by season\b',title,re.I)
        if not m:continue
        for sup in t.select('sup,.reference,.sortkey'):sup.decompose()
        headers=[];rows=[];current=None
        for tr in t.find_all('tr'):
            cells=tr.find_all(['th','td'],recursive=False)
            if not cells:continue
            vals=[clean(x) for x in cells]
            if vals[0].lower() in ('season','year'):headers=vals;continue
            if not headers:continue
            year=re.fullmatch(r'(19|20)\d{2}',vals[0])
            if year:current=int(vals[0]);vals=vals[1:]
            elif current is not None and len(vals)==len(headers)-2:pass
            else:continue
            if not (1932<=current<=2025):continue
            if len(vals)==len(headers)-1:pass
            elif len(vals)==len(headers)-2:
                # Continuation row with a spanned value is ambiguous; fail rather than guess.
                raise ValueError((title,current,vals,'unresolved row span'))
            else:raise ValueError((title,current,vals,headers))
            cols=list(zip(headers[1:],vals))
            player=re.sub(r'\s*\(\d+\)\s*',' ',vals[0]).strip(' ^†‡*')
            value=vals[1].strip(' ^†‡*').replace(',','')
            assert player and re.fullmatch(r'\d+(?:\.\d+)?%?',value),(title,current,vals)
            row=dict(year=current,player=player,value=value,team=next((v for h,v in cols if h.lower().startswith('team')),''),games=next((v for h,v in cols if h.lower().startswith('gp')),''))
            rows.append(row)
        if rows:yield m[1].upper(),m[2].lower(),rows
data={};sources=[]
for metric,label in METRICS.items():
    url,sha,soup=download('List_of_NFL_annual_'+label.replace(' ','_')+'_leaders')
    sources.append(dict(url=url,sha256=sha))
    for league,category,rows in tables(soup):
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
