#!/usr/bin/env python3
"""Import Retrosheet's historical transactions without guessing dates or identities.

Source transaction IDs group multi-player deals; they are not unique row keys.
Year shards use the documented source columns plus sourceLine, preserving blanks,
approximate-date markers, minor-league text and non-major-league player names.
"""
import argparse
import collections
import csv
import hashlib
import io
import json
import pathlib
import re
import urllib.request
import zipfile

URL = "https://www.retrosheet.org/transactions/tranDB.zip"
DOCUMENTATION = "https://www.retrosheet.org/transactions/readme.txt"
TERMS = "https://www.retrosheet.org/notice.txt"
ATTRIBUTION = ('The information used here was obtained free of charge from and is copyrighted by Retrosheet. '
               'Interested parties may contact Retrosheet at "www.retrosheet.org".')
COLUMNS = ["primaryDate", "time", "approximate", "secondaryDate", "secondaryApproximate",
           "transactionId", "player", "type", "fromTeam", "fromLeague", "toTeam", "toLeague",
           "draftType", "draftRound", "pickNumber", "info"]
PLAYER_ID = re.compile(r"[a-z]{5}[0-9]{3}\Z")


def date_metadata(raw, approximate=""):
    """Do not turn a year or month into a fabricated exact calendar date."""
    if not raw:
        return {"raw": raw, "precision": "unknown", "approximate": approximate == "@"}
    if not re.fullmatch(r"[0-9]{8}", raw) or approximate not in ("", "@"):
        return {"raw": raw, "precision": "invalid_source_date", "approximate": approximate == "@"}
    year, month, day = int(raw[:4]), int(raw[4:6]), int(raw[6:])
    if not 1 <= year <= 9999 or not 0 <= month <= 12 or not 0 <= day <= 31 or (month == 0 and day != 0):
        return {"raw": raw, "precision": "invalid_source_date", "approximate": approximate == "@"}
    if month and day:
        import datetime
        try:
            datetime.date(year, month, day)
        except ValueError:
            return {"raw": raw, "precision": "invalid_source_date", "approximate": approximate == "@"}
    return {"raw": raw, "precision": "before_season" if not month else "month" if not day else "day",
            "approximate": approximate == "@"}


def player_identity(raw):
    if PLAYER_ID.fullmatch(raw):
        return {"namespace": "retrosheet", "sourcePlayerId": raw, "status": "source_id"}
    return {"namespace": None, "sourcePlayerId": None,
            "status": "unresolved_name" if raw else "no_player", "sourceLabel": raw or None}


def parse_archive(raw):
    """Return all source rows, including duplicate rows with separate evidence lines."""
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        if archive.testzip() is not None:
            raise ValueError("archive CRC failure")
        if "tran.txt" not in archive.namelist() or "readme.txt" not in archive.namelist():
            raise ValueError("unexpected Retrosheet transaction archive")
        if archive.getinfo("tran.txt").file_size > 40_000_000:
            raise ValueError("unexpected transaction file size")
        text = archive.read("tran.txt").decode("latin-1")
        documentation = archive.read("readme.txt")
    rows = []
    for line, row in enumerate(csv.reader(io.StringIO(text)), 1):
        if len(row) != len(COLUMNS):
            raise ValueError(f"transaction source line {line}: expected 16 columns, got {len(row)}")
        date_metadata(row[0], row[2])
        date_metadata(row[3], row[4])
        if not row[5] or not row[5].isdigit():
            raise ValueError(f"invalid transaction at source line {line}")
        rows.append([line, *row])
    return rows, documentation


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


def acquire(raw, out):
    rows, documentation = parse_archive(raw)
    digest = hashlib.sha256(raw).hexdigest()
    grouped = collections.defaultdict(list)
    for row in rows:
        if not re.fullmatch(r"[0-9]{8}", row[1]):
            raise ValueError(f"unusable primary year on source line {row[0]}")
        grouped[int(row[1][:4])].append(row)
    years = []
    for year, year_rows in sorted(grouped.items()):
        payload = {"schema": 1, "year": year, "sourceSha256": digest, "sourceMember": "tran.txt",
                   "columns": ["sourceLine", *COLUMNS], "records": year_rows, "attribution": ATTRIBUTION}
        write(out / "seasons" / f"{year}.json", payload)
        years.append({"year": year, "rows": len(year_rows),
                      "transactionGroups": len({r[6] for r in year_rows}),
                      "sourcePlayerIds": len({r[7] for r in year_rows if PLAYER_ID.fullmatch(r[7])})})
    source_rows = [r[1:] for r in rows]
    identities = collections.Counter(player_identity(r[7])["status"] for r in rows)
    manifest = {"schema": 1, "collection": "Retrosheet historical transactions", "ecosystem": "MLB",
                "sourceUrl": URL, "sourceSha256": digest, "documentationUrl": DOCUMENTATION,
                "documentationSha256": hashlib.sha256(documentation).hexdigest(), "termsUrl": TERMS,
                "attribution": ATTRIBUTION, "sourceRows": len(rows),
                "distinctTransactionGroups": len({r[6] for r in rows}),
                "duplicateExactSourceRows": len(source_rows) - len({tuple(r) for r in source_rows}),
                "sourcePlayerIds": len({r[7] for r in rows if PLAYER_ID.fullmatch(r[7])}),
                "identityRows": dict(identities), "approximatePrimaryDates": sum(r[3] == "@" for r in rows),
                "primaryDatePrecision": dict(collections.Counter(date_metadata(r[1], r[3])["precision"] for r in rows)),
                "invalidDateRows": [{"sourceLine": r[0], "primaryDate": r[1], "secondaryDate": r[4]}
                                    for r in rows if any(date_metadata(r[i], r[j])["precision"] == "invalid_source_date"
                                                       for i, j in ((1, 3), (4, 5)))],
                "transactionTypes": dict(sorted(collections.Counter(r[8].strip() for r in rows).items())),
                "coverage": years, "classification": "verified_source_observation",
                "status": "historical source staging; not integrated into player profiles",
                "limitations": ["Retrosheet states this database is no longer maintained; this is not a current transaction feed.",
                                "Source transaction IDs group deals and are not unique row IDs; release hash plus tran.txt line identifies evidence.",
                                "Source player IDs are not automatically merged with Lahman or other namespaces; non-ID names remain unresolved.",
                                "Approximate and incomplete dates retain their source precision; 0000 means before the season, possibly the previous year.",
                                "Invalid source calendar dates are retained and reported for review; they must not become exact dates or event-order evidence.",
                                "Source team and league labels include minor leagues and are not verified franchise mappings.",
                                "Transaction records do not establish game participation, box-score coverage or official statistical eligibility."]}
    write(out / "manifest.json", manifest)
    (out / "source-readme.txt").write_bytes(documentation)
    return manifest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=pathlib.Path, help="Reuse an already downloaded source archive")
    parser.add_argument("--output", type=pathlib.Path, default=pathlib.Path("retrosheet-transactions"))
    args = parser.parse_args()
    if args.archive:
        raw = args.archive.read_bytes()
    else:
        request = urllib.request.Request(URL, headers={"User-Agent": "ManCaveSportsBook historical research"})
        with urllib.request.urlopen(request, timeout=90) as response:
            raw = response.read(10_000_001)
        if len(raw) > 10_000_000:
            raise ValueError("unexpected transaction archive size")
    report = acquire(raw, args.output)
    print(json.dumps({k: report[k] for k in ("sourceRows", "distinctTransactionGroups", "sourcePlayerIds", "duplicateExactSourceRows", "sourceSha256")}))


if __name__ == "__main__":
    main()
