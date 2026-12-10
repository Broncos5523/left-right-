#!/usr/bin/env python3
"""Attributed ABA standings, champions and venue names from Wikipedia revisions.
No player statistic tables are represented by this archive.
"""
import collections,concurrent.futures,datetime,hashlib,json,pathlib,re,urllib.parse,urllib.request
from html.parser import HTMLParser
ROOT=pathlib.Path('historical-data/aba')
class Tables(HTMLParser):
    def __init__(self):super().__init__();self.depth=0;self.tables=[];self.rows=None;self.row=None;self.cell=None;self.ignore=0
    def handle_starttag(self,t,a):
        if t=='table':
            self.depth+=1
            if self.depth==1:self.rows=[]
        if self.depth==1:
            if t=='tr':self.row=[]
            if t in ['td','th']:self.cell=[]
            if t in ['style','script','sup']:self.ignore+=1
    def handle_endtag(self,t):
        if self.depth==1:
            if t in ['style','script','sup'] and self.ignore:self.ignore-=1
            if t in ['td','th'] and self.cell is not None:
                if self.row is not None:self.row.append(re.sub(r'\s+',' ',''.join(self.cell)).strip())
                self.cell=None
            if t=='tr' and self.row is not None:self.rows.append(self.row);self.row=None
            if t=='table':self.tables.append(self.rows)
        if t=='table':self.depth-=1
    def handle_data(self,s):
        if self.depth==1 and self.cell is not None and not self.ignore:self.cell.append(s)
def get(year):
    page=f'{year-1}–{str(year)[-2:]} ABA season';q=urllib.parse.urlencode({'action':'parse','page':page,'prop':'text|revid','format':'json','origin':'*'})
    with urllib.request.urlopen(urllib.request.Request('https://en.wikipedia.org/w/api.php?'+q,headers={'User-Agent':'ManCaveSportsBook/2.0 historical research (personal project)'}),timeout=45) as r:d=json.load(r)
    assert 'parse' in d,d
    p=d['parse'];parser=Tables();parser.feed(p['text']['*']);standings=[];venues=[];champion=None;runner=None
    for table in parser.tables:
        for i,row in enumerate(table):
            if row[:3]==['Team','W','L']:
                for r in table[i+1:]:
                    if len(r)<3 or not r[1].isdigit() or not r[2].isdigit():continue
                    name=re.sub(r'^\s*[a-z]\s*[-–]\s*','',r[0]).strip();standings.append({'team':name,'W':int(r[1]),'L':int(r[2]),'pct':r[3] if len(r)>3 else None})
            if row[:3]==['Division','Team','City']:
                for r in table[i+1:]:
                    if len(r)==5:r=r[1:]
                    if len(r)==4:venues.append({'team':r[0],'city':r[1],'arena':r[2],'capacityAsReported':r[3]})
            if len(row)==2 and row[0]=='Champions':champion=row[1]
            if len(row)==2 and row[0].strip()=='Runners-up':runner=row[1]
    standings=list({r['team']:r for r in standings}.values())
    assert len(standings)>=7,(year,'Standings missing',standings)
    assert sum(r['W'] for r in standings)==sum(r['L'] for r in standings),(year,'Unbalanced standings')
    assert champion,(year,'Champion not identified')
    if year==1976:assert champion=='New York Nets' and runner=='Denver Nuggets'
    return {'endingYear':year,'standings':standings,'champion':champion,'runnerUp':runner,'venues':venues,'sourceUrl':'https://en.wikipedia.org/w/index.php?oldid='+str(p['revid']),'sourceRevision':p['revid'],'sourcePage':p['title'],'sourceSha256':hashlib.sha256(p['text']['*'].encode()).hexdigest()}
with concurrent.futures.ThreadPoolExecutor(max_workers=3) as ex:seasons=list(ex.map(get,range(1968,1977)))
ROOT.mkdir(parents=True,exist_ok=True)
data={'league':'ABA','seasons':seasons,'source':'Wikipedia contributors; cited article revisions include the underlying historical references','license':'CC BY-SA 4.0','licenseUrl':'https://creativecommons.org/licenses/by-sa/4.0/','retrievedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'note':'Standings and named venues, 1967–1976. Team names retain season identity; relocation aliases are not guessed. No individual player season or career statistics in this archive.'}
(ROOT/'leagues.json').write_text(json.dumps(data,separators=(',',':'),ensure_ascii=False))
print('ABA',len(seasons),'seasons',sum(len(x['standings']) for x in seasons),'team-seasons')
