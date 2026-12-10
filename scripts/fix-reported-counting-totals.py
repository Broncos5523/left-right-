#!/usr/bin/env python3
"""Correct derived totals in published WNBA/NCAA archives; preserve source rows."""
import collections,datetime,json,pathlib
from historical_counting import extract,combine
ROOT=pathlib.Path('historical-data')
for league in ['wnba','ncaab']:
    base=ROOT/league;teams=collections.defaultdict(lambda:collections.defaultdict(list));changed=0
    for f in (base/'players').glob('*.json'):
        shard=json.loads(f.read_text())
        for pid,p in shard.items():
            rows=[extract(r['stats']) for r in p['seasons']];totals=combine(rows)
            p['reportedCountingTotals']=totals;p['reportedCountingMethod']='Only explicitly reported counting totals; gamesPlayed is a count even when grouped under averages. Season averages, percentages and efficiency values are never added. Totals cover supplied seasons; postseason identity is not inferred.'
            for r,values in zip(p['seasons'],rows):teams[r['teamId']][pid].append((p['name'],values))
            changed+=1
        f.write_text(json.dumps(shard,separators=(',',':'),ensure_ascii=False,allow_nan=False))
    for tid,players in teams.items():
        file=base/'teams'/f'{tid}.json'
        if not file.exists():continue
        t=json.loads(file.read_text());leaders=collections.defaultdict(list)
        for pid,rows in players.items():
            for k,v in combine([r[1] for r in rows]).items():
                if v is not None and v>0:leaders[k].append([pid,rows[-1][0],v])
        t['leaders']={k:sorted(v,key=lambda r:(-r[2],r[1]))[:100] for k,v in leaders.items()};small=ROOT/'counting-leaders'/league/f'{tid}.json';small.parent.mkdir(parents=True,exist_ok=True);small.write_text(json.dumps({'teamId':tid,'leaders':t['leaders'],'revision':2},separators=(',',':'),ensure_ascii=False,allow_nan=False));file.write_text(json.dumps(t,separators=(',',':'),ensure_ascii=False,allow_nan=False))
    manifest=json.loads((base/'manifest.json').read_text());manifest['countingTotalsRevision']=2;manifest['countingTotalsDerivedAt']=datetime.datetime.now(datetime.timezone.utc).isoformat();manifest['countingTotalsNote']='Explicit totals:points, totals:assists and other counting totals now included. Season averages are excluded. Source season identity remains reported, not a guessed regular-season/postseason split.';(base/'manifest.json').write_text(json.dumps(manifest,separators=(',',':')))
    print(league,'derived player totals corrected',changed)
def read(l,pid):return json.loads((ROOT/l/'players'/f'{pid[-2:]}.json').read_text())[pid]
assert read('wnba','585')['reportedCountingTotals']['totalpoints']==10646
assert read('wnba','585')['reportedCountingTotals']['fg3m']==1447
assert read('ncaab','32284')['reportedCountingTotals']['totalpoints']==2635
assert read('ncaab','32284')['reportedCountingTotals']['fg3m']==414
print('Verified Diana Taurasi 10,646 points / 1,447 threes; Stephen Curry 2,635 points / 414 threes')
