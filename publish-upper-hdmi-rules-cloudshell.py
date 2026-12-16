#!/usr/bin/env python3
"""Owner-operated Firebase rules migration. No credentials are stored or displayed."""
import json, os, pathlib, subprocess, sys, tempfile, re
URL = "https://man-cave-left-right-default-rtdb.firebaseio.com/.settings/rules.json"
OLD = {"device":"newData.val() === 'right-65' || newData.val() === 'left-19' || newData.val() === 'right-19' || newData.val() === 'soundbar' || newData.val() === 'apple-tv' || newData.val() === 'onn-server' || newData.val() === 'onn-portrait' || newData.val() === 'xbox'","key":"newData.isString() && (((newData.parent().child('device').val() === 'right-65' || newData.parent().child('device').val() === 'left-19' || newData.parent().child('device').val() === 'right-19') && newData.val().matches(/^(Home|Back|Up|Down|Left|Right|Select|Play|Rev|Fwd|InstantReplay|Info|Apps|Launch:[a-zA-Z0-9_-]{1,64})$/)) || (newData.parent().child('device').val() === 'soundbar' && newData.val().matches(/^(PowerOn|PowerOff|VolumeDown|VolumeUp|Mute|InputHdmi2|InputHdmi3|InputBluetooth)$/)) || (newData.parent().child('device').val() === 'apple-tv' && newData.val() === 'Glance') || ((newData.parent().child('device').val() === 'onn-server' || newData.parent().child('device').val() === 'onn-portrait') && newData.val().matches(/^(Status|RestoreBoard)$/)) || (newData.parent().child('device').val() === 'xbox' && newData.val().matches(/^(PowerOn|PowerOff|Apps|Launch:[a-zA-Z0-9]{8,32})$/)))"}
NEW = {"device":"newData.val() === 'right-65' || newData.val() === 'left-19' || newData.val() === 'right-19' || newData.val() === 'soundbar' || newData.val() === 'apple-tv' || newData.val() === 'onn-server' || newData.val() === 'onn-portrait' || newData.val() === 'xbox' || newData.val() === 'upper-samsung'","key":"newData.isString() && (((newData.parent().child('device').val() === 'right-65' || newData.parent().child('device').val() === 'left-19' || newData.parent().child('device').val() === 'right-19') && newData.val().matches(/^(Home|Back|Up|Down|Left|Right|Select|Play|Rev|Fwd|InstantReplay|Info|Apps|Launch:[a-zA-Z0-9_-]{1,64})$/)) || (newData.parent().child('device').val() === 'soundbar' && newData.val().matches(/^(PowerOn|PowerOff|VolumeDown|VolumeUp|Mute|InputHdmi2|InputHdmi3|InputBluetooth)$/)) || (newData.parent().child('device').val() === 'apple-tv' && newData.val() === 'Glance') || ((newData.parent().child('device').val() === 'onn-server' || newData.parent().child('device').val() === 'onn-portrait') && newData.val().matches(/^(Status|RestoreBoard)$/)) || (newData.parent().child('device').val() === 'xbox' && newData.val().matches(/^(PowerOn|PowerOff|Apps|Launch:[a-zA-Z0-9]{8,32})$/)) || (newData.parent().child('device').val() === 'upper-samsung' && newData.val().matches(/^(InputHdmi1|InputHdmi3)$/)))"}

def main():
    if len(sys.argv) != 1:
        raise SystemExit("Run without arguments; the existing unique scoped owner is detected automatically.")
    project = subprocess.check_output(["gcloud","config","get-value","project"], text=True).strip()
    if project != "man-cave-left-right":
        raise SystemExit("Wrong Cloud Shell project; no changes.")
    token = subprocess.check_output(["gcloud","auth","print-access-token"], text=True).strip()
    if not token:
        raise SystemExit("Google authorization unavailable.")
    def call(method="GET", payload=None):
        args = ["curl","-fsS","--max-time","45","-X",method,"-H","Authorization: Bearer "+token,URL]
        if payload is not None:
            args += ["-H","Content-Type: application/json","--data-binary","@-"]
        return subprocess.run(args,input=payload,stdout=subprocess.PIPE,check=True).stdout
    raw = call()
    original = json.loads(raw)
    with tempfile.NamedTemporaryFile(prefix="firebase-rules-before-upper-hdmi-",suffix=".json",dir=pathlib.Path.home(),delete=False) as f:
        f.write(raw)
        backup = f.name
    print("Fresh live backup saved:",backup,flush=True)
    updated = json.loads(raw)
    owners = updated["rules"]["hardwareDevices"]
    candidates = []
    for uid, scope in owners.items():
        if not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", uid) or not isinstance(scope, dict):
            continue
        branch = scope.get("requests", {}).get("$id", {})
        if all(branch.get(field, {}).get(".validate") in (OLD[field], NEW[field]) for field in ("device", "key")):
            candidates.append(branch)
    if len(candidates) != 1:
        raise SystemExit("Expected exactly one matching explicit owner scope; no rules published.")
    branch = candidates[0]
    for field in ("device","key"):
        if branch[field][".validate"] not in (OLD[field],NEW[field]):
            raise SystemExit("Unexpected "+field+" validation; stopped without publishing.")
        branch[field][".validate"] = NEW[field]
    if updated == original:
        print("UPPER HDMI RULES ALREADY PRESENT — verified live.")
        return
    if json.loads(call()) != original:
        raise SystemExit("Live rules changed during preparation; stopped without publishing.")
    call("PUT",json.dumps(updated).encode())
    actual = json.loads(call())
    if actual != updated:
        raise SystemExit("Read-back mismatch; inspect live rules and saved backup.")
    print("UPPER HDMI RULES PUBLISHED AND VERIFIED — all other rules unchanged.")
if __name__ == "__main__":
    try:
        main()
    except (KeyError,TypeError,ValueError,subprocess.CalledProcessError,OSError):
        sys.exit("Migration stopped or verification failed. Inspect backup and live rules before retrying.")
