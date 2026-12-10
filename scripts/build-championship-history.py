#!/usr/bin/env python3
"""Derive World Series results from existing attributed Lahman franchise records."""
import collections,json,pathlib
root=pathlib.Path('historical-data')
index=json.loads((root/'mlb/teams-index.json').read_text())
seasons=collections.defaultdict(list)
for franchise,name,aliases in index:
    d=json.loads((root/'mlb/franchises'/f'{franchise}.json').read_text())
    assert d['id']==franchise
    for s in d['seasons']:
        if 1903<=s['year']<=2025 and s['league'] in ('AL','NL'):
            seasons[s['year']].append((franchise,name,aliases,s))
rows=[]
for y in range(1903,2026):
    winners=[r for r in seasons[y] if r[3]['worldSeries']=='Y']
    if y in (1904,1994):
        assert not winners,(y,winners)
        continue
    assert len(winners)==1,(y,len(winners))
    fid,name,aliases,s=winners[0]
    losers=[r for r in seasons[y] if r[3]['league']!=s['league'] and r[3]['pennant']=='Y']
    assert len(losers)==1,(y,len(losers))
    rows.append(dict(year=y,winner=s['name'],runnerUp=losers[0][3]['name'],franchise=fid,franchiseName=name,aliases=aliases))
assert len(rows)==121
counts=collections.Counter(r['franchise'] for r in rows)
assert counts['NYY']==27 and counts['BOS']==9 and counts['STL']==11,counts
assert next(r for r in rows if r['year']==2004)['winner']=='Boston Red Sox'
assert next(r for r in rows if r['year']==1903)['winner']=='Boston Americans'
p=root/'championships/mlb.json';p.parent.mkdir(parents=True,exist_ok=True)
p.write_text(json.dumps(dict(source='SABR Lahman existing franchise archive',sourceUrl='https://sabr.org/lahman-database/',license='CC BY-SA 3.0',licenseUrl='https://creativecommons.org/licenses/by-sa/3.0/',through=2025,excludedNoSeries=[1904,1994],rows=rows),ensure_ascii=False,separators=(',',':'))+'\n')
print('Validated',len(rows),'World Series; Yankees',counts['NYY'],'Red Sox',counts['BOS'],'Cardinals',counts['STL'])
