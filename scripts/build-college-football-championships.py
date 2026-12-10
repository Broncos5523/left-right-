#!/usr/bin/env python3
"""Import attributed major-selector college football title records; no production changes."""
import csv,io,json,pathlib,urllib.request,hashlib,collections
url='https://aidb.si/d/college-football-national-champions.csv'
with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'MCSB historical research archive'}),timeout=60) as r:
    raw=r.read(1000000)
reader=csv.DictReader(io.StringIO(raw.decode('utf-8-sig')))
required={'id','season','champion','record','coach','selectors','ap','coaches_poll','bcs','cfp','consensus','retroactive','notes'}
assert required.issubset(reader.fieldnames or []),reader.fieldnames
def flag(v):
    s=str(v).strip().lower()
    assert s in ('true','false','yes','no','1','0',''),v
    return s in ('true','yes','1')
rows=[];seen=set()
for r in reader:
    y=int(r['season']);name=r['champion'].strip();key=(y,name)
    if y>2025:continue
    assert name and key not in seen and r['selectors'].strip(),key
    seen.add(key)
    rows.append(dict(year=y,school=name,record=r['record'],coach=r['coach'],selectors=r['selectors'],ap=flag(r['ap']),coaches=flag(r['coaches_poll']),bcs=flag(r['bcs']),cfp=flag(r['cfp']),consensus=flag(r['consensus']),retroactive=flag(r['retroactive']),notes=r['notes'],status='vacated' if name.lower()=='vacated' else 'none' if name.lower()=='none' else 'selected'))
assert len(rows)>=380,len(rows)
assert {r['year'] for r in rows}==set(range(1869,2026))-{1871}
for field,first,last in [('ap',1936,2025),('coaches',1950,2025),('bcs',1998,2013),('cfp',2014,2025)]:
    selected=collections.Counter(r['year'] for r in rows if r[field])
    assert set(selected)==set(range(first,last+1)),(field,selected)
    assert max(selected.values())==1,(field,selected)
def has(y,school,field,status='selected'):
    return any(r['year']==y and r['school']==school and r[field] and r['status']==status for r in rows)
assert has(1997,'Michigan','ap') and has(1997,'Nebraska','coaches')
assert has(2003,'USC','ap') and has(2003,'LSU','bcs')
assert has(2004,'Vacated','bcs','vacated') and has(2004,'USC','ap')
assert has(2017,'UCF','selectors') and has(2025,'Indiana','cfp')
rows.sort(key=lambda r:(r['year'],r['school']))
out=dict(source='AIDb dataset derived from Wikipedia contributors',sourceUrl='https://aidb.si/d/college-football-national-champions',originalUrl='https://en.wikipedia.org/wiki/College_football_national_championships_in_NCAA_Division_I_FBS',license='CC BY-SA 4.0',licenseUrl='https://creativecommons.org/licenses/by-sa/4.0/',sourceSha256=hashlib.sha256(raw).hexdigest(),through=2025,noGames=[1871],rows=rows)
p=pathlib.Path('historical-data/championships/college-football.json');p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(out,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
print('Validated',len(rows),'selector rows across',len({r['year'] for r in rows}),'seasons')
