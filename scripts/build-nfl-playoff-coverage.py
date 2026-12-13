#!/usr/bin/env python3
"""Build a read-only, all-season postseason coverage index from repository data."""
import argparse
import json
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / "historical-data/nfl-gamebook"
PILOTS = ROOT / "data/historical-source-pilots/nfl"

def read(path):
    return json.loads(path.read_text(encoding="utf-8"))

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--output", required=True, type=Path)
    args = ap.parse_args()
    manifest = read(BASE / "manifest.json")
    first, last = manifest["gameYears"]
    staged = {}
    unresolved = []
    # Do not combine facts across files or treat pilot rows as canonical statistics.
    for p in sorted(PILOTS.glob("*.json")):
        doc = read(p)
        if not isinstance(doc, dict):
            continue
        games = doc.get("games", [doc] if doc.get("gameId") else [])
        if not isinstance(games, list):
            continue
        for g in games:
            if not isinstance(g, dict) or not g.get("gameId"):
                continue
            rows = g.get("players", g.get("rows", []))
            starts = sum(len(t.get("starters", [])) for t in g.get("teams", []) if isinstance(t, dict))
            if not isinstance(rows, list):
                rows = []
            source = g.get("source")
            url = source.get("url") if isinstance(source, dict) else g.get("sourceUrl")
            category = ("primary_gamebook" if "primary-gamebook" in p.name else
                        "starting_lineups" if "starting-lineups" in p.name else
                        "other_staging")
            staged.setdefault(g["gameId"], []).append({
                "path": str(p.relative_to(ROOT)), "category": category,
                "player_or_source_rows": len(rows), "starting_assignments": starts,
                "numeric_cells": sum(sum(isinstance(v,(int,float)) and not isinstance(v,bool)
                    for v in r.get("stats", {}).values()) for r in rows if isinstance(r,dict)),
                "source_url": url,
                "failed_checks": sum(c.get("match") is False for c in g.get("checks", []) if isinstance(c,dict)),
                "certified": False})
        for item in doc.get("unresolved", []):
            if isinstance(item,dict) and item.get("gameId"):
                unresolved.append({"gameId": item["gameId"], "path": str(p.relative_to(ROOT)),
                                   "status": item.get("status")})
    inventory = read(PILOTS / "super-bowls-i-xxxiii-primary-source-inventory.json")
    bowls = {g["gameId"]: g["superBowl"] for g in inventory["games"]}
    result = []
    seasons = []
    seen = set()
    for y in range(first, last+1):
        p = BASE / "seasons" / f"{y}.json"
        if not p.exists():
            seasons.append({"season": y, "status": "season_file_missing"})
            continue
        s = read(p)
        count = Counter()
        for g in s["games"]:
            if g["phase"] != "POST":
                continue
            gid = g["id"]
            if gid in seen or g["season"] != y:
                raise ValueError(("invalid playoff identity", gid, y))
            seen.add(gid)
            if not re.fullmatch(r"[A-Za-z0-9_-]+", gid):
                raise ValueError(("unsafe game id",gid))
            box = BASE / "boxscores" / str(y) / (gid+".json")
            rows = []
            if box.exists():
                b = read(box)
                if b["game"]["id"] != gid or b["game"]["phase"] != "POST":
                    raise ValueError(("box mismatch",gid))
                rows = b["players"]
            records = staged.get(gid,[])
            # A verified Super Bowl ID is safe; earlier round and league labels
            # must come from sources, not dates alone.
            status = ("recorded_player_box_available" if rows else
                      "partial_historical_staging" if any(r["player_or_source_rows"] for r in records)
                      else "no_player_box_in_index")
            row = {"game": g, "superBowl": bowls.get(gid), "round": "Super Bowl" if gid in bowls else None,
                   "coverage_status": status, "canonical_box_path": str(box.relative_to(ROOT)) if rows else None,
                   "recorded_player_rows": len(rows), "historical_staging": records,
                   "complete_box_certified": False,
                   "source_discovery": {"season_index_candidate": f"https://www.profootballarchives.com/{y}nfl-boxscores.html" if y<1999 else None,
                       "candidate_verified": False,
                       "league_assignment_pending": y<1970 and gid not in bowls,
                       "note": "Candidate only; individual game links and source permissions require review."}}
            result.append(row)
            count[status]+=1
        seasons.append({"season": y, "status":"catalog_read", "playoff_games":sum(count.values()), "coverage":dict(count)})
    counts = Counter(r["coverage_status"] for r in result)
    historical = [r for r in result if r["game"]["season"]<1999]
    modern = [r for r in result if r["game"]["season"]>=1999]
    report = {"schema":"mcsb.nfl.all-playoff-coverage.v1",
              "scope":{"first_season":first,"last_season":last,"phase":"POST",
                       "includes":"All postseason games tagged POST in the current archive; AFL/AAFC and missing games require separate historical completeness audit."},
              "counts":{"catalog_playoff_games":len(result),"historical_playoff_games":len(historical),
                        "modern_playoff_games":len(modern),"coverage":dict(counts),
                        "historical_super_bowls":sum(r["superBowl"] is not None for r in result),
                        "modern_recorded_player_rows":sum(r["recorded_player_rows"] for r in modern),
                        "historical_games_with_primary_gamebook_rows":sum(any(s["category"]=="primary_gamebook" and s["player_or_source_rows"] for s in r["historical_staging"]) for r in historical),
                        "complete_boxes_certified":0,"production_writes":0},
              "notes":["No source statistics newly inferred; no network scraping.",
                       "Missing box or row is not a statistical zero. Staging observations may overlap and are not merged.",
                       "Modern recorded boxes are not complete participation logs. Historical franchise and round labels require source verification.",
                       "Catalog membership is not proof every historical postseason game is present."],
              "season_coverage":seasons,"unmatched_staging_game_ids":sorted(set(staged)-seen),
              "prior_source_blockers":unresolved,"games":result}
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print(json.dumps(report["counts"],indent=2))
if __name__ == "__main__":
    main()
