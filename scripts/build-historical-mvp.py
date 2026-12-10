#!/usr/bin/env python3
"""Import openly licensed historical awards tables, retaining source identities."""
import collections,hashlib,json,pathlib,re,urllib.request
from bs4 import BeautifulSoup
SPECS=[
 ('NFL','AP MVP','AP_NFL_Most_Valuable_Player',1957,2025,71,[],'Peyton Manning',5),
 ('NBA','MVP','NBA_Most_Valuable_Player',1956,2026,71,[],'Kareem Abdul-Jabbar',6),
 ('WNBA','MVP','WNBA_Most_Valuable_Player',1997,2026,30,[],"A'ja Wilson",5),
 ('NHL','Hart Trophy','Hart_Memorial_Trophy',1924,2026,102,[2005],'Wayne Gretzky',9),
 ('NCAAF','Heisman Trophy','List_of_Heisman_Trophy_winners',1935,2025,91,[],'Archie Griffin',2),
 ('ABA','MVP','ABA_Most_Valuable_Player_Award',1968,1976,10,[],'Julius Erving',3),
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
        pi=next((k for k,h in enumerate(headers) if h in ('player','winner','recipient','name') or h.startswith('player name')),None)
        ti=next((k for k,h in enumerate(headers) if h.startswith(('team','school','college','university'))),None)
        if pi is None or max(pi,ti or 0)>=len(vals):continue
        p=name(vals[pi]).strip(' ^*†‡#').strip()
        original=p
        if first==1956 and p in ('Lew Alcindor','Kareem Abdul-Jabbar (Lew Alcindor)'):p='Kareem Abdul-Jabbar'
        if not p or p.lower() in ('not awarded','no award','vacated'):continue
        # Keep player cells as supplied except the two documented shared AP awards.
        if first==1957 and y in (1997,2003):
            players=['Brett Favre','Barry Sanders'] if y==1997 else ['Peyton Manning','Steve McNair']
            teams=['Green Bay Packers','Detroit Lions'] if y==1997 else ['Indianapolis Colts','Tennessee Titans']
            for player,team in zip(players,teams):
                row=dict(year=y,player=player,team=team)
                if row not in rows:rows.append(row)
            continue
        row=dict(year=y,player=p,team=name(vals[ti]) if ti is not None else '')
        if original!=p:row['sourcePlayer']=original
        if row not in rows:rows.append(row)
    return rows
series={}
for league,award,slug,first,last,n,excluded,anchor,anchor_n in SPECS:
    url='https://en.wikipedia.org/wiki/'+slug
    with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'ManCaveSportsBook historical research (personal noncommercial archive)'}),timeout=40) as r:raw=r.read(7000000);url=r.geturl()
    soup=BeautifulSoup(raw,'html.parser');target=set(range(first,last+1))-set(excluded)
    candidates=[]
    for t in soup.select('table.wikitable'):
        rows=parse(t,first,last,excluded)
        if rows:
            years={x['year'] for x in rows}
            print('TABLE',league,len(rows),min(years),max(years),flush=True)
            if years==target:candidates.append(rows)
    assert len(candidates)==1,(league,len(candidates))
    rows=candidates[0]
    assert len(rows)==n,(league,len(rows),n)
    assert sum(x['player']==anchor for x in rows)==anchor_n,(league,anchor,collections.Counter(x['player'] for x in rows).most_common(6))
    series[league]=dict(award=award,first=first,last=last,excluded=excluded,sourceUrl=url,sourceSha256=hashlib.sha256(raw).hexdigest(),rows=sorted(rows,key=lambda x:(x['year'],x['player'])))
    print('VERIFIED',league,len(rows))
assert any(x['year']==2025 and x['player']=='Matthew Stafford' for x in series['NFL']['rows'])
assert any(x['year']==1987 and x['player']=='John Elway' for x in series['NFL']['rows'])
assert any(x['year']==2011 and x['player']=='Tamika Catchings' for x in series['WNBA']['rows'])
assert any(x['year']==2026 and x['player']=='Shai Gilgeous-Alexander' for x in series['NBA']['rows'])
assert any(x['year']==2026 and x['player']=='Nikita Kucherov' for x in series['NHL']['rows'])
p=pathlib.Path('historical-data/awards/mvp.json');p.parent.mkdir(parents=True,exist_ok=True)
p.write_text(json.dumps(dict(source='Wikipedia contributors',license='CC BY-SA 4.0',licenseUrl='https://creativecommons.org/licenses/by-sa/4.0/',note='Award selections only; shared selections retain individual recipients, season end year for basketball/hockey, calendar season for NFL and college. No cross-provider identity matching.',series=series),ensure_ascii=False,separators=(',',':'))+'\n')
print('VALIDATED',sum(len(x['rows']) for x in series.values()),'award recipient rows')
