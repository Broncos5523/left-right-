#!/usr/bin/env python3
"""Import CC BY-SA major-selector records directly from their public source."""
import collections,hashlib,json,pathlib,re,urllib.request
from bs4 import BeautifulSoup
url='https://en.wikipedia.org/wiki/College_football_national_championships_in_NCAA_Division_I_FBS'
with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'ManCaveSportsBook historical research (personal noncommercial archive)'}),timeout=60) as r:
    raw=r.read(8000000)
soup=BeautifulSoup(raw,'html.parser')
table=next((t for t in soup.select('table.wikitable') if 'Champion(s)' in t.get_text(' ',strip=True)[:250] and 'Selector' in t.get_text(' ',strip=True)[:250] and '1869' in t.get_text(' ',strip=True)[:350]),None)
assert table is not None,'Major-selector table missing'
for tag in table.select('sup.reference, sup, .reference, .sortkey'):tag.decompose()
def clean(t):return re.sub(r'\s+',' ',t.get_text(' ',strip=True)).strip()
rows=[];year=None;seen=set()
for tr in table.find_all('tr'):
    cells=tr.find_all(['th','td'],recursive=False)
    if not cells:continue
    first=clean(cells[0])
    if re.fullmatch(r'\d{4}',first):
        year=int(first);cells=cells[1:]
    if year is None or year==1871 or year>2025:continue
    if len(cells)!=4:raise ValueError((year,[clean(t) for t in cells]))
    school,record,coach,selectors=map(clean,cells)
    assert school and selectors,(year,school,selectors)
    key=(year,school);assert key not in seen,key;seen.add(key)
    tokens={s.strip() for s in selectors.split(',')}
    ap='AP' in tokens
    coaches=('UP' in tokens if 1950<=year<=1957 else 'UPI' in tokens if 1958<=year<=1990 else 'USAT/CNN' in tokens if 1991<=year<=1996 else 'USAT/ESPN' in tokens if 1997<=year<=2004 else 'USAT' in tokens if year>=2005 else False)
    bcs='BCS' in tokens;cfp='CFP' in tokens
    consensus=year>=1950 and bool(cells[3].find(['b','strong']))
    retroactive=bool(cells[3].find(['i','em']))
    status='vacated' if 'vacated' in school.lower() else 'none' if school.lower()=='none' else 'selected'
    if status=='vacated':school='Vacated'
    rows.append(dict(year=year,school=school,record=record,coach=coach,selectors=selectors,ap=ap,coaches=coaches,bcs=bcs,cfp=cfp,consensus=consensus,retroactive=retroactive,notes='See source table for selector-specific footnotes.',status=status))
assert len(rows)>=380,len(rows)
assert {r['year'] for r in rows}==set(range(1869,2026))-{1871}
for field,first,last in [('ap',1936,2025),('coaches',1950,2025),('bcs',1998,2013),('cfp',2014,2025)]:
    selected=collections.Counter(r['year'] for r in rows if r[field])
    assert set(selected)==set(range(first,last+1)),(field,sorted(set(range(first,last+1))-set(selected)))
    assert max(selected.values())==1,(field,selected)
def has(y,school,field,status='selected'):
    return any(r['year']==y and r['school']==school and r[field] and r['status']==status for r in rows)
assert has(1990,'Georgia Tech','coaches') and not has(1990,'Colorado','coaches')
assert has(1997,'Michigan','ap') and has(1997,'Nebraska','coaches')
assert has(2003,'USC','ap') and has(2003,'LSU','bcs')
assert has(2004,'Vacated','bcs','vacated') and has(2004,'USC','ap')
assert has(2017,'UCF','selectors') and has(2025,'Indiana','cfp')
rows.sort(key=lambda r:(r['year'],r['school']))
out=dict(source='Wikipedia contributors, major-selector table',sourceUrl=url,originalUrl=url,license='CC BY-SA 4.0',licenseUrl='https://creativecommons.org/licenses/by-sa/4.0/',sourceSha256=hashlib.sha256(raw).hexdigest(),through=2025,noGames=[1871],rows=rows)
p=pathlib.Path('historical-data/championships/college-football.json');p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(out,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
print('Validated',len(rows),'selector rows across',len({r['year'] for r in rows}),'seasons')
