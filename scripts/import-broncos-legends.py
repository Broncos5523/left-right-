"""Import the approved originals without decoding, resizing, or recompressing them."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import zipfile

PARTS = {
    'broncos-legends-upload-1.zip': '4c3510888c670b798781df08385caa1e489da0ae18819ea32d9315d5f6b56739',
    'broncos-legends-upload-2.zip': 'd3c08723a571b9385e4e1323e4b383cd691bd4a444896e120f6fcb658e0e8c66',
}
COMPLETE = 'broncos-legends-complete-50.zip'
BANNER = 'assets/gamecenter/broncos-legends-banner.png'
ROOT = Path(__file__).resolve().parents[1]


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def require(condition, message):
    if not condition:
        raise ValueError(message)


def validate(roster):
    require(isinstance(roster, list) and len(roster) == 50, 'Expected exactly 50 legends')
    require(len({x['id'] for x in roster}) == 50, 'Duplicate legend IDs')
    require(len({x['path'] for x in roster}) == 50, 'Duplicate poster paths')
    require(all(re.fullmatch(r'assets/broncos-legends/[a-z0-9-]+\.(?:jpe?g|png|webp)', x['path']) for x in roster), 'Unexpected poster path')


def import_archives():
    complete = ROOT / COMPLETE
    if complete.is_file():
        archives = [complete]
    elif all((ROOT / name).is_file() for name in PARTS):
        archives = [ROOT / name for name in PARTS]
        for archive in archives:
            require(sha256(archive.read_bytes()) == PARTS[archive.name], f'Unexpected archive checksum: {archive.name}')
    else:
        print('Awaiting the consolidated archive or both approved split bundles; no changes made.')
        return
    assets = {}
    for archive in archives:
        with zipfile.ZipFile(archive) as bundle:
            require(bundle.testzip() is None, f'Invalid ZIP: {archive.name}')
            for info in bundle.infolist():
                if info.is_dir():
                    continue
                require(info.filename not in assets, f'Duplicate archive entry: {info.filename}')
                assets[info.filename] = bundle.read(info)
    current = json.loads((ROOT / 'broncos-legends-manifest.json').read_text())
    roster = json.loads(assets['broncos-legends-manifest.json'])
    validate(current)
    validate(roster)
    require({(x['id'], x['name'], x['path']) for x in current} == {(x['id'], x['name'], x['path']) for x in roster}, 'Archive roster differs from approved staging manifest')
    require(all(x.get('published') is True for x in roster), 'The approved archive manifest must enable all 50 posters')
    inventory = json.loads(assets['broncos-legends-inventory.json'])
    require(len(inventory) == 50 and len({x['path'] for x in inventory}) == 50, 'Expected 50 unique inventory records')
    require({x['path'] for x in inventory} == {x['path'] for x in roster}, 'Inventory does not match manifest')
    allowed = {x['path'] for x in roster} | {BANNER, 'broncos-legends-manifest.json', 'broncos-legends-inventory.json', 'SHA256SUMS.txt'}
    require(set(assets) == allowed, 'Unexpected or missing files in artwork archive')
    for item in inventory:
        require(sha256(assets[item['path']]) == item['sha256'], f'Poster checksum mismatch: {item["path"]}')
    sums = {}
    for line in assets['SHA256SUMS.txt'].decode().splitlines():
        if not line.strip():
            continue
        match = re.fullmatch(r'([a-fA-F0-9]{64})\s+\*?(.+)', line.strip())
        require(match is not None, 'Invalid SHA256SUMS entry')
        digest, name = match.groups()
        name = name.removeprefix('./')
        require(name not in sums, f'Duplicate checksum entry: {name}')
        sums[name] = digest.lower()
    require(BANNER in sums, 'Approved banner checksum is missing')
    for name, digest in sums.items():
        require(name in assets and sha256(assets[name]) == digest, f'Checksum mismatch: {name}')
    require(len({sha256(assets[x['path']]) for x in roster}) == 50, 'Duplicate original posters')
    home = ROOT / 'game-wall-v47-home-screen.html'
    content = home.read_text()
    require(content.count(BANNER) + content.count('assets/gamecenter/broncos-legends-banner.svg') == 1, 'Unexpected controller banner reference')
    # Validate the entire bundle and integration anchor before changing any project file.
    for name, data in assets.items():
        if name == 'SHA256SUMS.txt':
            continue
        destination = ROOT / name
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(data)
    (ROOT / 'broncos-legends-checksums.sha256').write_bytes(assets['SHA256SUMS.txt'])
    home.write_text(content.replace('assets/gamecenter/broncos-legends-banner.svg', BANNER))
    for archive in archives:
        archive.unlink()
    print('Verified and imported all 50 original posters and the approved banner, byte for byte.')


def verify_published():
    roster = json.loads((ROOT / 'broncos-legends-manifest.json').read_text())
    validate(roster)
    require(all(x.get('published') is True for x in roster), 'All 50 posters must be published before deployment')
    inventory = json.loads((ROOT / 'broncos-legends-inventory.json').read_text())
    require(len(inventory) == 50 and {x['path'] for x in inventory} == {x['path'] for x in roster}, 'Published inventory mismatch')
    require(len({x['path'] for x in inventory}) == 50, 'Duplicate published inventory record')
    for item in inventory:
        path = ROOT / item['path']
        require(path.is_file() and sha256(path.read_bytes()) == item['sha256'], f'Published poster missing or changed: {item["path"]}')
    require((ROOT / BANNER).is_file(), 'Approved controller banner is missing')
    checksum_lines = (ROOT / 'broncos-legends-checksums.sha256').read_text().splitlines()
    checksums = {}
    for line in checksum_lines:
        if not line.strip():
            continue
        match = re.fullmatch(r'([a-fA-F0-9]{64})\s+\*?(.+)', line.strip())
        require(match is not None, 'Invalid published checksum entry')
        digest, name = match.groups()
        name = name.removeprefix('./')
        require(name not in checksums, f'Duplicate published checksum: {name}')
        checksums[name] = digest.lower()
    require(set(checksums) == {x['path'] for x in roster} | {BANNER}, 'Expected complete checksums for all 50 originals and the banner')
    for name, digest in checksums.items():
        require(sha256((ROOT / name).read_bytes()) == digest, f'Published image checksum mismatch: {name}')
    print('PASS: all 50 published original posters and the approved banner match their source checksums.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--verify-published', action='store_true')
    args = parser.parse_args()
    if args.verify_published:
        verify_published()
    else:
        import_archives()
