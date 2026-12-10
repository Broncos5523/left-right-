#!/usr/bin/env python3
"""Import the upstream SDV historical team/conference registry, without fabricating season results."""
import csv,io,json,pathlib,urllib.request,collections,re,concurrent.futures
BASE="https://github.com/sportsdataverse/sportsdataverse-data/releases/download/"
ROOT=pathlib.Path("historical-data/reference")
LEAGUES={"nfl":"nfl","nba":"nba","nhl":"nhl","mlb":"mlb","wnba":"wnba","ncaaf":"cfb","ncaab":"mbb"}
def rows(l,name):
    url=BASE+l+"_groups/"+l+"_"+name+".csv"
    with urllib.request.urlopen(url,timeout=90) as r:return list(csv.DictReader(io.StringIO(r.read().decode("utf-8-sig"))))
def save(path,data):
    p=ROOT/path;p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(data,ensure_ascii=False,separators=(",",":")),encoding="utf-8")
def build(item):
    league,l=item
    groups=rows(l,"group_seasons");members=rows(l,"team_group_seasons")
    assert groups and members and all(k in members[0] for k in ["team_id","team_id_source","team_name","season","conference_id","division_id"])
    group={(r["group_id"],r["season"]):r["name"] for r in groups}
    teams=collections.defaultdict(list);seen=set()
    for r in members:
        source,id,y=r["team_id_source"],r["team_id"],r["season"]
        if not re.fullmatch(r"[a-zA-Z0-9_-]+",source) or not re.fullmatch(r"[a-zA-Z0-9_-]+",id) or not y.isdigit():continue
        key=(source,id,y);assert key not in seen,key;seen.add(key)
        teams[(source,id)].append({"year":int(y),"name":r["team_name"],"subdivision":group.get((r["subdivision_id"],y)),"conference":group.get((r["conference_id"],y)),"division":group.get((r["division_id"],y)),"source":r.get("source"),"sourcesAgree":r.get("sources_agree"),"notes":r.get("notes")})
    index=[]
    for (source,id),seasons in teams.items():
        seasons.sort(key=lambda r:r["year"])
        key=source+"-"+id
        save(pathlib.Path(league)/"teams"/(key+".json"),{"id":key,"provider":source,"providerId":id,"seasons":seasons})
        index.append([key,seasons[-1]["name"],sorted(set(s["name"] for s in seasons)),seasons[0]["year"],seasons[-1]["year"]])
    assert len(index)>5
    save(pathlib.Path(league)/"index.json",index)
    return {"league":league,"teams":len(index),"first":min(r[3] for r in index),"last":max(r[4] for r in index)}
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
    result=list(ex.map(build,LEAGUES.items()))
save(pathlib.Path("manifest.json"),{"source":"SportsDataverse sdv-reference-data","sourceUrl":"https://github.com/sportsdataverse/sdv-reference-data","license":"CC BY 4.0","licenseUrl":"https://creativecommons.org/licenses/by/4.0/","note":"Historical identities and group membership only; not game results, wins/losses or career statistics. Years use upstream season convention.","leagues":result})
(ROOT/"LICENSE.txt").write_text("SportsDataverse contributors, CC BY 4.0. https://github.com/sportsdataverse/sdv-reference-data\nhttps://creativecommons.org/licenses/by/4.0/\nAdapted as indexed historical identity JSON.\n")
print("REFERENCE VALIDATED",json.dumps(result),flush=True)
