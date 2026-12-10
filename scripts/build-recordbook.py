#!/usr/bin/env python3
"""Coverage-bounded leaders from counting totals, without adding averages."""
import collections,datetime,json,pathlib,re
from historical_counting import extract,combine,number
ROOT=pathlib.Path('historical-data');OUT=ROOT/'recordbook'
CONFIG={
 'NFL':('nfl',{'passing_yards':'Passing yards','passing_tds':'Passing TD','rushing_yards':'Rushing yards','rushing_tds':'Rushing TD','receiving_yards':'Receiving yards','receiving_tds':'Receiving TD','receptions':'Receptions','def_sacks':'Sacks'}),
 'NBA':('nba-unified',{'pts':'Points','reb':'Rebounds','ast':'Assists','stl':'Steals','blk':'Blocks','fg3m':'Three-pointers made'}),
 'WNBA':('wnba',{'totalpoints':'Points','totalrebounds':'Rebounds','totalassists':'Assists','totalsteals':'Steals','totalblocks':'Blocks','fg3m':'Three-pointers made'}),
 'NCAAB':('ncaab',{'totalpoints':'Points','totalrebounds':'Rebounds','totalassists':'Assists','totalsteals':'Steals','totalblocks':'Blocks','fg3m':'Three-pointers made'}),
 'NCAAF':('ncaaf',{'passing:passing_yards':'Passing yards','passing:passing_touchdowns':'Passing TD','rushing:rushing_yards':'Rushing yards','rushing:rushing_touchdowns':'Rushing TD','receiving:receiving_yards':'Receiving yards','receiving:receiving_touchdowns':'Receiving TD','interceptions:interceptions':'Interceptions'})}
def save(path,d):path.parent.mkdir(parents=True,exist_ok=True);path.write_text(json.dumps(d,separators=(',',':'),ensure_ascii=False,allow_nan=False))
def ranks(rows):
    rows=sorted(rows,key=lambda x:(-x[3],x[1]))[:50];out=[];last=None;rank=0
    for i,r in enumerate(rows):
        if last!=r[3]:rank=i+1
        out.append([rank,*r]);last=r[3]
    return out
summary=[]
for league,(directory,fields) in CONFIG.items():
    base=ROOT/directory
    if not (base/'manifest.json').exists():continue
    manifest=json.loads((base/'manifest.json').read_text());season_rows=collections.defaultdict(lambda:collections.defaultdict(list));career_rows=collections.defaultdict(list);all_years=set()
    for file in (base/'players').glob('*.json'):
        for pid,p in json.loads(file.read_text()).items():
            if re.fullmatch(r'[- ]*team',p['name'],re.I):continue
            if league=='NFL':rows=[{'year':r['year'],'team':'/'.join(r.get('teams',[])),'stats':r} for r in p.get('sections',{}).get('REG',{}).get('seasons',[])]
            else:rows=[{**r,'stats':extract(r['stats']) if league in ['WNBA','NCAAB'] else r['stats']} for r in p['seasons'] if r['type']==('reported' if league in ['WNBA','NCAAB'] else 'regularseason')]
            grouped=collections.defaultdict(list)
            for r in rows:grouped[r['year']].append(r);all_years.add(r['year'])
            for year,rs in grouped.items():
                stats=combine([r['stats'] for r in rs]);teams='/'.join(sorted({r.get('team') or '—' for r in rs}))
                for key in fields:
                    v=number(stats.get(key))
                    if v is not None and v>0:season_rows[year][key].append([pid,p['name'],teams,v])
            stats=combine([r['stats'] for r in rows])
            for key in fields:
                v=number(stats.get(key))
                if v is not None and v>0:career_rows[key].append([pid,p['name'],'Archive career',v])
    note='Leaders within published counting-stat coverage, not a claim of complete all-time records. Missing inputs exclude that player/metric rather than becoming zero. NCAA/WNBA reported season types are not guessed. Averages and percentages are never summed.'
    attribution={'sourceArchive':directory,'source':manifest.get('source'),'license':manifest.get('license'),'sourceUrl':manifest.get('sourceUrl'),'note':note,'knownIssues':manifest.get('discrepancies',[]),'years':sorted(all_years)}
    for year,groups in season_rows.items():save(OUT/league/'years'/f'{year}.json',{**attribution,'league':league,'scope':'season','year':year,'categories':{k:{'label':fields[k],'rows':ranks(v)} for k,v in groups.items()}})
    save(OUT/league/'career.json',{**attribution,'league':league,'scope':'career','categories':{k:{'label':fields[k],'rows':ranks(v)} for k,v in career_rows.items()}})
    summary.append({'league':league,'sourceArchive':directory,'years':sorted(all_years),'categories':fields})
save(OUT/'manifest.json',{'generatedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'leagues':summary,'note':'MLB/NHL season leaders use their existing official live APIs. These files add coverage-bounded NFL, NBA, WNBA and college counting-stat rankings.'})
print('Record book',[(x['league'],len(x['years'])) for x in summary])
