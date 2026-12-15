import json, re, sys
from pathlib import Path
from html import unescape
from hashlib import sha256
from urllib.parse import quote
p=Path(sys.argv[1])
out=Path(sys.argv[2]);out.mkdir(parents=True,exist_ok=True)
s=json.loads((p/'seed.json').read_text())
html=(p/'college/review.html').read_text()
aud=json.loads((p/'college/tv-photo-framing-audit.json').read_text())
summary=json.loads((p/'college/summary.json').read_text())
def clean(s): return unescape(re.sub('<[^>]+>','',s or '')).strip()
def stable(*parts): return sha256('|'.join(parts).encode()).hexdigest()[:20]
def commons(t): return 'https://commons.wikimedia.org/wiki/File:'+quote(t.removeprefix('File:').replace(' ','_'),safe='')
def ident(l,team,venue): return stable(l,team,venue)
def row(l,team,venue,aliases=(),conf=None,teamId=None):
 return dict(id=ident(l,team,venue),league=l,team=team,teamId=teamId or 'project:'+stable(l,team),venue=venue,aliases=list(aliases),conference=conf,candidates=[],sourceLeads=[])
def candidate(a,source,image=None,author=None,license=None,w=None,h=None,quality=None,**ex):
 return dict(id=stable(source),title=a,sourceUrl=source,imageUrl=image,photographer=author,license=license,width=w,height=h,aspectRatio=round(w/h,4) if w and h else None,quality=quality,usageRestrictions='Attribution and source license apply; full-frame only.' if license else 'Rights not verified; source link only.',venueVerification='pending',playingSurfaceVerification='pending',reviewStatus='unreviewed',productionApproved=False,status='metadata-qualified' if image and license and w and h else 'source-lead',**ex)
leagues={}
cfb_alias={(v['conference'],v['school'],v['venue']):v.get('aliases',[]) for v in s['cfb']['venues']}
sections=re.split(r'<h2>[^<]+</h2>',html)
assert len(sections)==3
for key,l,chunk in zip(('football','basketball'),('CFB','CBB'),sections[1:]):
 by={}
 for conf,parts in re.findall(r'<details><summary>(.*?)</summary>(.*?)</details>',chunk,re.S):
  conf=clean(conf).rsplit(' · ',1)[0]
  for heading,arts in re.findall(r'<section><h3>(.*?)</h3>(.*?)</section>',parts,re.S):
   team,venue=clean(heading).split(' — ',1)
   d=row(l,team,venue,cfb_alias.get((conf,team,venue),[]),conf)
   for url,im,desc,meta in re.findall(r'<article><a href="([^"]+)"><img [^>]*src="([^"]+)" alt="([^"]*)"[^>]*>.*?</a><small>(.*?)</small>',arts,re.S):
    by[(conf,team,venue,clean(url))]=(clean(im),clean(meta))
   by[(conf,team,venue)]=d
 for q in aud[key]['details']:
  k=(q['conference'],q['school'],q['venue'])
  d=by[k];im,meta=by.get((*k,q['source']),(None,None))
  bits=meta.rsplit(' · ',2) if meta else []
  if any(c['sourceUrl']==q['source'] for c in d['candidates']):continue
  d['candidates'].append(candidate(q['title'],q['source'],im,bits[0] if len(bits)==3 else None,bits[1] if len(bits)==3 else None,q['width'],q['height'],{'landscape':q['landscape'],'native1080':q['native1080'],'paddingPercent':q['paddingPercent']},imageRole='source-generated preview rendition; no crop'))
 rows=[d for k,d in by.items() if len(k)==3]
 assert len(rows)==summary[key]['venues']
 assert sum(bool(d['candidates']) for d in rows)==summary[key]['venuesWithCandidates']
 leagues[l]=rows
for l,rows in s['pro']['primaryVenues'].items():
 leagues[l]=[]
 for team,venue,*aliases in rows:
  d=row(l,team,venue,aliases,teamId=team)
  f=s['pro']['photoCandidates'].get(l,{}).get(venue)
  if f:d['sourceLeads'].append(dict(title=f,sourceUrl=commons(f),status='source-lead'))
  leagues[l].append(d)
leagues['NHL']=[]
for team,venue,aliases,filename,*flags in s['nhl']:
 d=row('NHL',team,venue,aliases,teamId=team)
 if filename:d['sourceLeads'].append(dict(title=filename,sourceUrl=commons(filename),status='excluded-exterior' if team=='UTA' else 'source-lead'))
 leagues['NHL'].append(d)
for lead in s['wnba']['venues']:
 d=next(d for d in leagues['WNBA'] if d['team']==lead['team'])
 d['sourceLeads'] += [dict(title=lead['candidate']['match'],sourceUrl=lead['gallery'],status='individual-photo-identified',details=lead['candidate'],usageRestrictions='Provider terms §6.1.2 need applicability check; link only.'),dict(title='Alternate source lead',sourceUrl=lead['alternate'],status='source-lead')]
for x in json.loads((p/'verified.json').read_text()):
 d=next(d for d in leagues[x['league']] if d['team']==x['team'])
 d['candidates'].append(candidate(x['title'],commons(x['title']),x['url'],x['author'],x['license'],x['width'],x['height'],x.get('quality')))
 c=d['candidates'][-1]
 c['researchVisualAssessment']=x['visual']
 if x['visual']!='pending':
  c['venueVerification']='visually-verified'
  c['playingSurfaceVerification']='obstructed' if x['visual']=='rejected-obstruction' else 'visually-verified'
  c['status']='excluded' if x['visual']=='rejected-obstruction' else 'visually-verified'
 d['sourceLeads']=[a for a in d['sourceLeads'] if a['sourceUrl']!=commons(x['title'])]
for l,rows in leagues.items():
 for d in rows:
  d['status']='metadata-qualified' if any(c['status'] in ('metadata-qualified','visually-verified') for c in d['candidates']) else 'source-lead' if d['candidates'] or d['sourceLeads'] else 'missing'
  d['researchAttempts']=[{'type':'consolidated metadata and framing audit','artifactId':16929966457,'result':d['status']}] if l in ('CFB','CBB') else [{'type':'existing pro catalog and targeted source audit','result':d['status']}]
 assert len(set(d['id'] for d in rows))==len(rows)
 (out/(l+'.json')).write_text(json.dumps(rows,ensure_ascii=False,separators=(',',':')))
missing=[{k:d[k] for k in ('id','league','team','teamId','venue','conference','status','researchAttempts')} for rows in leagues.values() for d in rows if d['status']!='metadata-qualified']
meta={'sourceArtifact':16929966457,'sourceDigest':'4a5475ff3c0dffa3a089f6d87dfa5de187e85ff6ebffe5a63e97ac7e2bd04039','approvalPolicy':'Review only; no production deployment. College IDs are local stable identifiers, not provider IDs.','leagues':{l:{'venues':len(rows),'metadataQualified':sum(d['status']=='metadata-qualified' for d in rows),'sourceLeadOnly':sum(d['status']=='source-lead' for d in rows),'missing':sum(d['status']=='missing' for d in rows),'visuallyVerifiedVenues':sum(any(c['status']=='visually-verified' for c in d['candidates']) for d in rows),'productionApproved':0} for l,rows in leagues.items()}}
(out/'manifest.json').write_text(json.dumps(meta,indent=2));(out/'missing.json').write_text(json.dumps(missing,ensure_ascii=False,separators=(',',':')))
print(json.dumps(meta['leagues']))
