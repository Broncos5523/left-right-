import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools"))
from realtime_engine import RealtimeJournal
from realtime_providers import ProviderRouter

EVENT="401873109"
def game(plays, event=EVENT):
    return {"header":{"id":event,"competitions":[{"status":{"type":{"state":"in"}}}]},"plays":plays}
def play(id,stamp=None):
    p={"id":id,"type":{"text":"Pass Interception Return"},"text":"Pass intercepted by defender"}
    if stamp is not None:p["wallclock"]=datetime.fromtimestamp(stamp/1000,timezone.utc).isoformat()
    return p

class ProviderTests(unittest.TestCase):
    def setUp(self):
        self.now=1796958000000
        self.j=RealtimeJournal(clock=lambda:self.now)
        self.primary=game([play("old")])
        self.alt=game([play("old")])
        self.calls=[]
        def fetch(url):
            if "sports.core.api.espn.com" in url:
                self.calls.append("core")
                return {"items":[]}
            primary="site.api" in url
            self.calls.append("primary" if primary else "alternate")
            result=self.primary if primary else self.alt
            if isinstance(result,Exception):raise result
            return result if primary else {"gamepackageJSON":result}
        self.router=ProviderRouter(fetch,self.j,clock=lambda:self.now,interval=0)
    def test_fallback_recovery_and_backfill(self):
        health=self.router.poll("nfl",EVENT)
        self.assertEqual(health["source"],"espn-summary")
        cursor=self.j.read("nfl",EVENT)["cursor"]
        self.now+=2000
        self.primary=TimeoutError("test")
        self.alt=game([play("old"),play("backfilled"),play("new",self.now-500)])
        health=self.router.poll("nfl",EVENT)
        self.assertEqual(health["mode"],"fallback")
        self.assertIn("espn-summary",health["errors"])
        out=self.j.read("nfl",EVENT,cursor)["events"]
        self.assertEqual([p["playId"] for p in out],["new"])
        self.assertEqual(out[0]["source"],"espn-cdn")
        self.primary=game([play("old"),play("backfilled"),play("new",self.now-500),play("newer",self.now)])
        health=self.router.poll("nfl",EVENT)
        self.assertEqual(health["mode"],"primary")
        self.assertEqual([p["playId"] for p in self.j.read("nfl",EVENT,out[0]["seq"])["events"]],["newer"])
    def test_wrong_game_rejected(self):
        self.primary=game([],"401000001")
        self.alt=game([],"401000002")
        health=self.router.poll("nfl",EVENT)
        self.assertEqual(health["mode"],"degraded")
        self.assertEqual(len(health["errors"]),2)
    def test_both_down_keeps_last_success(self):
        self.router.poll("nfl",EVENT)
        self.primary=TimeoutError("primary unavailable")
        self.alt=TimeoutError("alternate unavailable")
        self.now+=16000
        health=self.router.poll("nfl",EVENT)
        self.assertEqual(health["mode"],"degraded")
        self.assertEqual(health["ageMs"],16000)
        self.assertEqual(health["source"],"espn-summary")
    def test_interval_dedupes_upstream_reads(self):
        self.router.interval=4
        self.router.poll("nfl",EVENT)
        self.router.poll("nfl",EVENT)
        self.assertEqual(self.calls,["primary","core"])


    def test_scoreboard_situation_same_game(self):
        from realtime_providers import nfl_situation
        summary=game([])
        sc=summary["header"]["competitions"][0]
        sc["competitors"]=[{"team":{"id":"16"},"score":"7"},{"team":{"id":"17"},"score":"3"}]
        sc["status"]["period"]=4
        board={"events":[{"id":EVENT,"competitions":[{"status":{"period":4,"type":{"state":"in"}},"competitors":sc["competitors"],"situation":{"down":4,"possession":"17","downDistanceText":"4th & 3 at MIN 39"}}]}]}
        enriched=nfl_situation(summary,board,EVENT)
        self.assertEqual(enriched["scoreboardSituation"]["down"],4)
        self.assertEqual(enriched["header"],summary["header"])
        self.assertNotIn("scoreboardSituation",nfl_situation(summary,board,"999999999"))
        board["events"][0]["competitions"][0]["status"]["period"]=3
        self.assertNotIn("scoreboardSituation",nfl_situation(summary,board,EVENT))


    def test_core_early_fieldgoal_and_recovery(self):
        from realtime_providers import core_confirmed
        s=game([])
        s["header"]["competitions"][0]["competitors"]=[{"team":{"id":"16"},"score":"10","homeAway":"away"},{"team":{"id":"17"},"score":"9","homeAway":"home"}]
        s["scoreboardScores"]={"16":"10","17":"12"}
        state={}
        self.assertEqual(core_confirmed(s,[],state,EVENT),[])
        stamp=datetime.now(timezone.utc).isoformat()
        fg={"id":EVENT+"9001","type":{"text":"Field Goal Good"},"team":{"id":"17"},"homeScore":12,"awayScore":10,"wallclock":stamp}
        fum={"id":EVENT+"9002","type":{"text":"Fumble Recovery (Opponent)"},"start":{"team":{"id":"16"}},"end":{"team":{"id":"17"}},"wallclock":stamp}
        same={"id":EVENT+"9003","type":{"text":"Fumble Recovery (Opponent)"},"start":{"team":{"id":"16"}},"end":{"team":{"id":"16"}},"wallclock":stamp}
        result=core_confirmed(s,[fg,fum,same],state,EVENT)
        self.assertEqual([x["play"]["id"] for x in result],[fg["id"],fum["id"]])
        s["scoreboardScores"]["17"]="9"
        self.assertEqual([x["play"]["id"] for x in core_confirmed(s,[fg,fum,same],state,EVENT)],[fum["id"]])
        s["drives"]={"previous":[{"plays":[fum]}]}
        self.assertEqual(core_confirmed(s,[fg,fum,same],state,EVENT),[])


    def test_future_nfl_game_core_enrichment(self):
        event="401999999"
        self.primary=game([],event)
        self.router.poll("nfl",event)
        self.assertEqual(self.calls,["primary","core"])
        snapshots=self.router.snapshots("nfl",event)
        self.assertEqual(snapshots[-1]["summary"]["header"]["id"],event)
        self.assertEqual(snapshots[-1]["summary"]["coreConfirmedEvents"],[])


    def test_mlb_situation_exact_game_inning_half_and_score(self):
        from realtime_providers import mlb_situation
        from copy import deepcopy
        s=game([])
        comp=s["header"]["competitions"][0]
        comp["status"]={"period":5,"type":{"state":"in","shortDetail":"Top 5th"}}
        comp["competitors"]=[{"team":{"id":"2"},"score":"3"},{"team":{"id":"10"},"score":"1"}]
        bc=deepcopy(comp)
        bc["situation"]={"balls":2,"strikes":1,"outs":1,"onFirst":True,"onSecond":False,"onThird":False}
        board={"events":[{"id":EVENT,"competitions":[bc]}]}
        self.assertEqual(mlb_situation(s,board,EVENT)["scoreboardSituation"],bc["situation"])
        self.assertNotIn("scoreboardSituation",s)
        bc["status"]["type"]["shortDetail"]="Bot 5th"
        self.assertNotIn("scoreboardSituation",mlb_situation(s,board,EVENT))
        bc["status"]["type"]["shortDetail"]="Top 5th"
        bc["competitors"][0]["score"]="4"
        self.assertNotIn("scoreboardSituation",mlb_situation(s,board,EVENT))
        bc["competitors"][0]["score"]="3"
        bc["status"]["period"]=4
        self.assertNotIn("scoreboardSituation",mlb_situation(s,board,EVENT))
        bc["status"]["period"]=5
        self.assertNotIn("scoreboardSituation",mlb_situation(s,board,"999999999"))


    def test_slow_game_does_not_block_other_game(self):
        from threading import Event
        from concurrent.futures import ThreadPoolExecutor
        slow,fast="401999201","401999202"
        started,release=Event(),Event()
        def fetch(url):
            if slow in url:
                started.set()
                if not release.wait(5):raise RuntimeError("test timeout")
                return game([],slow)
            if fast in url:return game([],fast)
            raise AssertionError(url)
        router=ProviderRouter(fetch,RealtimeJournal(),interval=10)
        with ThreadPoolExecutor(max_workers=3) as pool:
            first=pool.submit(router.poll,"nba",slow)
            try:
                self.assertTrue(started.wait(1))
                second=pool.submit(router.poll,"mlb",fast)
                self.assertEqual(second.result(timeout=2)["mode"],"primary")
                self.assertFalse(first.done())
                self.assertEqual(router.snapshots("mlb",fast)[0]["summary"]["header"]["id"],fast)
            finally:release.set()
            self.assertEqual(first.result(timeout=2)["mode"],"primary")

    def test_concurrent_same_game_shares_fetch(self):
        from threading import Event
        from concurrent.futures import ThreadPoolExecutor
        started,release=Event(),Event()
        calls=[]
        def fetch(url):
            calls.append(url)
            started.set()
            if not release.wait(5):raise RuntimeError("test timeout")
            return game([],EVENT)
        router=ProviderRouter(fetch,RealtimeJournal(),interval=10)
        with ThreadPoolExecutor(max_workers=3) as pool:
            jobs=[pool.submit(router.poll,"cbb",EVENT) for _ in range(3)]
            try:self.assertTrue(started.wait(1))
            finally:release.set()
            self.assertTrue(all(j.result(timeout=2)["mode"]=="primary" for j in jobs))
        self.assertEqual(len(calls),1)

if __name__=="__main__":unittest.main()
