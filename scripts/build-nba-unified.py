#!/usr/bin/env python3
"""Choose one NBA source per canonical player/season/type, preserving provenance.
NBA Stats counting totals replace box-score sums for overlapping modern seasons.
This does not create missing early BAA franchises or repair disputed source data.
"""
import collections,datetime,json,pathlib
ROOT=pathlib.Path('historical-data');OUT=ROOT/'nba-unified'
def load_players(directory):
    out={}
    for f in (ROOT/directory/'players').glob('*.json'):out.update(json.loads(f.read_text()))
    return out
source=load_players('nba-all');modern=load_players('nba');assert source and modern
shards=collections.defaultdict(dict);index=[];replaced=0;issues=[]
for pid in sorted(set(source)|set(modern)):
    old=source.get(pid,{});new=modern.get(pid,{});p={k:v for k,v in (old or new).items() if k not in ['seasons','totals']}
    p['id']=pid;p['name']=new.get('name') or old['name'];p['aliases']=sorted({x['name'] for x in [old,new] if x.get('name')});groups=collections.defaultdict(list)
    for r in old.get('seasons',[]):groups[(r['year'],r['type'])].append({**r,'source':'Eoin Moore box scores'})
    preferred=collections.defaultdict(list)
    for r in new.get('seasons',[]):preferred[(r['year'],r['type'])].append({**r,'source':'NBA Stats season totals'})
    for key,rows in preferred.items():
        if key in groups:replaced+=1
        groups[key]=rows
    rows=[r for key,values in sorted(groups.items()) for r in values];p['seasons']=rows;p['totals']={}
    for kind in ['regularseason','playoffs']:
        metrics=[r['stats'] for r in rows if r['type']==kind]
        if not metrics:continue
        keys=set().union(*(set(r) for r in metrics));p['totals'][kind]={k:sum(r[k] for r in metrics) if all(isinstance(r.get(k),(int,float)) for r in metrics) else None for k in sorted(keys)}
    p['coverageNote']='NBA Stats preferred where a player-season is available; other seasons use source box-score coverage. Early-era records and franchise coverage remain incomplete. Each row identifies its source.'
    if p.get('sourceDiscrepancies'):issues.extend(p['sourceDiscrepancies'])
    shards[pid[-2:].zfill(2)][pid]=p;ys=[r['year'] for r in rows];index.append([pid,p['name'],p.get('position',''),min(ys),max(ys)])
by_name={p['name']:p for shard in shards.values() for p in shard.values()}
assert by_name['Michael Jordan']['totals']['regularseason']['pts']==32292
assert by_name['Bill Russell']['totals']['regularseason']['pts']==14522
lebron=by_name['LeBron James'];season=[r for r in lebron['seasons'] if r['year']==2022 and r['type']=='regularseason'];assert len(season)==1 and season[0]['source']=='NBA Stats season totals';assert season[0]['stats']['pts']==1695
assert by_name['Wilt Chamberlain']['totals']['regularseason']['pts']==31417 and by_name['Wilt Chamberlain']['sourceDiscrepancies']
OUT.mkdir(parents=True,exist_ok=True);(OUT/'players').mkdir(exist_ok=True)
for key,d in shards.items():(OUT/'players'/f'{key}.json').write_text(json.dumps(d,separators=(',',':'),ensure_ascii=False,allow_nan=False))
(OUT/'players-index.json').write_text(json.dumps(sorted(index,key=lambda x:x[1]),separators=(',',':')))
(OUT/'teams-index.json').write_text('[]')
manifest={'league':'NBA-UNIFIED','players':len(index),'teams':0,'source':'Eoin Moore historical box scores (CC0) and NBA Stats via SportsDataverse (CC BY 4.0)','license':'Mixed source attribution; see source manifests','sourceUrl':'https://github.com/sportsdataverse/hoopR-nba-stats-data','sourceManifests':['../nba-all/manifest.json','../nba/manifest.json'],'retrievedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'replacedPlayerSeasonTypes':replaced,'playerSeasons':sorted(collections.Counter(r['year'] for sh in shards.values() for p in sh.values() for r in p['seasons']).items()),'teamSeasons':[],'discrepancies':issues,'note':'One source per canonical NBA player ID / ending year / season type. NBA Stats modern totals supersede the box-score source, including 2021–22. No name-based matching. Early BAA/NBA records remain partial. Known Wilt Chamberlain discrepancy retained. This archive indexes players; franchise tables remain in their original source archives.','validated':['Michael Jordan 32292 regular-season points','Bill Russell 14522 regular-season points','LeBron James 2021–22: 1695 points from NBA Stats','Wilt 31417 source points retained with explicit 31419 reference discrepancy']}
(OUT/'manifest.json').write_text(json.dumps(manifest,separators=(',',':')))
print('Unified NBA',len(index),'players;',replaced,'overlapping season/type groups replaced by NBA Stats')
