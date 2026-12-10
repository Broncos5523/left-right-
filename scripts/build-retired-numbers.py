#!/usr/bin/env python3
"""Import numeric jersey honors, keeping status and source team labels."""
import datetime,hashlib,json,pathlib,re,urllib.request
from bs4 import BeautifulSoup
SPECS=[('NFL','List_of_NFL_retired_numbers',140,'John Elway','7','Broncos'),('NBA','List_of_NBA_retired_numbers',150,'Larry Bird','33','Celtics'),('MLB','List_of_Major_League_Baseball_retired_numbers',150,'David Ortiz','34','Red Sox'),('NHL','List_of_National_Hockey_League_retired_numbers',100,'Bobby Orr','4','Bruins'),('WNBA',"Women's_National_Basketball_Association",15,'Tamika Catchings','24','Fever')]
def clean(e):return re.sub(r'\s+',' ',e.get_text(' ',strip=True)).strip()
def parse(soup,league):
    records={};heading=''
    for t in soup.find_all(['h2','h3','h4','table']):
        if t.name!='table':
            heading=clean(t).replace('[edit]','').strip().lower();continue
        if 'wikitable' not in t.get('class',[]) or t.find_parent('table'):continue
        if heading not in ('retired numbers','list','former retired numbers','unofficially retired numbers','honoured numbers','former honoured numbers','list of retired numbers','list of all-time retired numbers','list of pending number retirements'):continue
        if league=='WNBA' and heading!='retired numbers':continue
        for sup in t.select('sup,.reference,.sortkey'):sup.decompose()
        occ={};headers=None
        for i,tr in enumerate(t.find_all('tr')):
            if tr.find_parent('table') is not t:continue
            j=0
            for el in tr.find_all(['th','td'],recursive=False):
                while (i,j) in occ:j+=1
                value=clean(el)
                try:rs=int(str(el.get('rowspan',1)).strip('“”"'));cs=int(str(el.get('colspan',1)).strip('“”"'))
                except ValueError:continue
                if not (1<=rs<=300 and 1<=cs<=30):continue
                for a in range(i,i+rs):
                    for b in range(j,j+cs):occ[a,b]=(value,bool(el.find(['i','em'])))
                j+=cs
            active=[b for a,b in occ if a==i]
            if not active:continue
            cells=[occ.get((i,b),('',False)) for b in range(max(active)+1)]
            vals=[x[0] for x in cells];hs=[v.lower() for v in vals]
            ni=next((k for k,h in enumerate(hs) if h.startswith(('no.','number'))),None)
            pi=next((k for k,h in enumerate(hs) if h in ('name','player','player or other figure','honoree')),None)
            ti=next((k for k,h in enumerate(hs) if h.startswith('team')),None)
            if None not in (ni,pi,ti):headers=(hs,ni,pi,ti);continue
            if headers is None:continue
            hs,ni,pi,ti=headers
            if max(ni,pi,ti)>=len(vals):continue
            number=vals[ni].strip(' †‡*^#');player=vals[pi].strip(' †‡*^#');team=vals[ti].strip(' †‡*^#')
            if not re.fullmatch(r'\d{1,3}',number) or not player or not team:continue
            date=next((vals[k] for k,h in enumerate(hs) if (h.startswith('date') or h.startswith('year retired')) and k<len(vals)),'')
            status='former' if heading.startswith('former') else 'honored / unofficial' if heading.startswith(('honoured','unofficial')) else 'scheduled' if 'pending' in heading else 'retired as listed'
            if status=='retired as listed' and ('*' in vals[ni] or cells[ni][1] or cells[pi][1]):status='scheduled / check date'
            years=re.findall(r'\b(?:19|20)\d{2}\b',date)
            if years and int(years[-1])>2026:status='scheduled'
            try:
                if datetime.datetime.strptime(date,'%B %d, %Y').date()>datetime.date(2026,12,10):status='scheduled'
            except ValueError:pass
            if team=='All MLB':status='league-wide retirement'
            if int(number)>99 or (league=='MLB' and player in ('Bud Selig','Gene Autry','August Busch, Jr.')):status='symbolic honor / check status'
            key=(number,player,team,status)
            records[key]=dict(number=number,player=player,team=team,date=date,status=status)
    return sorted(records.values(),key=lambda r:(r['team'],int(r['number']),r['player']))
series={};gaps=[]
for league,slug,minimum,anchor,num,team in SPECS:
    try:
        url='https://en.wikipedia.org/wiki/'+slug
        with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'ManCaveSportsBook historical research (personal noncommercial archive)'}),timeout=40) as r:raw=r.read(9000000);url=r.geturl()
        rows=parse(BeautifulSoup(raw,'html.parser'),league)
        assert len(rows)>=minimum,('row count',len(rows),minimum)
        assert any(r['player']==anchor and r['number']==num and team in r['team'] for r in rows),('anchor',anchor,num)
        series[league]=dict(sourceUrl=url,sourceSha256=hashlib.sha256(raw).hexdigest(),rows=rows)
        print('VERIFIED',league,len(rows),flush=True)
    except Exception as e:gaps.append(dict(league=league,reason=str(e)[:200]));print('GAP',league,str(e),flush=True)
assert len(series)>=2,(len(series),gaps)
p=pathlib.Path('historical-data/honors/retired-numbers.json')
if p.exists():assert set(json.loads(p.read_text())['series'])<=set(series)
p.write_text(json.dumps(dict(source='Wikipedia contributors',license='CC BY-SA 4.0',licenseUrl='https://creativecommons.org/licenses/by-sa/4.0/',note='Numeric source-listed honors only, not a guaranteed complete list of currently unavailable jerseys. Non-numeric banners excluded. Scheduled, former and unofficial honors separated; symbolic numeric honors can still require source confirmation.',requested=len(SPECS),series=series,gaps=gaps),ensure_ascii=False,separators=(',',':'))+'\n')
print('VALIDATED',len(series),'leagues',sum(len(s['rows']) for s in series.values()),'honor records')
