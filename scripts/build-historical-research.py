#!/usr/bin/env python3
"""Import attributed draft snapshots and index already-published honors."""
import collections,csv,datetime,hashlib,io,json,pathlib,urllib.request
ROOT=pathlib.Path('historical-data');OUT=ROOT/'nfl-draft'
URL='https://github.com/nflverse/nflverse-data/releases/download/draft_picks/draft_picks.csv'
with urllib.request.urlopen(URL,timeout=120) as r:raw=r.read()
rows=list(csv.DictReader(io.StringIO(raw.decode('utf-8-sig'))))
assert {'season','pick','pfr_player_id','pfr_player_name','pass_yards','hof'}.issubset(rows[0]),'Draft schema changed'
def n(v):
    try:return float(v) if '.' in v else int(v)
    except (ValueError,TypeError):return None
def save(path,d):
    path.parent.mkdir(parents=True,exist_ok=True);path.write_text(json.dumps(d,separators=(',',':'),ensure_ascii=False))
years=collections.defaultdict(list);players={};seen=set()
STATS=['games','pass_completions','pass_attempts','pass_yards','pass_tds','pass_ints','rush_atts','rush_yards','rush_tds','receptions','rec_yards','rec_tds','def_solo_tackles','def_ints','def_sacks']
for r in rows:
    year=n(r['season']);pick=n(r['pick']);pid=r['pfr_player_id'];name=r['pfr_player_name']
    assert year and pick and name
    key=(year,pick);assert key not in seen,('Duplicate draft pick',key);seen.add(key)
    entry={'year':year,'round':n(r['round']),'pick':pick,'team':r['team'],'id':pid or f'draft-{year}-{pick}','name':name,'position':r['position'],'college':r['college']}
    years[year].append(entry)
    if not pid:continue
    p=players.setdefault(pid,{'id':pid,'name':name,'gsisId':r['gsis_id'] or None,'position':r['position'],'drafts':[],'careerSnapshot':{k:n(r[k]) for k in STATS},'lastPlayed':n(r['to']),'honors':{'hallOfFame':r['hof']=='TRUE','firstTeamAllPro':n(r['allpro']),'proBowls':n(r['probowls'])}})
    assert p['name']==name,('Conflicting PFR identity',pid)
    assert p['careerSnapshot']=={k:n(r[k]) for k in STATS},('Conflicting career snapshot',pid)
    p['drafts'].append(entry)
assert min(years)==1980 and len(rows)>12000
assert players['ElwaJo00']['careerSnapshot']['pass_yards']==51475
assert players['BradTo00']['careerSnapshot']['pass_yards']==89214
assert len(players['JackBo00']['drafts'])==2
for y,d in years.items():save(OUT/'years'/f'{y}.json',d)
shards=collections.defaultdict(dict)
for pid,p in players.items():shards[pid[:2].lower()][pid]=p
for key,d in shards.items():save(OUT/'players'/f'{key}.json',d)
save(OUT/'players-index.json',sorted([[p['id'],p['name'],p['position'],min(r['year'] for r in p['drafts']),p['lastPlayed']] for p in players.values()],key=lambda x:x[1]))
save(OUT/'teams-index.json',[])
manifest={'league':'NFL-DRAFT','players':len(players),'draftPicks':len(rows),'years':sorted(years),'source':'nflverse draft picks','sourceUrl':URL,'license':'CC BY 4.0','licenseUrl':'https://github.com/nflverse/nflverse-data/blob/main/LICENSE.md','retrievedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'sourceSha256':hashlib.sha256(raw).hexdigest(),'note':'1980 onward, drafted players only. Career snapshots are reported values, not season-by-season coverage. An undrafted or pre-1980 player may be absent; FALSE Hall-of-Fame flag is not proof of ineligibility. Separate draft selections for the same PFR identity do not duplicate career totals.'}
save(OUT/'manifest.json',manifest)
honors=[]
for f in (ROOT/'mlb/players').glob('*.json'):
    for p in json.loads(f.read_text()).values():
        if p.get('hallOfFame'):honors.append({'league':'MLB','id':p['identity']['id'],'name':p['identity']['name'],'source':'Lahman','inductions':p['hallOfFame']})
for p in players.values():
    if p['honors']['hallOfFame']:honors.append({'league':'NFL','id':p['id'],'name':p['name'],'source':'nflverse draft snapshot','draftYear':min(r['year'] for r in p['drafts'])})
save(ROOT/'honors/index.json',sorted(honors,key=lambda x:(x['league'],x['name'])))
save(ROOT/'honors/manifest.json',{'source':'SABR Lahman (CC BY-SA 3.0) and nflverse (CC BY 4.0)','note':'MLB inducted people present in Lahman and NFL inductees present in the 1980+ draft snapshot. Other leagues and earlier NFL draft classes are not indexed here.','rows':len(honors)})
print(json.dumps({'draftPicks':len(rows),'players':len(players),'years':[min(years),max(years)],'honorsRows':len(honors)}))
