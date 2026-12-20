#!/usr/bin/env python3
"""Keep provider-only careers discoverable without claiming cross-provider identity."""
import collections,importlib.util,json,pathlib,unicodedata
spec=importlib.util.spec_from_file_location("rb",pathlib.Path(__file__).with_name("build-wnba-recordbook-staging.py"))
rb=importlib.util.module_from_spec(spec);spec.loader.exec_module(rb)
ROOT=pathlib.Path("wnba-expanded-staging")
CROSS=pathlib.Path("wnba-player-crosswalk")
REVIEW=pathlib.Path("wnba-identity-review")
OUT=pathlib.Path("wnba-provider-only-records")
def norm(v):
    return "".join(c for c in unicodedata.normalize("NFKD",str(v or "").casefold()) if c.isalnum())
def main():
    review={str(r["espnPlayerId"]):r for r in rb.read(REVIEW/"identities.json")}
    links={str(r["espnPlayerId"]):str(r["wnbaStatsPlayerId"]) for r in rb.read(CROSS/"player-crosswalk.json") if r["status"] in ("repeated_game_stat_match","official_profile_game_match","reviewed_collision_primary")}
    assert not set(review)&set(links)
    careers=collections.defaultdict(rb.bucket);seasons=collections.defaultdict(rb.bucket)
    profiles=collections.defaultdict(list);canonical_names=collections.defaultdict(set)
    for y in range(1997,2027):
        for r in rb.read(ROOT/"seasons"/f"{y}.json")["games"]:
            g=r["game"]
            provider=g["playerProvider"] if r["kind"]=="existing_spine" else "wnba_stats"
            for p in g["players"]:
                raw=str(p["playerId"] if provider=="wnba_stats" else p["id"])
                pid=raw if provider=="wnba_stats" else links.get(raw)
                if pid:
                    canonical_names[norm(p["name"])].add(pid)
                    continue
                assert provider=="espn" and raw in review
                t=g["espnTeams"];teams={str(t["homeId"]):t["home"],str(t["awayId"]):t["away"]}
                assert str(p["teamId"]) in teams
                profiles[raw].append({"gameId":r["gameId"],"year":y,"phase":g["phase"],"date":g["date"],"team":teams[str(p["teamId"])],"player":p})
    counters=collections.Counter();directory=[];hold=[]
    for eid,v in sorted(review.items()):
        rows=profiles[eid];assert len(rows)==v["selectedRows"]
        names={norm(r["player"]["name"]) for r in rows}
        collisions=set().union(*(canonical_names[n] for n in names))
        unique_games=len({r["gameId"] for r in rows})==len(rows)
        eligible=v["status"]=="no_source_candidate" and len(names)==1 and not collisions and unique_games
        rec={"id":"espn:"+eid,"names":sorted({r["player"]["name"] for r in rows}),"games":len(rows),"seasons":sorted({r["year"] for r in rows}),"teams":sorted({r["team"] for r in rows}),"possibleCanonicalIds":sorted(collisions),"identityStatus":"provider_only_observed" if eligible else "identity_review_required","crossProviderVerified":False,"eligibleForCanonicalLeagueLeaders":False,"productionPromotionAllowed":False}
        if eligible:
            for r in rows:
                rb.add(careers[(rec["id"],r["phase"])],r["player"],"espn")
                rb.add(seasons[(rec["id"],str(r["year"]),r["phase"])],r["player"],"espn")
            directory.append(rec);counters["providerOnlyPlayers"]+=1;counters["providerOnlyRows"]+=len(rows)
        else:
            hold.append(rec);counters["heldPlayers"]+=1;counters["heldRows"]+=len(rows)
    assert sum(b["games"] for b in careers.values())==sum(b["games"] for b in seasons.values())==counters["providerOnlyRows"]
    assert counters["providerOnlyRows"]+counters["heldRows"]==sum(r["selectedRows"] for r in review.values())
    rb.write_buckets(OUT/"player-career.json",careers);rb.write_buckets(OUT/"player-season.json",seasons)
    rb.put(OUT/"player-directory.json",directory);rb.put(OUT/"held-identities.json",hold)
    report={"schema":1,"totals":dict(counters),"productionPromotionAllowed":False,"policy":"Provider-only player profiles and observed career sums are separately discoverable in staging. They have stable ESPN IDs, not invented WNBA IDs. Same-name canonical collisions and all competing identity claims remain held. No provider-only row enters canonical league leaders or franchise aggregates."}
    rb.put(OUT/"manifest.json",report)
    print("WNBA_PROVIDER_ONLY_RECORDS",json.dumps(report,sort_keys=True),flush=True)
if __name__=="__main__":main()
