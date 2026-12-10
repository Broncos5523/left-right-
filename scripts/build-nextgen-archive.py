#!/usr/bin/env python3
"""Snapshot publicly released NFL Next Gen tables; preserve weekly scope."""
import collections,concurrent.futures,csv,datetime,gzip,hashlib,io,json,pathlib,urllib.request
BASE='https://github.com/nflverse/nflverse-data/releases/download/nextgen_stats/'
ROOT=pathlib.Path('historical-data/nextgen');years=collections.defaultdict(dict);sources={}
def get(kind):
    url=BASE+'ngs_'+kind+'.csv.gz'
    with urllib.request.urlopen(url,timeout=120) as r:raw=r.read()
    rows=list(csv.DictReader(io.StringIO(gzip.decompress(raw).decode('utf-8-sig'))))
    assert rows and {'season','season_type','week','player_gsis_id','team_abbr'}.issubset(rows[0])
    seen=set()
    for r in rows:
        key=tuple(r[k] for k in ['season','season_type','week','player_gsis_id','team_abbr']);assert key not in seen,('Duplicate NGS identity',kind,key);seen.add(key)
    return kind,url,raw,rows
with concurrent.futures.ThreadPoolExecutor(max_workers=3) as ex:
    for kind,url,raw,rows in ex.map(get,['passing','rushing','receiving']):
        sources[kind]={'sourceUrl':url,'sha256':hashlib.sha256(raw).hexdigest(),'rows':len(rows)}
        for r in rows:
            year=int(r['season']);years[year].setdefault(kind,[]).append(r)
ROOT.mkdir(parents=True,exist_ok=True)
now=datetime.datetime.now(datetime.timezone.utc).isoformat()
for y,d in years.items():(ROOT/f'{y}.json').write_text(json.dumps({'season':y,'retrievedAt':now,'tables':d},separators=(',',':')))
with urllib.request.urlopen(BASE+'timestamp.json',timeout=30) as r:updated=json.load(r)
(ROOT/'manifest.json').write_text(json.dumps({'source':'NFL Next Gen Stats via nflverse','license':'CC BY 4.0','sourceUrl':'https://github.com/nflverse/nflverse-data/releases/tag/nextgen_stats','retrievedAt':now,'upstreamTimestamp':updated,'years':sorted(years),'files':sources,'note':'Released season / weekly observations, not a live tracking feed. Week 0 is an upstream season aggregate. Averages and rates are displayed, never summed.'},separators=(',',':')))
print('NGS',min(years),max(years),{k:v['rows'] for k,v in sources.items()})
