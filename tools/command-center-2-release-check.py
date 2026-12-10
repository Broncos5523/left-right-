#!/usr/bin/env python3
"""Read-only release inventory and entrypoint integrity check. Never deploys."""
import hashlib,json,pathlib,subprocess,sys
from html.parser import HTMLParser
from urllib.parse import urlsplit
ROOT=pathlib.Path(__file__).resolve().parents[1]
BASE='20585836e6f6c1f4706d1c2f2d0c718b5facbb4f'
REVIEW=['command-center-2-review.html','command-center-2-controls-review.html']
PROTECTED=['index.html','controller-gamewall-live.html','command-center-2-preview.html','command-center-2-controls.html']
ARCHIVES=[
 'historical-data/mlb/manifest.json','historical-data/nfl/manifest.json',
 'historical-data/nba-unified/manifest.json','historical-data/wnba/manifest.json',
 'historical-data/ncaaf/manifest.json','historical-data/ncaab/manifest.json',
 'historical-data/selected-careers/archive.json','historical-data/annual-leaders/football.json',
 'historical-data/awards/mvp.json','historical-data/awards/mlb.json','historical-data/awards/extended.json',
 'historical-data/honors/expanded-halls.json','historical-data/honors/retired-numbers.json',
 'historical-data/coaches/mlb-managers.json','historical-data/coaches/selected-coaches.json',
 'historical-data/championships/mlb.json','historical-data/championships/nfl-super-bowl.json',
 'historical-data/championships/basketball-pro.json','historical-data/championships/stanley-cup.json',
 'historical-data/championships/nfl-early.json','historical-data/championships/stanley-challenge-era.json',
 'historical-data/championships/college-football.json','research/command-center-2-coverage.json']
class Refs(HTMLParser):
    def __init__(self):super().__init__();self.paths=set()
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=='script':v=a.get('src')
        elif tag=='link':v=a.get('href')
        else:return
        if not v:return
        u=urlsplit(v)
        if not u.scheme and not u.netloc and u.path and not u.path.startswith('/'):
            self.paths.add(u.path)
def git(*args):
    return subprocess.run(['git',*args],cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=True).stdout
def digest(b):return hashlib.sha256(b).hexdigest()
def inspect(rel):
    p=(ROOT/rel).resolve()
    if not p.is_relative_to(ROOT) or not p.is_file():raise ValueError('Missing or invalid local dependency: '+str(rel))
    b=p.read_bytes()
    return dict(path=p.relative_to(ROOT).as_posix(),bytes=len(b),sha256=digest(b))
deps=set(REVIEW+ARCHIVES+['assets/gamecenter/command-center-approved.jpg'])
for path in REVIEW:
    parser=Refs();parser.feed((ROOT/path).read_text())
    deps.update((pathlib.Path(path).parent / v).as_posix() for v in parser.paths)
inventory=[inspect(p) for p in sorted(deps)]
for path in ARCHIVES:json.loads((ROOT/path).read_text())
production=[]
for path in PROTECTED:
    try:before=git('show',BASE+':'+path)
    except subprocess.CalledProcessError:
        raise ValueError('Cannot establish saved baseline for '+path)
    after=(ROOT/path).read_bytes()
    production.append(dict(path=path,unchanged=before==after,baselineSha256=digest(before),currentSha256=digest(after)))
assert all(r['unchanged'] for r in production),'Protected production entrypoint changed; inspect before release'
intro={'configured':False,'verifiedMediaPresent':False}
config=ROOT/'assets/gamecenter/awakening.json'
if config.exists():
    c=json.loads(config.read_text());intro['configured']=True
    if c.get('status')=='verified' and c.get('video'):
        url=urlsplit(c['video'])
        if not url.scheme and not url.netloc and url.path.endswith('.mp4'):
            intro['verifiedMediaPresent']=(ROOT/url.path).is_file()
report=dict(revision=git('rev-parse','HEAD').decode().strip(),baseline=BASE,reviewDependencies=inventory,protectedEntrypoints=production,intro=intro,scope='Read-only static file/dependency and protected entrypoint check; not an authenticated or physical playback test.',activationAuthorized=False,remainingGates=['Final user approval','Authenticated production TV/control and cable tuning validation','Cinematic footage review','Explicit acceptance of documented incomplete historical coverage'])
print(json.dumps(report,indent=2))
print('PASS read-only release inventory: '+str(len(inventory))+' local dependencies; '+str(len(production))+' unchanged protected entrypoints',file=sys.stderr)
