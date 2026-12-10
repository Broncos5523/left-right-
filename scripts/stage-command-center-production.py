#!/usr/bin/env python3
"""Stage production entrypoint replacements in an external directory, never activate."""
import argparse,hashlib,json,pathlib,re,subprocess
p=argparse.ArgumentParser()
p.add_argument('--output',required=True,type=pathlib.Path)
args=p.parse_args()
root=pathlib.Path(__file__).resolve().parents[1]
dest=args.output.resolve()
assert not dest.is_relative_to(root),'Stage outside repository; production files must not be written'
dest.mkdir(parents=True,exist_ok=False)
mapping={'command-center-2-preview.html':'command-center-2-review.html','command-center-2-controls.html':'command-center-2-controls-review.html'}
replacements={'command-center-2-controls-review.html':'command-center-2-controls.html','command-center-2-review.html':'command-center-2-preview.html','command-center-2-review.webmanifest':'command-center-2.webmanifest'}
def sha(b):return hashlib.sha256(b).hexdigest()
base='20585836e6f6c1f4706d1c2f2d0c718b5facbb4f'
records=[]
for target,source in mapping.items():
    before=(root/target).read_bytes()
    baseline=subprocess.check_output(['git','show',base+':'+target],cwd=root)
    assert before==baseline,'Production differs from protected baseline: '+target
    original=(root/source).read_text()
    staged=original
    for old,new in replacements.items():staged=staged.replace(old,new)
    assert all(k not in staged for k in replacements),'Review URL remains in staged entrypoint'
    assert 'command-center-approved.jpg' in staged
    (dest/target).write_text(staged)
    (dest/(target+'.rollback')).write_bytes(before)
    records.append(dict(target=target,source=source,beforeSha256=sha(before),afterSha256=sha(staged.encode()),reviewSha256=sha(original.encode())))
main=(dest/'command-center-2-preview.html').read_text()
controls=(dest/'command-center-2-controls.html').read_text()
assert './command-center-2-controls.html' in main
assert './command-center-2-preview.html?view=accounts' in controls
assert 'href="./command-center-2.webmanifest"' in main
assert json.loads((root/'command-center-2.webmanifest').read_text())['start_url']=='./command-center-2-preview.html'
assert 'command-center-2-selected-coaches-review.js' in main
assert 'command-center-2-selected-careers-review.js' in main
report=dict(mode='staged-only',revision=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip(),baseline=base,activationAuthorized=False,files=records,remaining=['Cinematic footage acceptance or explicit approval of logo-only fallback','Authenticated physical screen and cable tuning verification','User approval of known historical gaps and production activation'])
(dest/'manifest.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps(report,indent=2))
print('PASS staged two production entrypoints plus exact rollback copies; repository unchanged')
