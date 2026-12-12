#!/usr/bin/env python3
"""Package acquired documentary data for incremental, attributed browser lookup.

Compressed original normalized JSON is retained byte for byte with dual hashes.
This is a source documentary layer; it never adds games to a result universe or
promotes observations to official statistical leaderboards.
"""
import argparse
import collections
import gzip
import hashlib
import json
from pathlib import Path
import re


def sha(data):
    return hashlib.sha256(data).hexdigest()


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, separators=(',', ':'))+'\n').encode()


def package(na, transactions, output):
    na, transactions, output = map(Path, (na, transactions, output))
    output.mkdir(parents=True, exist_ok=True)
    members = {}
    def save(path, data):
        packed = gzip.compress(data, compresslevel=9, mtime=0)
        dest = output / path
        dest.parent.mkdir(parents=True, exist_ok=True)
        if not dest.exists() or dest.read_bytes() != packed:
            dest.write_bytes(packed)
        members[path] = {'sha256': sha(packed), 'sourceSha256': sha(data),
                         'bytes': len(packed), 'uncompressedBytes': len(data)}
    na_manifest_raw = (na/'manifest.json').read_bytes()
    tx_manifest_raw = (transactions/'manifest.json').read_bytes()
    na_manifest, tx_manifest = json.loads(na_manifest_raw), json.loads(tx_manifest_raw)
    save('national-association/manifest.json.gz', na_manifest_raw)
    save('transactions/manifest.json.gz', tx_manifest_raw)
    if na_manifest.get('league') != 'NA' or not na_manifest.get('attribution') or not tx_manifest.get('attribution'):
        raise ValueError('Source identity and attribution required')
    games, players, years, ids = [], {}, [], set()
    for season in na_manifest['coverage']:
        year = season['year']; months = []
        for file in sorted((na/'seasons'/str(year)).glob('*.json')):
            if file.name == 'index.json':
                continue
            raw = file.read_bytes(); payload = json.loads(raw)
            path = f'national-association/{year}/{file.stem}.json.gz'
            save(path, raw); months.append(path)
            for game in payload['games']:
                if game['id'] in ids:
                    raise ValueError('Duplicate NA game ID')
                ids.add(game['id'])
                games.append({k: game[k] for k in ('id','date','away','home','awayScore','homeScore')})
                games[-1].update({'member':path, 'league':'NA', 'phase':game['phase'],
                                 'coverage':game.get('coverage'), 'scoreReconciled':game.get('scoreReconciled')})
                for row in game['batting']+game['pitching']+game['fielding']:
                    pid = row['playerId']
                    player = players.setdefault(pid, {'names':set(),'years':set(),'games':set()})
                    if row.get('name'): player['names'].add(row['name'])
                    player['years'].add(year); player['games'].add(game['id'])
        years.append({'year':year,'members':months})
    expected = sum(s['games'] for s in na_manifest['coverage'])
    if len(games) != expected:
        raise ValueError('NA game count does not match normalized manifest')
    save('national-association/game-index.json.gz', encoded(games))
    save('national-association/player-index.json.gz', encoded({pid:{k:sorted(v) for k,v in p.items()} for pid,p in sorted(players.items())}))
    tx_index = collections.defaultdict(set); tx_years=[]; tx_rows=0; tx_keys=set()
    for file in sorted((transactions/'seasons').glob('*.json')):
        raw = file.read_bytes(); payload=json.loads(raw); year=payload['year']
        path=f'transactions/{year}.json.gz'; save(path,raw)
        columns=payload['columns']; pid_idx=columns.index('player'); line_idx=columns.index('sourceLine')
        for row in payload['records']:
            if row[line_idx] in tx_keys: raise ValueError('Duplicate transaction source-line identity')
            tx_keys.add(row[line_idx]); tx_rows+=1
            if re.fullmatch(r'[a-z]{5}[0-9]{3}',row[pid_idx]): tx_index[row[pid_idx]].add(year)
        tx_years.append({'year':year,'member':path,'sourceRows':len(payload['records'])})
    if tx_rows != tx_manifest['sourceRows'] or len(tx_index) != tx_manifest['sourcePlayerIds']:
        raise ValueError('Transaction source counts do not match manifest')
    save('transactions/player-index.json.gz', encoded({pid:sorted(v) for pid,v in sorted(tx_index.items())}))
    release={'schema':1,'classification':'source_documentary_layer','productionIntegrated':False,
             'officialRecordEligible':False,'primaryResultGamesAdded':0,
             'policy':'NA identities and competitions remain separate. Transactions establish no participation. Source conflicts and unavailable fields remain explicit; estimates are not present.',
             'nationalAssociation':{'sourceManifest':na_manifest,'inputManifestSha256':sha(na_manifest_raw),
                 'games':len(games),'players':len(players),'seasons':years},
             'transactions':{'sourceManifest':tx_manifest,'inputManifestSha256':sha(tx_manifest_raw),
                 'sourceRows':tx_rows,'sourcePlayerIds':len(tx_index),'seasons':tx_years},
             'members':members,'compressedBytes':sum(m['bytes'] for m in members.values()),
             'uncompressedBytes':sum(m['uncompressedBytes'] for m in members.values())}
    (output/'manifest.json').write_bytes(encoded(release))
    return release


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--national-association',type=Path,required=True)
    p.add_argument('--transactions',type=Path,required=True)
    p.add_argument('--output',type=Path,default=Path('historical-data/documentary-release'))
    a=p.parse_args();r=package(a.national_association,a.transactions,a.output)
    print(json.dumps({k:r[k] for k in ('compressedBytes','uncompressedBytes','primaryResultGamesAdded')}))


if __name__=='__main__':main()
