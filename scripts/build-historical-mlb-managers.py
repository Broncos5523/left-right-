#!/usr/bin/env python3
"""Build MLB manager season and career records from the same licensed Lahman source."""
import collections,csv,io,json,pathlib,urllib.request
BASE='https://raw.githubusercontent.com/corbtastik/lahman-baseball-db/main/'
root=pathlib.Path('historical-data/mlb')
manifest=json.loads((root/'manifest.json').read_text())
def load(name):
    with urllib.request.urlopen(BASE+name+'.csv',timeout=90) as r:return list(csv.DictReader(io.TextIOWrapper(r,encoding='utf-8-sig')))
people={r['playerID']:r for r in load('People')}
teams={(r['yearID'],r['lgID'],r['teamID']):r for r in load('Teams')}
records=collections.defaultdict(list)
for r in load('Managers'):
    pid=r['playerID'];y=int(r['yearID']);t=teams.get((r['yearID'],r['lgID'],r['teamID']),{})
    g,w,l=(int(r[k]) for k in ('G','W','L'))
    assert g>=w+l and min(g,w,l)>=0
    if y>manifest['through']:continue
    records[pid].append(dict(year=y,league=r['lgID'],team=t.get('name') or r['teamID'],teamId=r['teamID'],franchiseId=t.get('franchID'),stint=r.get('inseason'),games=g,wins=w,losses=l,rank=int(r['rank']) if r.get('rank','').isdigit() else None,playerManager=r.get('plyrMgr')=='Y'))
awards=collections.defaultdict(list)
for r in load('AwardsManagers'):
    if int(r['yearID'])<=manifest['through']:awards[r['playerID']].append(dict(year=int(r['yearID']),award=r['awardID'],league=r['lgID']))
out=[]
for pid,rows in records.items():
    p=people.get(pid,{})
    name=' '.join(filter(None,[p.get('nameFirst'),p.get('nameLast')])) or pid
    rows.sort(key=lambda r:(r['year'],r['stint'] or ''))
    sums={k:sum(r[k] for r in rows) for k in ('games','wins','losses')}
    out.append(dict(id=pid,name=name,first=rows[0]['year'],last=rows[-1]['year'],career=sums,seasons=rows,awards=awards[pid]))
out.sort(key=lambda r:(-r['career']['wins'],r['name']))
byid={r['id']:r for r in out}
assert byid['mackco01']['career']['wins']==3731
assert byid['larusto01']['career']['wins']==2898
assert byid['torrejo01']['career']['wins']==2322
# Managerial credit conventions differ; do not change source stints to match another provider.
for pid,official in [('larusto01',2902),('torrejo01',2326)]:
    byid[pid]['comparison']={'officialMLBWins':official,'sourceStintWins':byid[pid]['career']['wins'],'sourceUrl':'https://www.mlb.com/news/managers-with-2000-career-wins'}
assert len(out)>600 and sum(len(r['seasons']) for r in out)>3000
p=pathlib.Path('historical-data/coaches');p.mkdir(exist_ok=True)
(p/'mlb-managers.json').write_text(json.dumps(dict(source=manifest['source'],sourceUrl=manifest['sourceUrl'],license=manifest['license'],licenseUrl=manifest['licenseUrl'],copyright=manifest['copyright'],through=manifest['through'],note='Regular-season managerial stints only. Source-stint totals can differ from MLB career credit; documented comparisons are stored separately. Multiple stints per year are retained. Team rank does not imply a manager finished the season; postseason titles not inferred.',managers=out),ensure_ascii=False,separators=(',',':'))+'\n')
print('VALIDATED',len(out),'managers',sum(len(r['seasons']) for r in out),'managerial stints')
