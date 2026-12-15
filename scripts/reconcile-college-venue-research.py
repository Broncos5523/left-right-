"""Reconcile research reports without promoting any image to production."""
import json, pathlib, html
from collections import defaultdict
root=pathlib.Path('venue-audit-input')
output=pathlib.Path('venue-audit-output')
output.mkdir(exist_ok=True)
def read_reports(folder,prefix,expected):
    files=list((root/folder).glob(prefix+'*'))
    if len(files)!=expected: raise ValueError(f'{folder}: expected {expected} reports, found {len(files)}')
    rows={}
    for d in files:
        reports=[p for p in d.rglob('*.json') if p.name!='inventory.json']
        if len(reports)!=1: raise ValueError(f'{d}: expected one report, found {len(reports)}')
        for r in json.loads(reports[0].read_text()):
            k=(r['conference'],r['school'],r['name'])
            if k in rows: raise ValueError(f'duplicate venue {k}')
            rows[k]=r
    return rows
first=read_reports('football','college-stadium-review-',15)
second=read_reports('football-gaps','college-stadium-gap-review-',14)
basket=read_reports('basketball','college-basketball-review-',32)
basket_second=read_reports('basketball-gaps','college-basketball-gap-review-',32)
if len(basket_second)!=226 or set(basket_second)!={k for k,r in basket.items() if not r['candidates']}: raise ValueError('Basketball gap coverage mismatch')
basket_recovered=sum(bool(r['candidates']) for r in basket_second.values())
basket={k:(basket_second[k] if k in basket_second else r) for k,r in basket.items()}
inventory=next((root/'basketball'/'college-basketball-inventory').rglob('inventory.json'))
inv=json.loads(inventory.read_text())
if inv.get('status')!='validated' or len(inv['schools'])!=365: raise ValueError('Basketball inventory invalid')
expected_basket={(s['conference'],s['school'],v['venue']) for s in inv['schools'] for v in s['venues']}
if set(basket)!=expected_basket: raise ValueError('Basketball report coverage mismatch')
if len(first)!=185 or len(second)!=53 or set(second)!={k for k,r in first.items() if not r['candidates']}: raise ValueError('Football gap coverage mismatch')
football={k:(second[k] if k in second else r) for k,r in first.items()}
def summarize(rows):
    schools=defaultdict(list)
    for k,r in rows.items(): schools[k[:2]].append(bool(r['candidates']))
    return dict(schools=len(schools),venues=len(rows),venuesWithCandidates=sum(bool(r['candidates']) for r in rows.values()),schoolsWithAllVenueCandidates=sum(all(v) for v in schools.values()),schoolsWithAnyVenueCandidate=sum(any(v) for v in schools.values()),visualApproved=0,unresolved=[dict(conference=k[0],school=k[1],venue=k[2]) for k,r in sorted(rows.items()) if not r['candidates']])
summary={'status':'review only','football':summarize(football),'basketball':summarize(basket),'sourceRuns':{'football':49627490963,'footballGaps':49633330399,'basketball':49631800916,'basketballGaps':49640215863},'basketballRecovered':basket_recovered}
# TV framing audit: preserve the entire image, never stretch or crop.
def fit_audit(rows):
    results=[]
    for (conf,school,venue),r in sorted(rows.items()):
        for c in r['candidates']:
            w,h=c.get('width'),c.get('height')
            valid=isinstance(w,(int,float)) and isinstance(h,(int,float)) and w>0 and h>0
            ratio=w/h if valid else None
            scale=min(1920/w,1080/h) if valid else None
            results.append(dict(conference=conf,school=school,venue=venue,title=c.get('title'),width=w,height=h,landscape=bool(valid and w>h),native1080=bool(valid and w>=1920 and h>=1080),ratio=round(ratio,4) if ratio else None,fullFrame16x9=bool(valid and abs(w*9-h*16)<=max(w,h)),paddingPercent=round(100*(1-(w*scale*h*scale)/(1920*1080)),1) if valid else None,source=c.get('source'),visualApproved=False))
    return dict(candidates=len(results),landscape=sum(r['landscape'] for r in results),native1080=sum(r['native1080'] for r in results),fullFrame16x9=sum(r['fullFrame16x9'] for r in results),requiresPadding=sum(r['landscape'] and not r['fullFrame16x9'] for r in results),venuesWithLandscape=len({(r['conference'],r['school'],r['venue']) for r in results if r['landscape']}),details=results)
tv_audit={'football':fit_audit(football),'basketball':fit_audit(basket)}
(output/'tv-photo-framing-audit.json').write_text(json.dumps(tv_audit,indent=2))
summary['tvFraming']={k:{a:b for a,b in v.items() if a!='details'} for k,v in tv_audit.items()}
print('TV FRAMING '+json.dumps(summary['tvFraming']))
(output/'summary.json').write_text(json.dumps(summary,indent=2))
def esc(x):return html.escape(str(x or ''),quote=True)
def safe(x):return esc(x) if isinstance(x,str) and x.startswith(('https://commons.wikimedia.org/','https://upload.wikimedia.org/')) else ''
parts=['<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>College venue review</title><style>body{background:#0c1420;color:#f1f5f9;font:16px system-ui;margin:16px}a{color:#8bd5ff}details{border-top:1px solid #415266;padding:12px 0}article{display:inline-block;vertical-align:top;width:300px;max-width:100%;margin:8px}img{width:100%;aspect-ratio:16/9;object-fit:contain}small{display:block}</style><h1>College venue photographs</h1><p>Review candidates only. Nothing here is approved or automatically deployed. Verify venue identity, current configuration, rights and image quality.</p>']
for title,rows in [('College football',football),('College basketball',basket)]:
    stats=summarize(rows)
    parts.append(f'<h2>{title}: {stats["venuesWithCandidates"]}/{stats["venues"]} venue candidates</h2>')
    groups=defaultdict(list)
    for k,r in sorted(rows.items()):groups[k[0]].append((k,r))
    for conf,items in groups.items():
        parts.append(f'<details><summary>{esc(conf)} · {sum(bool(r["candidates"]) for k,r in items)}/{len(items)}</summary>')
        for k,r in items:
            parts.append(f'<section><h3>{esc(k[1])} — {esc(k[2])}</h3>')
            if not r['candidates']: parts.append('<p>No qualifying candidate.</p>')
            for c in r['candidates']:
                url=safe(c.get('source'));thumb=safe(c.get('thumbnail'))
                if not url or not thumb:continue
                parts.append(f'<article><a href="{url}"><img loading="lazy" src="{thumb}" alt="{esc(c.get("title"))}">{esc(c.get("title"))}</a><small>{esc(c.get("author"))} · {esc(c.get("license"))} · {esc(c.get("width"))} × {esc(c.get("height"))}</small><p>{esc(c.get("description"))}</p></article>')
            parts.append('</section>')
        parts.append('</details>')
(output/'review.html').write_text(''.join(parts))
print('BASKETBALL RECOVERED '+str(basket_recovered))
print('RECONCILED '+json.dumps({k:{a:b for a,b in v.items() if a!='unresolved'} for k,v in summary.items() if k in ('football','basketball')}))
