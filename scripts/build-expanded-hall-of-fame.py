#!/usr/bin/env python3
"""Index public Hall of Fame induction facts, keeping individual halls and roles separate."""
import json,pathlib,re,hashlib,urllib.request
from bs4 import BeautifulSoup
SPECS=[
 ('Pro football','List_of_Pro_Football_Hall_of_Fame_inductees',350,1963,'John Elway',2004),
 ('Basketball players','List_of_players_in_the_Naismith_Memorial_Basketball_Hall_of_Fame',150,1959,'Michael Jordan',2009),
 ('Basketball coaches and contributors','List_of_members_of_the_Naismith_Memorial_Basketball_Hall_of_Fame',100,1959,'James Naismith',1959),
 ('Hockey','List_of_members_of_the_Hockey_Hall_of_Fame',350,1945,'Wayne Gretzky',1999),
 ('College football players','List_of_College_Football_Hall_of_Fame_inductees_(players)',1000,1951,'John Elway',2000),
 ('College football coaches','List_of_College_Football_Hall_of_Fame_inductees_(coaches)',200,1951,'Bear Bryant',1986),
]
def clean(x):return re.sub(r'\s+',' ',x.get_text(' ',strip=True)).strip()
def season(s):
    m=re.fullmatch(r'(\d{4})(?:\s*[–—-]\s*(\d{2,4}))?',s.strip(' *†‡#'))
    if not m:return None
    y=int(m[1])
    if m[2]:return int(m[2]) if len(m[2])==4 else y+1
    return y
def name(s):
    return re.sub(r'\s*\(\d+\)\s*$','',s).strip(' *†‡#').replace('’',"'")

def parse(soup,hall):
    records={};section=''
    for t in soup.find_all(['h2','h3','h4','table']):
        if t.name!='table':
            section=clean(t).replace('[edit]','').strip();continue
        if 'wikitable' not in t.get('class',[]) or t.find_parent('table'):continue
        for sup in t.select('sup,.reference,.sortkey'):sup.decompose()
        occupied={};headers=None
        for i,tr in enumerate(t.find_all('tr')):
            if tr.find_parent('table') is not t:continue
            j=0
            for el in tr.find_all(['th','td'],recursive=False):
                while (i,j) in occupied:j+=1
                v=clean(el)
                try:rs=int(str(el.get('rowspan',1)).strip('“”"'));cs=int(str(el.get('colspan',1)).strip('“”"'))
                except ValueError:continue
                if not (1<=rs<=300 and 1<=cs<=30):continue
                for a in range(i,i+rs):
                    for b in range(j,j+cs):occupied[a,b]=v
                j+=cs
            active=[b for a,b in occupied if a==i]
            if not active:continue
            vals=[occupied.get((i,b),'') for b in range(max(active)+1)]
            hs=[v.lower().strip(' *†‡#^') for v in vals]
            ni=next((k for k,h in enumerate(hs) if h in ('name','inductee','inductees','player','coach','member','team')),None)
            yi=next((k for k,h in enumerate(hs) if h in ('year','class','inducted','year inducted','induction year','year of induction') or h.startswith(('year inducted (','induction year ('))),None)
            if ni is not None and yi is not None:headers=(hs,ni,yi);continue
            if not headers:continue
            hs,ni,yi=headers
            if max(ni,yi)>=len(vals):continue
            y=season(vals[yi]);p=name(vals[ni]).strip(' ^*†‡#§').strip()
            if not y or not 1945<=y<=2026 or not p or p.lower() in ('none','no inductees'):continue
            role=next((vals[k] for k,h in enumerate(hs) if h.startswith('position') and k<len(vals)),None)
            if not role:role='Coach' if hall.endswith('coaches') else 'Player' if hall.endswith('players') else section or 'Role not supplied'
            role=role.strip(' ^*†‡#')
            affiliation=next((vals[k] for k,h in enumerate(hs) if h.startswith(('team','school','college')) and k!=ni and k<len(vals)),None)
            key=(p,y,role)
            if key not in records:records[key]=dict(name=p,year=y,role=role,affiliations=[])
            if affiliation and affiliation not in records[key]['affiliations']:records[key]['affiliations'].append(affiliation)
    return sorted(records.values(),key=lambda r:(r['year'],r['name'],r['role']))
series={};gaps=[]
for hall,slug,minimum,first,anchor,year in SPECS:
    try:
        url='https://en.wikipedia.org/wiki/'+slug
        with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'ManCaveSportsBook historical research (personal noncommercial archive)'}),timeout=60) as r:raw=r.read(10000000);url=r.geturl()
        rows=parse(BeautifulSoup(raw,'html.parser'),hall)
        assert len(rows)>=minimum,('row count',len(rows),minimum)
        assert min(r['year'] for r in rows)==first,('first year',min(r['year'] for r in rows))
        assert any(r['year']==year and anchor in r['name'] for r in rows),('missing induction benchmark',anchor,year)
        series[hall]=dict(sourceUrl=url,sourceSha256=hashlib.sha256(raw).hexdigest(),rows=rows)
        print('VERIFIED',hall,len(rows),flush=True)
    except Exception as e:
        gaps.append(dict(hall=hall,reason=str(e)[:250]));print('GAP',hall,str(e),flush=True)
assert len(series)>=2,(len(series),gaps)
p=pathlib.Path('historical-data/honors/expanded-halls.json')
if p.exists():assert set(json.loads(p.read_text())['series'])<=set(series),'Do not regress verified halls'
p.write_text(json.dumps(dict(source='Wikipedia contributors',license='CC BY-SA 4.0',licenseUrl='https://creativecommons.org/licenses/by-sa/4.0/',note='Induction records from source tables, not a count of unique individuals. Multiple roles or institutions can overlap; no cross-provider identity joins. Source tables may have gaps.',requested=len(SPECS),series=series,gaps=gaps),ensure_ascii=False,separators=(',',':'))+'\n')
print('VALIDATED',len(series),'halls',sum(len(s['rows']) for s in series.values()),'induction records')
