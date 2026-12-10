#!/usr/bin/env python3
"""Build static prefix indexes from published records without merging identities."""
import collections,datetime,json,pathlib,re,unicodedata
ROOT=pathlib.Path('historical-data')
OUT=ROOT/'search'
SOURCES=[('mlb','MLB','Lahman'),('nfl','NFL','nflverse'),('nfl-draft','NFL','nflverse draft snapshot'),('nfl-rosters','NFL','nflverse roster identity'),('nba-unified','NBA','NBA expanded career archive'),('nba-all','NBA','Eoin Moore'),('nba','NBA','NBA Stats'),('wnba','WNBA','SportsDataverse'),('ncaaf','NCAAF','SportsDataverse'),('ncaab','NCAAB','SportsDataverse')]
def norm(v):return re.sub('[^a-z0-9]+',' ',unicodedata.normalize('NFKD',str(v)).encode('ascii','ignore').decode().lower()).strip()
source=pathlib.Path('command-center-2-preview.html').read_text()
literal=source.split('const nflTeamNames=',1)[1].split(';',1)[0]
nfl_names=dict(re.findall(r"([A-Z0-9]+):'([^']*)'",literal))
buckets=collections.defaultdict(dict);counts=collections.Counter();excluded=[]
for source_index,(directory,league,provider) in enumerate(SOURCES):
    for kind,filename in [('player','players-index.json'),('team','teams-index.json')]:
        p=ROOT/directory/filename
        if not p.exists():continue
        for row in json.loads(p.read_text()):
            pid=str(row[0]);name=nfl_names.get(pid,pid) if directory=='nfl' and kind=='team' else str(row[1])
            if kind=='player' and re.fullmatch(r'[- ]*team',name,re.I):excluded.append([directory,pid,name]);continue
            aliases=row[2] if kind=='team' and isinstance(row[2] if len(row)>2 else None,list) else []
            words=norm(' '.join([name,pid,*aliases]))
            era=('-'.join(str(y)[:4] for y in row[2:4]) if directory=='mlb' else '-'.join(str(y) for y in row[3:5])) if kind=='player' else ''
            hit=[source_index,1 if kind=='team' else 0,pid,name,era,words]
            identity=':'.join([directory,kind,pid]);counts[directory]+=1
            for prefix in {w[:2] for w in words.split() if len(w)>=2}:buckets[prefix][identity]=hit
OUT.mkdir(parents=True,exist_ok=True);(OUT/'prefix').mkdir(exist_ok=True)
for prefix,rows in buckets.items():(OUT/'prefix'/f'{prefix}.json').write_text(json.dumps({'version':2,'sources':SOURCES,'rows':list(rows.values())},separators=(',',':'),ensure_ascii=False))
manifest={'formatVersion':2,'generatedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'sourceRecords':dict(counts),'prefixes':sorted(buckets),'excludedAggregateRows':excluded,'identity':'source directory + entity kind + source ID','minimumQueryLength':2,'note':'Search index only. Per-source attribution and statistical coverage remain with each archive.'}
(OUT/'manifest.json').write_text(json.dumps(manifest,separators=(',',':')))
print(json.dumps({'indexed':dict(counts),'buckets':len(buckets),'excludedAggregateRows':len(excluded)}))
