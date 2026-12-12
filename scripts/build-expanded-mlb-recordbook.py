#!/usr/bin/env python3
"""Generate coverage-bounded MLB counting-stat record books from existing Lahman shards.

No source network requests. No UI changes. No qualified-rate or single-game claims.
Run from repository root: python scripts/build-expanded-mlb-recordbook.py
"""
import argparse
import collections
import heapq
import json
import pathlib

BAT = {"G":"Games", "AB":"At-bats", "R":"Runs", "H":"Hits", "2B":"Doubles",
       "3B":"Triples", "HR":"Home runs", "RBI":"RBIs", "SB":"Stolen bases",
       "BB":"Walks", "SO":"Strikeouts"}
PIT = {"W":"Wins", "G":"Appearances", "GS":"Starts", "CG":"Complete games",
       "SHO":"Shutouts", "SV":"Saves", "IPouts":"Outs pitched", "SO":"Strikeouts"}
TEAM = {"G":"Games", "W":"Wins", "R":"Runs", "HR":"Home runs", "H":"Hits"}
LIMIT = 50

def read(path):
    return json.loads(path.read_text(encoding="utf-8"))

def known(value):
    return type(value) is int and value >= 0

class Boards:
    def __init__(self):
        self.heaps = collections.defaultdict(list)
        self.seen = collections.Counter()

    def add(self, group, metric, label, identity, name, year, value):
        if not known(value):
            return
        key = (*group, metric, label)
        self.seen[key] += 1
        row = (value, identity, year or 0, name)
        heap = self.heaps[key]
        if len(heap) < LIMIT:
            heapq.heappush(heap, row)
        elif row > heap[0]:
            heapq.heapreplace(heap, row)

    def export(self):
        result = {}
        for key, heap in sorted(self.heaps.items()):
            *group, metric, label = key
            node = result
            for field in group:
                node = node.setdefault(field, {})
            previous = None
            rank = 0
            rows = []
            for i, (value, ident, year, name) in enumerate(sorted(heap, key=lambda r:(-r[0], r[1], r[2], r[3])), 1):
                if value != previous:
                    rank = i
                previous = value
                rows.append(dict(rank=rank, id=ident, name=name, year=year or None, value=value))
            node[metric] = dict(label=label, eligibleRows=self.seen[key], rows=rows,
                                note="Top 50 available rows; tied entries at cutoff may be omitted.")
        return result

def build(root):
    source = read(root/"manifest.json")
    assert source.get("license") == "CC BY-SA 3.0", "Review changed source license"
    expected = {row[0] for row in read(root/"players-index.json")}
    seen = set()
    boards = Boards()
    check = {}
    for path in sorted((root/"players").glob("*.json")):
        for pid, player in read(path).items():
            if pid in seen:
                raise ValueError("Duplicate player "+pid)
            seen.add(pid)
            name = player["identity"]["name"]
            for kind, phase, metrics in [("batting","regular",BAT), ("pitching","regular",PIT),
                                          ("battingPost","postseason",BAT), ("pitchingPost","postseason",PIT)]:
                data = player.get("stats", {}).get(kind)
                if not data:
                    continue
                family = "batting" if kind.startswith("batting") else "pitching"
                career = data.get("career") or {}
                if phase=="regular" and family=="batting" and pid in {"ruthba01","aaronha01","ortizda01"}:
                    check[pid] = career.get("HR")
                for metric, label in metrics.items():
                    boards.add(("players",phase,family,"career"), metric,label,pid,name,None,career.get(metric))
                years = set()
                for season in data.get("seasons",[]):
                    year = season["year"]
                    if year in years:
                        raise ValueError("Duplicate player season "+pid+":"+str(year))
                    years.add(year)
                    for metric,label in metrics.items():
                        value = season.get(metric)
                        boards.add(("players",phase,family,"singleSeason"),metric,label,pid,name,year,value)
                        boards.add(("players",phase,family,"byYear",str(year)),metric,label,pid,name,year,value)
    assert seen == expected, ("Player shard coverage mismatch",len(seen),len(expected))
    assert check == {"ruthba01":714,"aaronha01":755,"ortizda01":541}, check

    franchises = set()
    for path in sorted((root/"franchises").glob("*.json")):
        obj = read(path)
        fid, name = obj["id"], obj["name"]
        if fid in franchises:
            raise ValueError("Duplicate franchise "+fid)
        franchises.add(fid)
        by_year = collections.defaultdict(list)
        for season in obj["seasons"]:
            by_year[season["year"]].append(season)
        for metric,label in TEAM.items():
            vals = [s.get(metric) for s in obj["seasons"]]
            if vals and all(known(v) for v in vals):
                boards.add(("teams","regular","franchise","career"),metric,label,fid,name,None,sum(vals))
            for year, seasons in by_year.items():
                vals = [s.get(metric) for s in seasons]
                if not vals or not all(known(v) for v in vals):
                    continue
                value = sum(vals)
                boards.add(("teams","regular","franchise","singleSeason"),metric,label,fid,name,year,value)
                boards.add(("teams","regular","franchise","byYear",str(year)),metric,label,fid,name,year,value)
    assert len(franchises) == source["franchises"], "Franchise shard coverage mismatch"
    return dict(league="MLB",through=source["through"],source=source,players=len(seen),
                franchises=len(franchises),validatedCareerHomeRuns=check,
                coverageNote="Counting records within existing Lahman coverage; historical gaps remain. Not an official or certified complete all-time record book. Postseason player records separate; team postseason, single-game and rate rankings not generated.",
                leaderboards=boards.export())

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--source",type=pathlib.Path,default=pathlib.Path("historical-data/mlb"))
    p.add_argument("--output",type=pathlib.Path,default=pathlib.Path("historical-data/expanded-recordbook/MLB/counting.json"))
    args=p.parse_args()
    data=build(args.source)
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_text(json.dumps(data,ensure_ascii=False,separators=(",",":")),encoding="utf-8")
    print("Verified source player identities:",data["players"],"franchises:",data["franchises"])
    print("Career HR checks:",data["validatedCareerHomeRuns"])

if __name__=="__main__":
    main()
