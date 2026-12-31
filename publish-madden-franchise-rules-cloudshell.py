#!/usr/bin/env python3
"""Owner-operated, exact-enum migration. Never broadens authentication or paths."""
import copy, json, pathlib, re, subprocess, tempfile, urllib.request
OLD = 'newData.isString() && newData.val().matches(/^(playstation-5|game-time|nfl-game-day|xbox-and-chill|nba-2k27|play-madden|gta6|watch-wwe|first-amendment-audits)$/)'
NEW = OLD.replace('|play-madden|gta6', '|play-madden|madden-franchise|madden-franchise-restore|gta6')
URL = "https://man-cave-left-right-default-rtdb.firebaseio.com/.settings/rules.json"

def migrate(original):
    updated=copy.deepcopy(original)
    candidates=[]
    for uid,scope in updated.get('rules',{}).get('hardwareScenes',{}).items():
        if not re.fullmatch(r'[A-Za-z0-9_-]{1,128}',uid) or not isinstance(scope,dict):
            continue
        request=scope.get('request',{})
        scene=request.get('scene',{})
        if scene.get('.validate') in (OLD,NEW):
            candidates.append((uid,request,scene))
    if len(candidates)!=1:
        raise ValueError('Expected one known explicit scene owner scope; no rules changed')
    uid,request,scene=candidates[0]
    # Keep the existing dedicated owner and scoped hardware bridge prerequisites.
    scope=updated['rules']['hardwareScenes'][uid]
    if uid not in request.get('.write','') or 'auth.uid' not in request.get('.write','') or 'auth.uid' not in scope.get('.read','') or 'anonymous' not in request.get('.write',''):
        raise ValueError('Unexpected owner authentication scope; no rules changed')
    scene['.validate']=NEW
    return updated

def main():
    project=subprocess.check_output(['gcloud','config','get-value','project'],text=True).strip()
    if project!='man-cave-left-right':
        raise SystemExit('Select project man-cave-left-right first; no changes made')
    token=subprocess.check_output(['gcloud','auth','print-access-token'],text=True).strip()
    if not token: raise SystemExit('Google authorization unavailable')
    def call(method='GET',body=None):
        request=urllib.request.Request(URL,data=body,method=method,headers={'Authorization':'Bearer '+token,'Content-Type':'application/json'})
        with urllib.request.urlopen(request,timeout=45) as response: return response.read()
    raw=call(); original=json.loads(raw);updated=migrate(original)
    if updated==original:
        print('MADDEN FRANCHISE SCENE RULES ALREADY PRESENT — verified live.')
        return
    with tempfile.NamedTemporaryFile(prefix='firebase-rules-before-madden-franchise-',suffix='.json',dir=pathlib.Path.home(),delete=False) as backup:
        backup.write(raw);backup_path=backup.name
    if json.loads(call())!=original:
        raise SystemExit('Live rules changed during preparation; no update published')
    call('PUT',json.dumps(updated).encode())
    if json.loads(call())!=updated:
        raise SystemExit('Rules verification mismatch; inspect saved backup before retrying')
    print('MADDEN FRANCHISE SCENE RULES PUBLISHED AND VERIFIED — existing ownership, authentication and commands preserved.')
    print('Backup:',backup_path)

if __name__=='__main__':
    main()
