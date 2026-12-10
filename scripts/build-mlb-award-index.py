#!/usr/bin/env python3
"""Build searchable MLB award index from already licensed, checked-in Lahman shards."""
import collections,json,pathlib
root=pathlib.Path('historical-data/mlb')
manifest=json.loads((root/'manifest.json').read_text())
series=collections.defaultdict(list);seen=set()
for path in sorted((root/'players').glob('*.json')):
    for pid,p in json.loads(path.read_text()).items():
        assert p['identity']['id']==pid
        for a in p.get('awards',[]):
            award=a.get('awardID');year=int(a['yearID']);league=a.get('lgID') or 'Not supplied'
            if not award or not 1871<=year<=manifest['through']:continue
            key=(pid,award,year,league)
            if key in seen:continue
            seen.add(key)
            series[award].append(dict(year=year,player=p['identity']['name'],id=pid,league=league,tie=a.get('tie') or None))
def count(award,pid):
    return sum(r['id']==pid for r in series[award])
assert count('Most Valuable Player','bondsba01')==7
assert count('Cy Young Award','clemero02')==7
assert count('Rookie of the Year','robinja02')==1
assert count('Gold Glove','maddugr01')==18
assert count('World Series MVP','ortizda01')==1
for award,rows in series.items():rows.sort(key=lambda r:(-r['year'],r['league'],r['player']))
assert len(series)>=15 and len(seen)>=3000,(len(series),len(seen))
out=dict(source=manifest['source'],copyright=manifest['copyright'],sourceUrl=manifest['sourceUrl'],license=manifest['license'],licenseUrl=manifest['licenseUrl'],through=manifest['through'],note='Source award rows only. League and stable Lahman player IDs retained; no inferred team assignments. Awards have different historical start dates and may be incomplete.',series=dict(sorted(series.items())),records=len(seen))
p=pathlib.Path('historical-data/awards/mlb.json');p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(out,ensure_ascii=False,separators=(',',':'))+'\n')
print('VALIDATED',len(series),'award types',len(seen),'award rows')
