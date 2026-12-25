"""Refresh Jason's existing Christmas boards; no credentials leave this device."""
import json
import os
import re
import shutil
import subprocess
import time
import urllib.parse
import urllib.request
from pathlib import Path

# Resolve an immutable revision before changing any local launch settings.
request = urllib.request.Request(
    "https://api.github.com/repos/Broncos5523/left-right-/git/ref/heads/main",
    headers={"User-Agent": "ManCave-Christmas-Refresh"})
with urllib.request.urlopen(request, timeout=15) as response:
    REVISION = json.load(response)["object"]["sha"]
if not re.fullmatch(r"[0-9a-f]{40}", REVISION):
    raise SystemExit("Could not verify the current board revision.")
home = Path.home()
base = home / ".man-cave-upper-tv"
gateway = base / "gateway-corrected.cjs"
if not gateway.is_file() or "PREFIX" not in os.environ:
    raise SystemExit("Run this in your existing Man Cave Termux terminal.")
config = json.loads((base / "recovery.json").read_text())
host = config["host"]
if not re.fullmatch(r"192\.168\.4\.\d{1,3}", host):
    raise SystemExit("Unexpected local gateway address; nothing changed.")
service = Path(os.environ["PREFIX"]) / "var/service/upper-board-gateway"
changes = []
for p in [home / "library-uppers.sh", home / "recover.sh", service / "run"]:
    if not p.is_file():
        continue
    old = p.read_text()
    new, count = re.subn(r"(UPPER_TV_REVISION=)([\"']?)[0-9a-f]{40}\2",
                        lambda m: m[1] + m[2] + REVISION + m[2], old)
    if p == service / "run" and not count:
        raise SystemExit("Existing gateway service needs inspection; nothing changed.")
    if new != old:
        changes.append((p, new))
for p, new in changes:
    backup = Path(str(p) + ".before-falling-snow-v3")
    if not backup.exists():
        shutil.copy2(p, backup)
    p.write_text(new)
if (service / "run").is_file():
    subprocess.run(["sv", "restart", str(service)], check=True)
else:
    subprocess.run(["pkill", "-TERM", "-f", "[n]ode .*gateway-corrected[.]cjs"])
    time.sleep(2)
    env = dict(os.environ, UPPER_TV_REVISION=REVISION, UPPER_TV_INTEGRATED="1",
               UPPER_TV_FOOTBALL_PREVIEW="1", UPPER_TV_LOCAL_SCENES="1",
               UPPER_TV_LOCAL_FX="1")
    with (base / "gateway-restart.log").open("a") as log:
        subprocess.Popen(["node", "gateway-corrected.cjs"], cwd=base, env=env,
                         stdin=subprocess.DEVNULL, stdout=log, stderr=log,
                         start_new_session=True)
url = "http://" + host + ":8794/upper-football-dark-turf-live-review.html"
for attempt in range(15):
    try:
        with urllib.request.urlopen(url, timeout=2) as response:
            page = response.read().decode()
        if 'data-christmas="falling-v5"' in page:
            break
    except Exception:
        pass
    time.sleep(1)
else:
    raise SystemExit("New board version not confirmed; TVs left unchanged.")
for device in config["devices"]:
    parts = urllib.parse.urlsplit(device["url"])
    query = [(k, v) for k, v in urllib.parse.parse_qsl(parts.query)
             if k != "christmas"]
    query.append(("christmas", "falling-v5"))
    target = urllib.parse.urlunsplit(parts._replace(
        query=urllib.parse.urlencode(query)))
    try:
        result = subprocess.run(
            ["adb", "-s", device["address"], "shell", "am", "start",
             "-a", "android.intent.action.VIEW", "-d", target],
            timeout=15, capture_output=True, text=True)
        output = result.stdout + result.stderr
        if result.returncode or "Error:" in output or "error:" in output:
            print(device["side"] + ": player connection needs attention.")
        else:
            print(device["side"] + ": refreshed to falling snow.")
    except subprocess.TimeoutExpired:
        print(device["side"] + ": launch timed out.")
print("Reselect your current game in the controller to refresh both wings.")
