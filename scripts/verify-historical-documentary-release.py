#!/usr/bin/env python3
"""Verify all packaged documentary bytes; optionally unpack for database import."""
import argparse
import gzip
import hashlib
import json
from pathlib import Path, PurePosixPath
import re


def verify(root, output=None):
    root=Path(root); release=json.loads((root/'manifest.json').read_text())
    total=0; count=0
    for name,entry in release['members'].items():
        parts=PurePosixPath(name).parts
        if '..' in parts or PurePosixPath(name).is_absolute() or not name.endswith('.json.gz'):
            raise ValueError('Unsafe package member')
        packed=(root/name).read_bytes()
        if len(packed)!=entry['bytes'] or hashlib.sha256(packed).hexdigest()!=entry['sha256']:
            raise ValueError('Compressed member mismatch: '+name)
        data=gzip.decompress(packed)
        if len(data)!=entry['uncompressedBytes'] or hashlib.sha256(data).hexdigest()!=entry['sourceSha256']:
            raise ValueError('Original document mismatch: '+name)
        json.loads(data);total+=len(packed);count+=1
        if output is not None:
            target=None
            if name in ('national-association/manifest.json.gz','transactions/manifest.json.gz'):
                category='national-association-normalized' if name.startswith('national') else 'retrosheet-transactions'
                target=Path(output)/category/'manifest.json'
            elif re.fullmatch(r'national-association/\d{4}/\d{4}-\d{2}\.json\.gz',name):
                _,year,month=parts
                target=Path(output)/'national-association-normalized'/'seasons'/year/month[:-3]
            elif re.fullmatch(r'transactions/\d{4}\.json\.gz',name):
                target=Path(output)/'retrosheet-transactions'/'seasons'/parts[-1][:-3]
            if target is not None:
                target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(data)
    if total!=release['compressedBytes']:
        raise ValueError('Release byte count mismatch')
    return {'membersVerified':count,'compressedBytes':total,'primaryResultGamesAdded':release['primaryResultGamesAdded']}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--release',type=Path,default=Path('historical-data/documentary-release'))
    p.add_argument('--unpack',type=Path)
    args=p.parse_args();print(json.dumps(verify(args.release,args.unpack)))


if __name__=='__main__':main()
