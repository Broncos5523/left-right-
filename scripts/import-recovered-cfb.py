"""Import exact recovered CFB WebP artwork; execute only on the isolated recovery branch."""
import hashlib,json,zipfile,re
from pathlib import Path
root=Path(__file__).resolve().parents[1]
folder=root/'venue-import'
m=json.loads((folder/'approved-cfb-recovery.json').read_text())
packages=m['packages']
if not all((folder/n).is_file() for n in packages):
    print('Waiting for both approved recovery ZIPs. No changes made.')
    raise SystemExit(0)
expected={r['file']:r for r in m['records']}
assert len(expected)==86 and 'USU.webp' not in expected
data={}
for name,sha in packages.items():
    p=folder/name
    assert hashlib.sha256(p.read_bytes()).hexdigest()==sha, f'Wrong ZIP bytes: {name}'
    with zipfile.ZipFile(p) as z:
        assert z.testzip() is None
        for n in z.namelist():
            assert n in expected and n not in data, f'Unexpected or duplicate member: {n}'
            b=z.read(n)
            assert b[:4]==b'RIFF' and b[8:12]==b'WEBP', f'Not a WebP: {n}'
            data[n]=b
assert set(data)==set(expected)
catalog=root/'stadium-legacy-approved-art-v1.mjs'
s=catalog.read_text()
start=s.index('export const legacyVenues=')+len('export const legacyVenues=')
end=s.index(';\nconst norm=',start)
rows=json.loads(s[start:end])
assert len(rows)==289
assert not any(r['league']=='CFB' and r['file'] in expected for r in rows)
for name,b in data.items():
    r=dict(expected[name])
    r['sha256']=hashlib.sha256(b).hexdigest()
    dest=root/r['path']
    assert not dest.exists() or dest.read_bytes()==b
    dest.parent.mkdir(parents=True,exist_ok=True)
    dest.write_bytes(b)
    rows.append(r)
assert len(rows)==375 and sum(r['league']=='CFB' for r in rows)==121
s=s[:start]+json.dumps(rows,indent=1,ensure_ascii=False)+s[end:]
old="url:'https://raw.githubusercontent.com/Broncos5523/Live-Game-Field-/'+legacyRevision+'/'+unique.path"
assert s.count(old)==1
s=s.replace(old,"url:unique.localArtwork?new URL('./'+unique.path,import.meta.url).href:'https://raw.githubusercontent.com/Broncos5523/Live-Game-Field-/'+legacyRevision+'/'+unique.path")
catalog.write_text(s)
test=root/'scripts/test-stadium-no-crop.mjs'
s=test.read_text()
assert s.count('assert.equal(legacyVenues.length,289);')==1
s=s.replace('assert.equal(legacyVenues.length,289);',"""assert.equal(legacyVenues.length,375);
assert.equal(legacyVenues.filter(x=>x.league==='CFB').length,121);
assert.equal(legacyVenue('CFB','Alumni Stadium','Chestnut Hill, MA','BC')?.file,'BC.webp');
assert.match(legacyVenue('CFB','Alumni Stadium','Chestnut Hill, MA','BC')?.url,/assets\/stadium-approved\/legacy\/CFB\/BC\.webp$/);
assert.equal(legacyVenue('CFB','Alumni Stadium','Wrong City, MA','BC'),null);
assert.equal(legacyVenues.some(x=>x.league==='CFB'&&x.file==='USU.webp'),false);""")
test.write_text(s)
print('Validated and imported all 86 original images. 375 approved legacy entries, 121 CFB.')
