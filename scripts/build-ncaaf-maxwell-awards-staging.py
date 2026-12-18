#!/usr/bin/env python3
"""Stage attributable NCAA football Maxwell Award history; never promote to production."""
import hashlib
import json
import pathlib
import re
import urllib.request
import urllib.robotparser
from html.parser import HTMLParser

URL = "https://en.wikipedia.org/wiki/Maxwell_Award"
UA = "ManCaveSportsBookHistoryAudit/1.0"
OUT = pathlib.Path("ncaaf-maxwell-awards-staging")
FIRST, LAST = 1937, 2025

def get(url, limit):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=45) as response:
        raw = response.read(limit + 1)
    if len(raw) > limit:
        raise RuntimeError("Source exceeds byte limit")
    return raw

class Tables(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.depth = 0
        self.hidden = 0
        self.tables = []
        self.table = None
        self.row = None
        self.cell = None

    def handle_starttag(self, tag, attrs):
        if tag == "table":
            self.depth += 1
            if self.depth == 1:
                self.table = []
        if self.depth != 1:
            return
        if tag == "tr":
            self.row = []
        elif tag in ("td", "th") and self.row is not None:
            self.cell = []
        elif tag in ("sup", "script", "style"):
            self.hidden += 1
        elif tag == "br" and self.cell is not None:
            self.cell.append(" ")

    def handle_data(self, data):
        if self.depth == 1 and self.cell is not None and not self.hidden:
            self.cell.append(data)

    def handle_endtag(self, tag):
        if tag == "table":
            if self.depth == 1:
                self.tables.append(self.table)
                self.table = self.row = self.cell = None
            self.depth = max(0, self.depth - 1)
            return
        if self.depth != 1:
            return
        if tag in ("sup", "script", "style"):
            self.hidden = max(0, self.hidden - 1)
        elif tag in ("td", "th") and self.cell is not None:
            self.row.append(" ".join("".join(self.cell).split()))
            self.cell = None
        elif tag == "tr" and self.row is not None:
            self.table.append(self.row)
            self.row = None

def clean_label(value):
    return re.sub(r"\s+\(\d+\)$", "", value).strip()

def parse(raw):
    parser = Tables()
    parser.feed(raw.decode("utf-8"))
    candidates = []
    for table in parser.tables:
        for i, header in enumerate(table):
            h = [x.casefold() for x in header]
            if len(h) >= 4 and h[:2] == ["year", "player"] and h[2].startswith("pos") and h[3] == "school":
                candidates.append(table[i+1:])
    if len(candidates) != 1:
        raise ValueError(f"Expected exactly one award winners table; found {len(candidates)}")
    rows = []
    for row in candidates[0]:
        if not row or not re.fullmatch(r"\d{4}", row[0]):
            continue
        y = int(row[0])
        if not FIRST <= y <= LAST:
            continue
        if len(row) < 4:
            raise ValueError(f"Malformed award row: {row}")
        name, position, school = clean_label(row[1]), row[2], clean_label(row[3])
        if not all((name, position, school)):
            raise ValueError(f"Empty award field for {y}")
        rows.append({"year": y, "recipient": name, "school": school, "position": position})
    years = [r["year"] for r in rows]
    if sorted(years) != list(range(FIRST, LAST+1)):
        raise ValueError("Missing or duplicate award years; refusing to publish")
    by_year = {r["year"]: r for r in rows}
    # Independently documented historical anchors. No fuzzy player ID merges.
    benchmarks = {1937: ("Clint Frank", "Yale"), 1984: ("Doug Flutie", "Boston College"),
                  2007: ("Tim Tebow", "Florida"), 2008: ("Tim Tebow", "Florida"),
                  2024: ("Ashton Jeanty", "Boise State"), 2025: ("Fernando Mendoza", "Indiana")}
    for y, (name, school) in benchmarks.items():
        if (by_year[y]["recipient"], by_year[y]["school"]) != (name, school):
            raise ValueError(f"Benchmark mismatch {y}: {by_year[y]}")
    return sorted(rows, key=lambda r:r["year"])

def main():
    robots = urllib.robotparser.RobotFileParser()
    robots.parse(get("https://en.wikipedia.org/robots.txt", 500000).decode("utf-8").splitlines())
    if not robots.can_fetch(UA, URL):
        raise RuntimeError("Source access not permitted by robots policy")
    raw = get(URL, 4000000)
    rows = parse(raw)
    series = {"id":"maxwell-player", "award":"Maxwell Award", "firstYear":FIRST,
              "lastYear":LAST, "source":URL, "rows":rows}
    report = {"league":"NCAAF", "source":URL, "sourceSha256":hashlib.sha256(raw).hexdigest(),
              "attribution":"Wikipedia contributors", "license":"CC BY-SA 4.0",
              "licenseUrl":"https://creativecommons.org/licenses/by-sa/4.0/",
              "reference":"https://collegepressbox.com/awards/maxwell-award/all-time-winners/",
              "series":[series], "productionPromotionAllowed":False,
              "policy":"Source labels retained except trailing repeat-winner counts; no identity merges. Scope ends at 2025. Historical anchors and contiguous season coverage checked, not an independent all-row comparison. Source rights and factual review before production."}
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT/"awards.json").write_text(json.dumps(report, ensure_ascii=False, separators=(",",":"))+"\n", encoding="utf-8")
    print("NCAAF_MAXWELL_STAGING", json.dumps({"rows":len(rows),"firstYear":FIRST,"lastYear":LAST,"gaps":[],"productionPromotionAllowed":False}), flush=True)

if __name__ == "__main__":
    main()
