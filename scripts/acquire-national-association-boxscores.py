#!/usr/bin/env python3
"""Acquire original NA box-score event records; preserve fields without inference."""
import argparse, collections, csv, hashlib, io, json, pathlib, re, urllib.request, zipfile

YEARS = (1871, 1872, 1874)
ATTRIBUTION = ("The information used here was obtained free of charge from and is copyrighted by Retrosheet. "
               "Interested parties may contact Retrosheet at www.retrosheet.org.")
SOURCE = "https://github.com/chadwickbureau/retrosheet/tree/118094bb3fc2ca292c25fccf54e7541762887bf6"

def write(path, obj):
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=pathlib.Path, default=pathlib.Path("national-association-acquisition"))
    parser.add_argument("--spine", type=pathlib.Path, default=pathlib.Path("historical-data/mlb-gamebook/seasons"))
    parser.add_argument("--raw-cache", type=pathlib.Path, help="Reuse exact pinned source files already downloaded")
    args = parser.parse_args()
    OUT, SPINE = args.output, args.spine
    OUT.mkdir(parents=True, exist_ok=True)
    manifest = {"schema": 2, "league": "NA", "attribution": ATTRIBUTION,
                "status": "staging only; exact-ID reconciliation; not normalized or certified complete",
                "source": SOURCE, "sourceTerms": "https://www.retrosheet.org/notice.txt", "seasons": []}
    for year in YEARS:
        # Pin Chadwick official upstream mirror, retaining original Retrosheet attribution.
        url = f"https://raw.githubusercontent.com/chadwickbureau/retrosheet/118094bb3fc2ca292c25fccf54e7541762887bf6/seasons/{year}/{year}.EBN"
        cache_path = args.raw_cache / f"{year}.EBN" if args.raw_cache else None
        if cache_path is not None and cache_path.exists():
            raw = cache_path.read_bytes()
        else:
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
                reader = csv.reader(io.StringIO(data))
                located_rows = [(reader.line_num, row) for row in reader]
                rows = [row for _, row in located_rows]
                if not any(row and row[0].strip().lstrip("\ufeff").lower() == "id" for row in rows):
                    continue
                members.append(member.filename)
                current = None
                for source_line, row in located_rows:
                    if not row or not any(row):
                        continue
                    if row[0].strip().lstrip("\ufeff").lower() == "id":
                        if len(row) != 2 or not re.fullmatch(r"[A-Z0-9]{3}" + str(year) + r"\d{5}", row[1]):
                            raise ValueError(f"unexpected source ID {row!r}")
                        if row[1] in games:
                            raise ValueError(f"duplicate source ID {row[1]}")
                        current = {"id": row[1], "member": member.filename, "sourceIdLine": source_line, "rows": [], "sourceLines": []}
                        games[row[1]] = current
                    elif current is None:
                        raise ValueError(f"record before game ID: {row!r}")
                    else:
                        current["rows"].append(row)
                        current["sourceLines"].append(source_line)
                        counts[row[0] + (":" + row[1] if row[0] == "stat" and len(row)>1 else "")] += 1
        if not games:
            raise ValueError(f"no source games {year}; inspect source records")
        matched = set(games) & set(spine)
        conflicts = []
        for gid in sorted(matched):
            game = games[gid]
            info = {r[1]:r[2] for r in game["rows"] if r[0]=="info" and len(r)>=3}
            mismatches = {k: [info.get(k), spine[gid][v]] for k,v in (("visteam","away"),("hometeam","home"))
                          if info.get(k) != spine[gid][v]}
            if info.get("date", "").replace("/", "-") != spine[gid]["date"]:
                mismatches["date"] = [info.get("date"), spine[gid]["date"]]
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

if __name__ == "__main__":
    main()
