#!/usr/bin/env python3
"""Preserve source season rosters. Never infer a person identity from a name."""
import collections,concurrent.futures,csv,datetime,hashlib,io,json,pathlib,re,time,urllib.request
ROOT=pathlib.Path('historical-data');OUT=ROOT/'nfl-rosters';CACHE=pathlib.Path('/tmp/mcsb-rosters-source');CACHE.mkdir(exist_ok=True)
BASE='https://github.com/nflverse/nflverse-data/releases/download/rosters/'
def get(year):
    path=CACHE/f'roster_{year}.csv';url=BASE+path.name
    if not path.exists():
        for attempt in range(3):
            try:path.write_bytes(urllib.request.urlopen(url,timeout=60).read());break
            except Exception:
                if attempt==2:raise
                time.sleep(1)
    raw=path.read_bytes();rows=list(csv.DictReader(io.StringIO(raw.decode('utf-8-sig'))))
    assert rows and all(int(r['season'])==year for r in rows),year
    return year,rows,{'year':year,'url':url,'sha256':hashlib.sha256(raw).hexdigest(),'bytes':len(raw),'sourceRows':len(rows)}
def save(path,obj):path.parent.mkdir(parents=True,exist_ok=True);path.write_text(json.dumps(obj,separators=(',',':'),ensure_ascii=False,allow_nan=False))
players={};years=[];sources=[];team_index=[];total=0;duplicates=0
last_year=datetime.date.today().year
with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
 for year,rows,meta in sorted(pool.map(get,range(1920,last_year+1))):
    teams=collections.defaultdict(list);seen=set()
    for r in rows:
        name=r['full_name'].strip() or ' '.join(x for x in [r['first_name'].strip(),r['last_name'].strip()] if x);team=r['team'];gsis=r['gsis_id'].strip();assert name and re.fullmatch('[A-Z0-9-]{1,8}',team),(year,r)
        # Historical entries often omit every canonical ID. Those stay scoped to
        # this source year/team record, including distinct same-name teammates.
        signature=json.dumps(r,sort_keys=True);digest=hashlib.sha256(signature.encode()).hexdigest()
        if digest in seen:duplicates+=1;continue
        seen.add(digest);pid='gsis-'+gsis if re.fullmatch(r'\d{2}-\d+',gsis) else f'row-{year}-{team}-{digest[:16]}'
        entry={'sourceRecord':digest[:16],'year':year,'team':team,'name':name,'position':r['position'],'historicalPosition':r['depth_chart_position'],'jerseyAsReported':r['jersey_number'] or None,'birthDate':r['birth_date'] or None,'heightInches':r['height'] or None,'weightPounds':r['weight'] or None,'college':r['college'] or None,'headshot':r['headshot_url'] or None,'gsisId':gsis or None,'espnId':r['espn_id'] or None,'pfrId':r['pfr_id'] or None}
        p=players.setdefault(pid,{'id':pid,'name':name,'identityType':'canonical GSIS' if re.fullmatch(r'\d{2}-\d+',gsis) else 'source season/team record; career linkage unavailable','seasons':[]})
        p['seasons'].append(entry);teams[team].append({'id':pid,'name':name,'position':entry['position'],'historicalPosition':entry['historicalPosition'],'sourceRecord':entry['sourceRecord']});total+=1
    years.append([year,len(rows),len(teams)]);sources.append(meta)
    for team,rs in teams.items():team_index.append([f'{year}-{team}',f'{team} {year} roster',[],year,year])
    save(OUT/'years'/f'{year}.json',{'year':year,'teams':dict(teams),'sourceUrl':meta['url'],'sourceSha256':meta['sha256']})
identity_conflicts=[]
for pid,p in list(players.items()):
    dates={r['birthDate'] for r in p['seasons'] if r['birthDate']}
    if len(dates)>1:
        identity_conflicts.append({'sourceId':pid,'conflictingBirthDates':sorted(dates),'action':'all records retained separately; no cross-season person merge'})
        del players[pid]
        for r in p['seasons']:
            digest=hashlib.sha256(json.dumps(r,sort_keys=True).encode()).hexdigest();rid=f"row-{r['year']}-{r['team']}-{digest[:16]}"
            players[rid]={'id':rid,'name':r['name'],'identityType':'source row; canonical ID has conflicting birth dates','seasons':[r]}
            d=json.loads((OUT/'years'/f"{r['year']}.json").read_text())
            for row in d['teams'][r['team']]:
                if row['id']==pid and row['sourceRecord']==r['sourceRecord']:row['id']=rid
            save(OUT/'years'/f"{r['year']}.json",d)
shards=collections.defaultdict(dict);index=[]
for pid,p in players.items():
    p['aliases']=sorted({r['name'] for r in p['seasons']});dates={r['birthDate'] for r in p['seasons'] if r['birthDate']}
    assert len(dates)<=1,('Conflicting birth dates under canonical ID',pid,dates)
    ys=[r['year'] for r in p['seasons']];index.append([pid,p['name'],p['identityType'],min(ys),max(ys)])
    shards[hashlib.sha256(pid.encode()).hexdigest()[:2]][pid]=p
for k,d in shards.items():save(OUT/'players'/f'{k}.json',d)
save(OUT/'players-index.json',index);save(OUT/'teams-index.json',team_index)
manifest={'league':'NFL-ROSTERS','source':'nflverse contributors; season rosters','sourceUrl':'https://github.com/nflverse/nflverse-data/releases/tag/rosters','license':'CC BY 4.0','licenseUrl':'https://creativecommons.org/licenses/by/4.0/','retrievedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'firstYear':1920,'lastYear':last_year,'records':total,'identities':len(players),'teamSeasons':len(team_index),'years':years,'files':sources,'identityConflicts':identity_conflicts,'exactDuplicateRowsExcluded':duplicates,'note':'Roster records are not individual statistics. Only valid GSIS IDs link across seasons. Entries without canonical IDs remain separate season/team records; identical names are never assumed to be one person. Source team codes are retained, with no guessed franchise or league continuity. Historical jersey zero may mean unreported.'}
save(OUT/'manifest.json',manifest)
for y,name,team in [(1920,'Jim Thorpe','CAN'),(1946,'Otto Graham','CLE'),(1960,'Frank Tripucka','DEN'),(1998,'John Elway','DEN')]:
    d=json.loads((OUT/'years'/f'{y}.json').read_text());assert any(r['name']==name for r in d['teams'].get(team,[])),(y,name,team)
print('Validated rosters',len(years),'seasons;',total,'records;',len(players),'source identities;',len(team_index),'team-seasons')
