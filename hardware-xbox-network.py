"""Local Xbox Network acceptance utility; no IR, no Harmony, no Firebase tokens.
Requires python-xbox[cli]==0.4.0. Microsoft authentication occurs in the user's browser.
"""
import argparse
import asyncio
import getpass
import json
import os
from pathlib import Path
import secrets
from urllib.parse import parse_qs, urlparse

from pythonxbox.api.client import XboxLiveClient
from pythonxbox.authentication.manager import AuthenticationManager
from pythonxbox.authentication.models import OAuth2TokenResponse
from pythonxbox.common.signed_session import SignedSession
from pythonxbox.scripts import CLIENT_ID, CLIENT_SECRET, REDIRECT_URI

ROOT = Path.home() / ".mcsb-xbox-network"
TOKENS = ROOT / "tokens.json"
TARGET = ROOT / "console.json"

def save(path, value):
    ROOT.mkdir(mode=0o700, exist_ok=True)
    os.chmod(ROOT, 0o700)
    tmp = path.with_suffix(".tmp")
    with os.fdopen(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
        f.write(value)
    os.chmod(tmp, 0o600)
    tmp.replace(path)

async def run(action):
    async with SignedSession() as session:
        mgr = AuthenticationManager(session, CLIENT_ID, CLIENT_SECRET, REDIRECT_URI)
        if action == "authorize":
            state = secrets.token_urlsafe(24)
            print("Open this Microsoft sign-in URL on your iPhone:")
            print(mgr.generate_authorization_url(state=state), flush=True)
            print("After signing in, the localhost page may fail to load. Copy its full address, then paste it into the hidden terminal prompt. Do not share it in chat.")
            url = urlparse(getpass.getpass("Callback address: "))
            expected = urlparse(REDIRECT_URI)
            if (url.scheme, url.netloc, url.path) != (expected.scheme, expected.netloc, expected.path):
                raise ValueError("Unexpected callback address")
            query = parse_qs(url.query)
            if query.get("state") != [state] or len(query.get("code", [])) != 1:
                raise ValueError("Invalid authorization response")
            await mgr.request_tokens(query["code"][0])
        else:
            if not TOKENS.exists():
                raise ValueError("Authorize first")
            mgr.oauth = OAuth2TokenResponse.model_validate_json(TOKENS.read_text())
            await mgr.refresh_tokens()
        save(TOKENS, mgr.oauth.model_dump_json())
        client = XboxLiveClient(mgr)
        if action in ("authorize", "select"):
            consoles = await client.smartglass.get_console_list()
            if consoles.status.error_code != "OK":
                raise ValueError("Console list rejected")
            items = [c for c in consoles.result if c.remote_management_enabled]
            if not items:
                raise ValueError("No remote-enabled console found")
            for index, console in enumerate(items, 1):
                print(f"{index}. {console.name} ({console.console_type}, {console.power_state})")
            choice = int(input("Select your console number: "))
            if not 1 <= choice <= len(items):
                raise ValueError("Invalid console selection")
            save(TARGET, json.dumps({"id":items[choice-1].id}))
            print("Xbox selected. No power command sent.")
            return
        if not TARGET.exists():
            raise ValueError("Select a console first")
        target = json.loads(TARGET.read_text())["id"]
        if action == "status":
            result = await client.smartglass.get_console_status(target)
            if result.status.error_code != "OK":
                raise ValueError("Console status rejected")
            print(json.dumps({"status":"accepted","power":str(result.power_state)}))
            return
        result = await (client.smartglass.wake_up(target) if action == "on" else client.smartglass.turn_off(target))
        if result.status.error_code != "OK":
            raise ValueError("Xbox Network rejected power command: "+str(result.status.error_code))
        print(json.dumps({"status":"accepted","verified":False,"message":"Xbox Network acknowledged command; inspect actual console."}))

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["authorize","select","status","on","off"])
    try:
        asyncio.run(run(parser.parse_args().action))
    except Exception as exc:
        # Never print exception request contents, OAuth callbacks, or tokens.
        print("Xbox operation failed:", type(exc).__name__)
        if isinstance(exc, ValueError):
            print("Check authorization, console selection or reported network status.")
        raise SystemExit(1)
