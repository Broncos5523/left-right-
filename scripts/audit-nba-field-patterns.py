#!/usr/bin/env python3
"""Characterize masked statistical groups and withheld games without inferring values."""
import collections,json,pathlib
ROOT=pathlib.Path("nba-recovered-staging")
OUT=pathlib.Path("nba-field-pattern-audit")
def read(p):return json.loads(p.read_text())
def put(p,v):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(v,ensure_ascii=False,separators=(",",":"))+"\n")
def season(date):
    y,m=map(int,date[:7].split("-"))
    # The audited gamebook uses ending season year; use the stored year when possible.
    return y+int(m>=9)
def main():
    manifest=read(ROOT/"manifest.json")
    fields=read(ROOT/"withheld-player-fields.json")
    games=read(ROOT/"withheld-games.json")
    assert len(fields)==manifest["totals"]["fieldIsolatedPlayerRows"]
    assert len(games)==manifest["totals"]["withheldGames"]
    gid_year={};ids=set()
    for p in sorted((ROOT/"overlays").glob("*.json")):
        d=read(p)
        for g in d["games"]:
            gid=g["game"][0]
            assert gid not in gid_year
            gid_year[gid]=d["year"]
    patterns=collections.defaultdict(collections.Counter);samples=collections.defaultdict(list)
    by_year=collections.defaultdict(collections.Counter)
    for r in fields:
        gid=r["gameId"];year=gid_year[gid]
        key=(gid,r["playerId"])
        assert key not in ids;ids.add(key)
        s=r["sourceValues"];c=by_year[year]
        c["affectedPlayerRows"]+=1
        def record(pattern):
            c[pattern]+=1;patterns[pattern][year]+=1
            if len(samples[pattern])<12:samples[pattern].append({"year":year,"gameId":gid,"date":r["date"],"playerId":r["playerId"],"teamId":r["teamId"],"sourceValues":s})
        if "rebound_identity" in r["reasons"]:
            total,o,d=(s[k] for k in ("reb","oreb","dreb"))
            if o==d==0 and total>0:pattern="reb_components_zero_total_positive"
            elif total==0 and o+d>0:pattern="reb_total_zero_components_positive"
            elif min(total,o,d)<0:pattern="reb_negative_value"
            elif total==o or total==d:pattern="reb_total_matches_one_component"
            else:pattern="reb_other_mismatch"
            record(pattern)
        if "shooting_bounds" in r["reasons"]:
            for made,attempt in (("fgm","fga"),("fg3m","fg3a"),("ftm","fta"),("fg3m","fgm"),("fg3a","fga")):
                m,a=s.get(made),s.get(attempt)
                if type(m) is not int or type(a) is not int or 0<=m<=a:continue
                suffix="attempt_zero" if a==0 and m>0 else "negative" if min(m,a)<0 else "made_exceeds_attempt"
                record(made+"_vs_"+attempt+"_"+suffix)
    queue=collections.defaultdict(list)
    for g in games:
        reasons=sorted(set(i.split(":")[0] for i in g["issues"]))
        for reason in reasons:by_year[g["year"]]["withheld_"+reason]+=1
        queue[g["year"]].append({"game":g["game"],"reasons":g["issues"],"originalPlayerRows":g["originalPlayerRows"]})
    totals={k:sum(v.values()) for k,v in patterns.items()}
    report={"schema":1,"isolatedPlayerRows":len(fields),"remainingWithheldGames":len(games),"patternCounts":totals,"patternsByYear":{k:dict(v) for k,v in patterns.items()},"yearCounts":[{"year":y,**c} for y,c in sorted(by_year.items())],"policy":"Diagnostic only. Patterns can suggest source or historical coverage problems but do not prove whether a reported zero represents missing data. No fields corrected or restored. Counts may overlap. The year is the archived season ending year.","productionPromotionAllowed":False}
    put(OUT/"manifest.json",report);put(OUT/"pattern-examples.json",dict(samples))
    for y,rows in sorted(queue.items()):put(OUT/"remaining-games"/f"{y}.json",rows)
    print("NBA_FIELD_PATTERNS",json.dumps({k:v for k,v in report.items() if k not in ("patternsByYear","yearCounts")},sort_keys=True),flush=True)
    print("NBA_FIELD_PATTERN_ERAS",json.dumps({k:{"first":min(v),"last":max(v),"years":len(v),"largest":v.most_common(5)} for k,v in patterns.items()},sort_keys=True),flush=True)
if __name__=="__main__":main()
