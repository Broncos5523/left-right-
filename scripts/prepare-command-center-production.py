#!/usr/bin/env python3
"""Prepare the approved production entry points. Does not commit or deploy."""
import argparse,datetime,hashlib,json,pathlib,shutil
p=argparse.ArgumentParser();p.add_argument('--approved-for-production',action='store_true');args=p.parse_args()
root=pathlib.Path(__file__).resolve().parent.parent
mapping={'command-center-2-preview.html':'command-center-2-review.html','command-center-2-controls.html':'command-center-2-controls-review.html'}
changes=[]
for target,source in mapping.items():
    text=(root/source).read_text().replace('command-center-2-controls-review.html','command-center-2-controls.html')
    changes.append({'target':target,'source':source,'beforeSha256':hashlib.sha256((root/target).read_bytes()).hexdigest(),'afterSha256':hashlib.sha256(text.encode()).hexdigest(),'text':text})
if not args.approved_for_production:
    print(json.dumps({'mode':'dry-run','message':'Production entry points remain unchanged. Activation requires final user approval.','files':[{k:v for k,v in x.items() if k!='text'} for x in changes]},indent=2));raise SystemExit(0)
stamp=datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ');backup=root/'backups'/('command-center-'+stamp);backup.mkdir(parents=True,exist_ok=False)
for item in changes:shutil.copy2(root/item['target'],backup/item['target'])
(backup/'manifest.json').write_text(json.dumps({'at':stamp,'files':[{k:v for k,v in x.items() if k!='text'} for x in changes]},indent=2))
for item in changes:(root/item['target']).write_text(item['text'])
print(json.dumps({'mode':'prepared-only','backup':str(backup),'message':'No commit, push, merge or deployment performed.'},indent=2))
