#!/usr/bin/env python3
"""Narrow owner-operated migration. No credentials or pairing values are printed."""
import copy, json, pathlib, re, subprocess, tempfile, urllib.request
OLD = {'device': "newData.val() === 'right-65' || newData.val() === 'left-19' || newData.val() === 'right-19' || newData.val() === 'soundbar' || newData.val() === 'apple-tv' || newData.val() === 'onn-server' || newData.val() === 'onn-portrait' || newData.val() === 'xbox' || newData.val() === 'upper-samsung'", 'key': "newData.isString() && (((newData.parent().child('device').val() === 'right-65' || newData.parent().child('device').val() === 'left-19' || newData.parent().child('device').val() === 'right-19') && newData.val().matches(/^(Home|Back|Up|Down|Left|Right|Select|Play|Rev|Fwd|InstantReplay|Info|Apps|Launch:[a-zA-Z0-9_-]{1,64})$/)) || (newData.parent().child('device').val() === 'soundbar' && newData.val().matches(/^(PowerOn|PowerOff|VolumeDown|VolumeUp|Mute|InputHdmi2|InputHdmi3|InputBluetooth)$/)) || (newData.parent().child('device').val() === 'apple-tv' && newData.val() === 'Glance') || ((newData.parent().child('device').val() === 'onn-server' || newData.parent().child('device').val() === 'onn-portrait') && newData.val().matches(/^(Status|RestoreBoard)$/)) || (newData.parent().child('device').val() === 'xbox' && newData.val().matches(/^(PowerOn|PowerOff|Apps|Launch:[a-zA-Z0-9]{8,32})$/)) || (newData.parent().child('device').val() === 'upper-samsung' && newData.val().matches(/^(InputHdmi1|InputHdmi3)$/)))", 'scene': 'newData.isString() && newData.val().matches(/^(game-time|nfl-game-day|xbox-and-chill|nba-2k27|play-madden|gta6|watch-wwe|first-amendment-audits)$/)'}
NEW = {'device': "newData.val() === 'right-65' || newData.val() === 'left-19' || newData.val() === 'right-19' || newData.val() === 'soundbar' || newData.val() === 'apple-tv' || newData.val() === 'onn-server' || newData.val() === 'onn-portrait' || newData.val() === 'xbox' || newData.val() === 'upper-samsung' || newData.val() === 'side-65'", 'key': "newData.isString() && (((newData.parent().child('device').val() === 'right-65' || newData.parent().child('device').val() === 'left-19' || newData.parent().child('device').val() === 'right-19') && newData.val().matches(/^(Home|Back|Up|Down|Left|Right|Select|Play|Rev|Fwd|InstantReplay|Info|Apps|Launch:[a-zA-Z0-9_-]{1,64})$/)) || (newData.parent().child('device').val() === 'soundbar' && newData.val().matches(/^(PowerOn|PowerOff|VolumeDown|VolumeUp|Mute|InputHdmi2|InputHdmi3|InputBluetooth)$/)) || (newData.parent().child('device').val() === 'apple-tv' && newData.val() === 'Glance') || ((newData.parent().child('device').val() === 'onn-server' || newData.parent().child('device').val() === 'onn-portrait') && newData.val().matches(/^(Status|RestoreBoard)$/)) || (newData.parent().child('device').val() === 'xbox' && newData.val().matches(/^(PowerOn|PowerOff|Apps|Launch:[a-zA-Z0-9]{8,32})$/)) || (newData.parent().child('device').val() === 'upper-samsung' && newData.val().matches(/^(InputHdmi1|InputHdmi3)$/)) || (newData.parent().child('device').val() === 'side-65' && newData.val().matches(/^(Status|PowerOn|PowerOff|InputHdmi1|InputHdmi2)$/)))", 'scene': 'newData.isString() && newData.val().matches(/^(playstation-5|game-time|nfl-game-day|xbox-and-chill|nba-2k27|play-madden|gta6|watch-wwe|first-amendment-audits)$/)'}
URL = "https://man-cave-left-right-default-rtdb.firebaseio.com/.settings/rules.json"
def migrate(original):
    updated=copy.deepcopy(original)
    candidates=[]
    for uid,scope in updated.get('rules',{}).get('hardwareDevices',{}).items():
        if not re.fullmatch(r'[A-Za-z0-9_-]{1,128}',uid) or not isinstance(scope,dict):
            continue
        request=scope.get('requests',{}).get('$id',{})
        if all(request.get(k,{}).get('.validate') in (OLD[k],NEW[k]) for k in ('device','key')):
            candidates.append((uid,request))
    if len(candidates)!=1:
        raise ValueError('Expected one known explicit owner scope; no rules changed')
    uid,request=candidates[0]
    scene=updated['rules'].get('hardwareScenes',{}).get(uid,{}).get('request',{}).get('scene',{})
    if scene.get('.validate') not in (OLD['scene'],NEW['scene']):
        raise ValueError('Unexpected scene validation; no rules changed')
    for key in ('device','key'):
        request[key]['.validate']=NEW[key]
    scene['.validate']=NEW['scene']
    return updated

def main():
    project=subprocess.check_output(['gcloud','config','get-value','project'],text=True).strip()
    if project!='man-cave-left-right':
        raise SystemExit('Select project man-cave-left-right first; no changes made')
    token=subprocess.check_output(['gcloud','auth','print-access-token'],text=True).strip()
    if not token:
        raise SystemExit('Google authorization unavailable')
    def call(method='GET',body=None):
        request=urllib.request.Request(URL,data=body,method=method,headers={'Authorization':'Bearer '+token,'Content-Type':'application/json'})
        with urllib.request.urlopen(request,timeout=45) as response:
            return response.read()
    raw=call();original=json.loads(raw);updated=migrate(original)
    if updated==original:
        print('PS5 SIDE TV RULES ALREADY PRESENT — verified live.')
        return
    with tempfile.NamedTemporaryFile(prefix='firebase-rules-before-ps5-',suffix='.json',dir=pathlib.Path.home(),delete=False) as backup:
        backup.write(raw)
        backup_path=backup.name
    if json.loads(call())!=original:
        raise SystemExit('Live rules changed during preparation; no update published')
    call('PUT',json.dumps(updated).encode())
    if json.loads(call())!=updated:
        raise SystemExit('Rules verification mismatch; inspect the saved backup before retrying')
    print('PS5 SIDE TV RULES PUBLISHED AND VERIFIED — ownership, authentication and other commands preserved.')
    print('Backup:',backup_path)
if __name__=='__main__':
    main()
