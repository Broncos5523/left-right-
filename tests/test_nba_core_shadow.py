import sys,unittest,threading
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools"))
from nba_core_shadow import NBACoreShadow
from realtime_providers import ProviderRouter
from realtime_engine import RealtimeJournal

EVENT="401937117"
def summary(ids):
    return {"header":{"id":EVENT,"competitions":[{"date":"2026-12-11T03:30:00Z","status":{"type":{"state":"in"}}}]},"plays":[{"id":EVENT+i} for i in ids],"boxscore":{"players":[]}}

class ShadowTests(unittest.TestCase):
    def test_compare_and_exclude_opening_baseline(self):
        now=[1000];current=[summary(["1"])]
        core=[{"id":EVENT+"1"}]
        audit=NBACoreShadow(lambda u:{"events":[]},lambda f,e,l:list(core),clock=lambda:now[0],interval=0)
        try:
            audit.observe(EVENT,current[0]);audit.pool.submit(lambda:None).result(timeout=3)
            now[0]=2000;core.append({"id":EVENT+"2"})
            audit.observe(EVENT,current[0]);audit.pool.submit(lambda:None).result(timeout=3)
            now[0]=5000;current[0]=summary(["1","2"])
            audit.observe(EVENT,current[0]);audit.pool.submit(lambda:None).result(timeout=3)
            h=audit.status(EVENT)
            self.assertEqual(h["matchedPlays"],1)
            self.assertEqual(h["coreEarlier"],1)
            self.assertEqual(h["maxCoreLeadMs"],3000)
        finally:audit.pool.shutdown()
    def test_slow_core_does_not_block_production(self):
        started=threading.Event();release=threading.Event()
        s=summary(["1"])
        def fetch(url):
            if "sports.core.api" in url:
                started.set();release.wait(3);return {"items":[{"id":EVENT+"1"}]}
            if "scoreboard?" in url:return {"events":[]}
            return s
        router=ProviderRouter(fetch,RealtimeJournal(),interval=0)
        try:
            status=router.poll("nba",EVENT)
            self.assertTrue(started.wait(1))
            self.assertFalse(release.is_set())
            self.assertEqual(status["mode"],"primary")
            self.assertEqual(router.snapshots("nba",EVENT)[0]["summary"],s)
            self.assertEqual(router.poll("nba",EVENT)["mode"],"primary")
        finally:
            release.set();router.nba_shadow.pool.shutdown()
if __name__=="__main__":unittest.main()
