#!/usr/bin/env python3
"""Compare computed REG career totals against published retired-player controls."""
import json,pathlib,collections,unicodedata
ROOT=pathlib.Path("wnba-expanded-staging")
OUT=pathlib.Path("wnba-career-validation")
# Official WNBA all-time regular-season table. Exclude rounded minutes and percentages.
METRICS="games pts fgm fga fg3m fg3a ftm fta oreb dreb reb ast stl blk tov".split()
CONTROL={
"Diana Taurasi":[565,10646,3341,7869,1447,4014,2517,2893,240,1970,2210,2394,518,351,1520],
"Sue Bird":[580,6803,2479,5778,1001,2551,844,989,211,1255,1466,3234,724,72,1393],
"Sylvia Fowles":[408,6415,2531,4228,1,1,1352,1857,1132,2874,4006,461,491,721,960],
"Candace Parker":[410,6574,2471,5163,342,1027,1290,1682,621,2846,3467,1634,521,619,1062]}
SOURCES=["https://stats.wnba.com/alltime-leaders/?SeasonType=Regular+Season","https://stats.wnba.com/alltime-leaders/?PerMode=Totals&SeasonType=Regular+Season&StatCategory=FTM","https://basketball.realgm.com/wnba/stats/Historical/Totals/All/points/All/desc/1/Regular_Season","https://wnba.acrossthetimeline.com/records/players/career/"]
# External source variants are retained instead of silently substituting values.
VARIANTS={"Sylvia Fowles":{"fga":4226,"stl":490,"tov":961}}
def norm(s):return "".join(c for c in unicodedata.normalize("NFKD",s.casefold()) if c.isalnum())
def read(p):return json.loads(p.read_text())
def put(p,v):
    p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False,separators=(",",":"))+"\n")
def main():
    career=read(ROOT/"player-career.json");season=read(ROOT/"player-season.json")
    counters=collections.Counter();results=[]
    for name,expected in CONTROL.items():
        rows=[r for r in career if r["key"][-1]=="REG" and norm(name) in {norm(n) for n in r["names"]}]
        if len(rows)!=1:
            counters["identityReview"]+=1
            results.append({"name":name,"status":"identity_review","candidateKeys":[r["key"] for r in rows]});continue
        row=rows[0];pid=row["key"][0];ss=[r for r in season if r["key"][0]==pid and r["key"][-1]=="REG"]
        assert sum(s["gamesWithSelectedRows"] for s in ss)==row["gamesWithSelectedRows"]
        findings=[]
        for k,e in zip(METRICS,expected):
            if k=="games":v=row["gamesWithSelectedRows"];missing=0
            else:
                v=row["stats"][k]["observedSum"];missing=row["stats"][k]["missingGames"]
                assert sum(s["stats"][k]["observedGames"] for s in ss)==row["stats"][k]["observedGames"]
                assert sum(s["stats"][k]["missingGames"] for s in ss)==missing
                if v is not None:assert sum(s["stats"][k]["observedSum"] or 0 for s in ss)==v
            alternate=VARIANTS.get(name,{}).get(k)
            status="incomplete" if missing or v is None else "match" if v==e else "alternate_source_match" if alternate is not None and v==alternate else "mismatch"
            counters[status]+=1
            findings.append({"metric":k,"official":e,"observed":v,"missingGames":missing,"delta":None if v is None else v-e,"alternatePublished":alternate,"status":status})
        result={"name":name,"canonicalId":pid,"seasonCount":len(ss),"findings":findings}
        results.append(result)
        print("WNBA_CAREER_CONTROL",json.dumps(result,sort_keys=True),flush=True)
    report={"schema":1,"controlPlayers":len(CONTROL),"testedMetrics":sum(counters[k] for k in ("match","mismatch","incomplete","alternate_source_match")),"totals":dict(counters),"sources":SOURCES,"productionPromotionAllowed":False,"policy":"Retired-player regular-season controls compare observed sums with external published career totals. Source differences are retained. Match is not proof of complete game-level correctness. Missing fields never zero-filled. Season-to-career arithmetic checked independently of external matches."}
    put(OUT/"controls.json",results);put(OUT/"manifest.json",report)
    print("WNBA_CAREER_VALIDATION",json.dumps(report,sort_keys=True),flush=True)
if __name__=="__main__":main()
