import hashlib, json, pathlib, zipfile
root=pathlib.Path('.')
parts={'broncos-legends-upload-1.zip':'4c3510888c670b798781df08385caa1e489da0ae18819ea32d9315d5f6b56739','broncos-legends-upload-2.zip':'d3c08723a571b9385e4e1323e4b383cd691bd4a444896e120f6fcb658e0e8c66'}
if not all((root/p).is_file() for p in parts):
    print('Awaiting both artwork bundles; no changes made.')
    raise SystemExit(0)
assets={}
for p,expected in parts.items():
    assert hashlib.sha256((root/p).read_bytes()).hexdigest()==expected, f'Unexpected archive checksum: {p}'
    with zipfile.ZipFile(root/p) as z:
        assert z.testzip() is None
        for name in z.namelist():
            assert name not in assets
            assets[name]=z.read(name)
old=json.loads((root/'broncos-legends-manifest.json').read_text())
new=json.loads(assets['broncos-legends-manifest.json'])
assert len(old)==len(new)==50
assert {(x['id'],x['name'],x['path']) for x in old}=={(x['id'],x['name'],x['path']) for x in new}
assert all(x['published'] is True for x in new)
inventory=json.loads(assets['broncos-legends-inventory.json'])
assert len(inventory)==50
assert {x['path'] for x in inventory}=={x['path'] for x in new}
for x in inventory:
    assert hashlib.sha256(assets[x['path']]).hexdigest()==x['sha256']
banner='assets/gamecenter/broncos-legends-banner.png'
allow={x['path'] for x in new}|{banner,'broncos-legends-manifest.json','broncos-legends-inventory.json','SHA256SUMS.txt'}
assert set(assets)==allow
for name,data in assets.items():
    if name=='SHA256SUMS.txt': continue
    dest=root/name
    dest.parent.mkdir(parents=True,exist_ok=True)
    dest.write_bytes(data)
home=root/'game-wall-v47-home-screen.html'
s=home.read_text()
assert s.count('assets/gamecenter/broncos-legends-banner.svg')==1
home.write_text(s.replace('assets/gamecenter/broncos-legends-banner.svg',banner).replace('broncos-legends-stage1','broncos-legends-artwork1'))
for p in parts: (root/p).unlink()
print('Verified and imported 50 posters plus the approved banner.')
