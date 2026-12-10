#!/usr/bin/env python3
"""Import independent, validated historical award series. Failed categories are reported, not published as complete."""
import collections,hashlib,json,pathlib,re,urllib.request
from bs4 import BeautifulSoup
SPECS=[
 ('NFL','Defensive Player of the Year','AP_NFL_Defensive_Player_of_the_Year',1971,2025,[],'Lawrence Taylor',3),
 ('NFL','Offensive Player of the Year','AP_NFL_Offensive_Player_of_the_Year',1972,2025,[],'Marshall Faulk',3),
 ('NFL','Coach of the Year','AP_NFL_Coach_of_the_Year',1957,2025,[],'Don Shula',4),
 ('NBA','Defensive Player of the Year','NBA_Defensive_Player_of_the_Year',1983,2026,[],'Dikembe Mutombo',4),
 ('NBA','Rookie of the Year','NBA_Rookie_of_the_Year',1953,2026,[],'Michael Jordan',1),
 ('NBA','Finals MVP','NBA_Finals_Most_Valuable_Player',1969,2026,[],'Michael Jordan',6),
 ('NBA','Coach of the Year','NBA_Coach_of_the_Year',1963,2026,[],'Gregg Popovich',3),
 ('NHL','Norris Trophy','James_Norris_Memorial_Trophy',1954,2026,[2005],'Bobby Orr',8),
 ('NHL','Calder Trophy','Calder_Memorial_Trophy',1933,2026,[2005],'Bobby Orr',1),
 ('NHL','Jack Adams Award','Jack_Adams_Award',1974,2026,[2005],'Pat Burns',3),
 ('NHL','Conn Smythe Trophy','Conn_Smythe_Trophy',1965,2026,[2005],'Patrick Roy',3),
 ('WNBA','Rookie of the Year','WNBA_Rookie_of_the_Year_Award',1998,2026,[],'Caitlin Clark',1),
 ('WNBA','Defensive Player of the Year','WNBA_Defensive_Player_of_the_Year_Award',1997,2026,[],'Tamika Catchings',5),
 ('WNBA','Finals MVP','WNBA_Finals_Most_Valuable_Player_Award',1997,2026,[],'Cynthia Cooper',4),
 ('WNBA','Coach of the Year','WNBA_Coach_of_the_Year_Award',1997,2026,[],'Cheryl Reeve',4),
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
def parse(table,first,last,excluded):
    for x in table.select('sup,.reference,.sortkey'):x.decompose()
    occupied={};headers=[];rows=[]
    for i,tr in enumerate(table.find_all('tr')):
        if tr.find_parent('table') is not table:continue
        j=0
        for el in tr.find_all(['th','td'],recursive=False):
            while (i,j) in occupied:j+=1
            v=clean(el)
            try:rs=int(str(el.get('rowspan',1)).strip('“”\"'));cs=int(str(el.get('colspan',1)).strip('“”\"'))
            except ValueError:return []
            if not (1<=rs<=110 and 1<=cs<=30):return []
            for a in range(i,i+rs):
                for b in range(j,j+cs):
                    if (a,b) in occupied:return []
                    occupied[a,b]=v
            j+=cs
        active=[b for a,b in occupied if a==i]
        if not active:continue
        vals=[occupied.get((i,b),'') for b in range(max(active)+1)]
        if vals[0].lower() in ('year','season'):
            headers=[v.lower() for v in vals];continue
        if not headers:continue
        y=season(vals[0])
        if y is None or not first<=y<=last or y in excluded:continue
        pi=next((k for k,h in enumerate(headers) if h in ('player','winner','recipient','name','coach','head coach','goaltender') or h.startswith('player name')),None)
        ti=next((k for k,h in enumerate(headers) if h.startswith(('team','school','college','university'))),None)
        if pi is None or max(pi,ti or 0)>=len(vals):continue
        p=name(vals[pi]).strip(' ^*†‡#').strip()
        original=p
        if p in ('Lew Alcindor','Kareem Abdul-Jabbar (Lew Alcindor)'):p='Kareem Abdul-Jabbar'
        if not p or p.lower() in ('not awarded','no award','vacated'):continue
        row=dict(year=y,player=player,team=team)
                if row not in rows:rows.append(row)
            continue
        row=dict(year=y,player=p,team=name(vals[ti]) if ti is not None else '')
        if original!=p:row['sourcePlayer']=original
        if row not in rows:rows.append(row)
    return rows

series={};gaps=[]
for league,award,slug,first,last,excluded,anchor,anchor_n in SPECS:
    key=league+'|'+award
    try:
        url='https://en.wikipedia.org/wiki/'+slug
        with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'ManCaveSportsBook historical research (personal noncommercial archive)'}),timeout=40) as r:raw=r.read(7000000);url=r.geturl()
        soup=BeautifulSoup(raw,'html.parser');target=set(range(first,last+1))-set(excluded)
        candidates=[]
        for t in soup.select('table.wikitable'):
            rows=parse(t,first,last,excluded)
            if rows:
                years={x['year'] for x in rows}
                print('TABLE',key,len(rows),min(years),max(years),flush=True)
                if years==target:candidates.append(rows)
        assert len(candidates)==1,('season coverage or ambiguous table',len(candidates))
        rows=candidates[0]
        assert sum(x['player']==anchor for x in rows)==anchor_n,('benchmark',anchor,collections.Counter(x['player'] for x in rows).most_common(5))
        assert len(rows)>=len(target) and len(rows)<=len(target)+8,('recipient count',len(rows))
        series[key]=dict(league=league,award=award,first=first,last=last,excluded=excluded,sourceUrl=url,sourceSha256=hashlib.sha256(raw).hexdigest(),rows=sorted(rows,key=lambda x:(x['year'],x['player'])))
        print('VERIFIED',key,len(rows),flush=True)
    except Exception as e:
        gaps.append(dict(league=league,award=award,reason=str(e)[:300]))
        print('GAP',key,str(e)[:300],flush=True)
assert len(series)>=5,(len(series),gaps)
p=pathlib.Path('historical-data/awards/extended.json');p.parent.mkdir(parents=True,exist_ok=True)
if p.exists():
    previous=json.loads(p.read_text())
    assert set(previous['series'])<=set(series),'Do not regress verified categories'
p.write_text(json.dumps(dict(source='Wikipedia contributors',license='CC BY-SA 4.0',licenseUrl='https://creativecommons.org/licenses/by-sa/4.0/',note='Only categories with all expected seasons and benchmark checks are included. Season end year for NBA and NHL; NFL and WNBA calendar season. Source labels retained.',requested=len(SPECS),series=series,gaps=gaps),ensure_ascii=False,separators=(',',':'))+'\n')
print('VALIDATED',len(series),'categories',sum(len(x['rows']) for x in series.values()),'award recipient rows')
