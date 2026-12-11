#!/usr/bin/env python3
"""Acquire original NA box-score event records; preserve fields without inference."""
import collections, csv, hashlib, io, json, pathlib, re, urllib.request, zipfile

YEARS = (1871, 1872, 1874)
OUT = pathlib.Path("national-association-acquisition")
SPINE = pathlib.Path("historical-data/mlb-gamebook/seasons")
ATTRIBUTION = ("The information used here was obtained free of charge from and is copyrighted by Retrosheet. "
               "Interested parties may contact Retrosheet at www.retrosheet.org.")
OUT.mkdir(exist_ok=True)
manifest = {"schema": 1, "league": "NA", "attribution": ATTRIBUTION,
            "status": "staging only; exact-ID reconciliation; not normalized or certified complete",
            "source": "https://github.com/chadwickbureau/retrosheet/tree/118094bb3fc2ca292c25fccf54e7541762887bf6", "seasons": []}

def write(path, obj):
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

for year in YEARS:
    # Pin Chadwick official upstream mirror, retaining original Retrosheet attribution.
    url = f"https://raw.githubusercontent.com/chadwickbureau/retrosheet/118094bb3fc2ca292c25fccf54e7541762887bf6/seasons/{year}/{year}.EBN"
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "ManCaveSportsBook historical research"}), timeout=90) as response:
        raw = response.read(20_000_001)
    if len(raw) > 20_000_000:
        raise ValueError("unexpected archive size")
    (OUT / f"{year}.EBN").write_bytes(raw)
    # Wrap raw file for the shared record parser, without changing the source bytes.
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as staging:
        staging.writestr(f"{year}.EBN", raw)
    spine = {}
    for path in sorted((SPINE / str(year)).glob("[0-9][0-9].json")):
        for game in json.loads(path.read_text())["games"]:
            if game["id"] in spine:
                raise ValueError(f"duplicate spine ID {game['id']}")
            spine[game["id"]] = game
    if not spine:
        raise ValueError(f"empty spine {year}")
    games = {}
    counts = collections.Counter()
    members = []
    with zipfile.ZipFile(buffer) as archive:
        if archive.testzip() is not None:
            raise ValueError("bad ZIP CRC")
        for member in archive.infolist():
            if member.is_dir():
                continue
            print(f"ZIP member: {member.filename} ({member.file_size} bytes)", flush=True)
            if member.file_size > 20_000_000:
                raise ValueError("unexpected member size")
            data = archive.read(member).decode("latin-1")
            rows = list(csv.reader(io.StringIO(data)))
            if not any(row and row[0].strip().lstrip("\ufeff").lower() == "id" for row in rows):
                continue
            members.append(member.filename)
            current = None
            for row in rows:
                if not row or not any(row):
                    continue
                if row[0].strip().lstrip("\ufeff").lower() == "id":
                    if len(row) != 2 or not re.fullmatch(r"[A-Z0-9]{3}" + str(year) + r"\d{5}", row[1]):
                        raise ValueError(f"unexpected source ID {row!r}")
                    if row[1] in games:
                        raise ValueError(f"duplicate source ID {row[1]}")
                    current = {"id": row[1], "member": member.filename, "rows": []}
                    games[row[1]] = current
                elif current is None:
                    raise ValueError(f"record before game ID: {row!r}")
                else:
                    current["rows"].append(row)
                    counts[row[0] + (":" + row[1] if row[0] == "stat" and len(row)>1 else "")] += 1
    if not games:
        raise ValueError(f"no source games {year}; inspect source records")
    matched = set(games) & set(spine)
    conflicts = []
    for gid in sorted(matched):
        game = games[gid]
        info = {r[1]:r[2] for r in game["rows"] if r[0]=="info" and len(r)>=3}
        mismatches = {k: [info[k], spine[gid][v]] for k,v in (("visteam","away"),("hometeam","home"))
                      if k in info and info[k] != spine[gid][v]}
        if mismatches:
            conflicts.append({"id": gid, "mismatches": mismatches})
        game["identity"] = "conflict" if mismatches else "exact_id_match"
        game["spine"] = {k:spine[gid][k] for k in ("date","away","home","awayScore","homeScore")}
    for gid in set(games)-matched:
        games[gid]["identity"] = "source_only"
    report = {"year": year, "sourceUrl": url, "sha256": hashlib.sha256(raw).hexdigest(),
              "members": members, "sourceGames": len(games), "spineGames": len(spine),
              "exactIdMatches": len(matched), "identityConflicts": conflicts,
              "sourceOnly": sorted(set(games)-matched), "spineOnly": sorted(set(spine)-matched),
              "recordTypes": dict(sorted(counts.items()))}
    write(OUT / f"{year}-records.json", {"attribution": ATTRIBUTION, "games": list(games.values())})
    manifest["seasons"].append(report)
    print(json.dumps(report, sort_keys=True))
write(OUT / "manifest.json", manifest)
