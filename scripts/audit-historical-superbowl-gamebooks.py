#!/usr/bin/env python3
"""One-pass inventory and coverage review for historical Super Bowls I–XXXIII.

No statistical guesses, OCR, source-PDF publication, or production writes.
Optional network mode reads only publicly linked PDFs, respecting robots rules.
"""
import argparse
import hashlib
import json
import re
import subprocess
import tempfile
import time
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlparse
from urllib.request import Request, urlopen
from urllib.robotparser import RobotFileParser

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / "data/historical-source-pilots/nfl"
UA = "MCSB-Historical-Source-Audit/1.0"
MAX_BYTES = 25 * 1024 * 1024
ROBOTS = {}

class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []
    def handle_starttag(self, tag, attrs):
        for k, v in attrs:
            if v and k in ("href", "src", "data") and tag in ("a", "iframe", "embed", "object"):
                self.links.append(v)

def allowed(url):
    p = urlparse(url)
    if p.scheme != "https" or p.hostname not in ("football-austria.com", "www.football-austria.com"):
        return False
    origin = p.scheme + "://" + p.netloc
    if origin not in ROBOTS:
        rp = RobotFileParser(origin + "/robots.txt")
        try:
            rp.read()
            ROBOTS[origin] = rp
        except Exception:
            return False
    return ROBOTS[origin].can_fetch(UA, url)

def fetch(url):
    if not allowed(url):
        raise ValueError("source_not_allowed_or_robots_unavailable")
    time.sleep(1.5)
    with urlopen(Request(url, headers={"User-Agent": UA}), timeout=20) as r:
        if not allowed(r.geturl()):
            raise ValueError("redirect_not_allowed")
        blob = r.read(MAX_BYTES + 1)
        if len(blob) > MAX_BYTES:
            raise ValueError("source_exceeds_size_limit")
        return blob, r.geturl()

def inspect_pdf(entry):
    candidates = []
    if entry.get("pdfUrl"):
        candidates.append(entry["pdfUrl"])
    try:
        page, resolved = fetch(entry["archiveLink"])
        if page.startswith(b"%PDF-"):
            candidates.insert(0, resolved)
        else:
            parser = Links()
            parser.feed(page.decode("utf-8", errors="replace"))
            candidates.extend(urljoin(resolved, link) for link in parser.links
                              if urlparse(link).path.lower().endswith(".pdf"))
    except Exception as exc:
        archive_error = str(exc)[:200]
    else:
        archive_error = None
    errors = []
    # Prefer exact SB number in filename; refuse ambiguous links.
    number = entry["superBowl"]
    candidates = list(dict.fromkeys(candidates))
    exact = [u for u in candidates if re.fullmatch(r"sb[-_ ]?0*" + str(number) + r"\.pdf", Path(urlparse(u).path).name, re.I)]
    if exact:
        candidates = exact
    elif len(candidates) != 1:
        return {"state": "manual_link_review", "archive_error": archive_error, "candidate_count": len(candidates)}
    for url in candidates:
        try:
            data, final = fetch(url)
            if not data.startswith(b"%PDF-"):
                raise ValueError("not_pdf")
            with tempfile.TemporaryDirectory() as directory:
                pdf = Path(directory) / "source.pdf"
                pdf.write_bytes(data)
                info = subprocess.run(["pdfinfo", str(pdf)], capture_output=True, text=True, timeout=30, check=True).stdout
                pages = int(re.search(r"^Pages:\s+(\d+)", info, re.M).group(1))
                result = subprocess.run(["pdftotext", "-layout", str(pdf), "-"], capture_output=True, text=True, timeout=60, check=True)
                extracted = result.stdout.split("\f")[:pages]
                page_info = []
                for i in range(pages):
                    text = extracted[i] if i < len(extracted) else ""
                    norm = " ".join(text.upper().split())
                    tags = [label for label, pattern in (
                        ("defensive_statistics", r"DEFENSIVE STATISTICS"),
                        ("starting_lineups", r"STARTING LINE.?UPS"),
                        ("individual_statistics", r"INDIVIDUAL STATISTICS"),
                        ("team_statistics", r"TEAM STATISTICS"),
                        ("play_by_play", r"PLAY.BY.PLAY"),
                        ("unofficial", r"UNOFFICIAL")
                    ) if re.search(pattern, norm)]
                    page_info.append({"page": i+1, "text_characters": len(text.strip()), "heading_candidates": tags})
                return {"state": "pdf_checked", "url": final, "sha256": hashlib.sha256(data).hexdigest(),
                        "pages": pages, "page_inventory": page_info,
                        "visual_review_required": True,
                        "scan_only_pages": sum(p["text_characters"] < 30 for p in page_info)}
        except Exception as exc:
            errors.append(str(exc)[:200])
    return {"state": "unavailable_or_unverified", "errors": errors, "archive_error": archive_error}

def main():
    p = argparse.ArgumentParser()
    p.add_argument("--network", action="store_true")
    p.add_argument("--output", type=Path, required=True)
    args = p.parse_args()
    inventory = json.loads((BASE / "super-bowls-i-xxxiii-primary-source-inventory.json").read_text())
    sources = {g["superBowl"]: g for g in inventory["games"]}
    if set(sources) != set(range(1, 34)):
        raise ValueError("expected historical games I–XXXIII")
    covered = {}
    for path in sorted(BASE.glob("*primary-gamebook*audit.json")):
        doc = json.loads(path.read_text())
        for game in doc.get("games", [doc]):
            bowl = game.get("superBowl")
            if bowl not in sources:
                continue
            if game.get("gameId") != sources[bowl]["gameId"]:
                raise ValueError(f"game identity mismatch: {path.name}")
            rows = game.get("players", game.get("rows", []))
            covered.setdefault(bowl, []).append({
                "file": str(path.relative_to(ROOT)), "source_rows": len(rows),
                "stat_cells": sum(len(row.get("stats", {})) for row in rows),
                "failed_checks": sum(c.get("match") is False for c in game.get("checks", [])),
                "source_review_required": True})
    records = []
    for bowl, entry in sorted(sources.items()):
        staged = covered.get(bowl, [])
        record = {"superBowl": bowl, "gameId": entry["gameId"], "existing_primary_staging": staged,
                  "needs_primary_stat_extraction": not bool(staged), "complete_box_certified": False,
                  "source": inspect_pdf(entry) if args.network else {"state": "not_checked_this_run",
                  "candidate_url": entry.get("pdfUrl"), "archive_link": entry["archiveLink"]}}
        records.append(record)
        print(f"SB {bowl}: staged={bool(staged)} source={record['source']['state']}", flush=True)
    report = {"schema": "mcsb.nfl.bulk-superbowl-coverage-review.v1",
              "historical_games": len(records), "games_with_primary_staging": len(covered),
              "remaining_primary_extraction": sum(r["needs_primary_stat_extraction"] for r in records),
              "source_states": dict(Counter(r["source"]["state"] for r in records)),
              "complete_boxes_certified": 0, "production_writes": 0,
              "notes": ["Existing staging coverage is not source authentication.",
                        "No OCR or invented statistics. Scan-only pages require visual review.",
                        "No original PDFs or extracted text retained or published."],
              "games": records}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps({k:v for k,v in report.items() if k != "games"}, indent=2))

if __name__ == "__main__":
    main()
