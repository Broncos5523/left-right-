import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools"))
from broadcast_radio_discovery import discover,LEAGUES
class RadioDiscovery(unittest.TestCase):
    def test_two_sides(self):
        r=discover("nba","SAC","PHI")
        d={x["id"]:x["sides"] for x in r["candidates"]}
        self.assertEqual(d["kings"],["away"]);self.assertEqual(d["sixers"],["home"])
        self.assertIn("nba-audio",[x["id"] for x in r["excluded"]])
    def test_denver_restriction(self):
        r=discover("nfl","DEN","NE")
        self.assertIn("broncos-koa",[x["id"] for x in r["excluded"]])
        self.assertIn("westwood",[x["id"] for x in r["candidates"]])
    def test_all_leagues_fail_closed(self):
        for league in LEAGUES:
            r=discover(league,"A","B")
            self.assertTrue(r["candidates"])
            self.assertFalse(r["automaticProcessingReady"])
            self.assertTrue(all(not x["autoConnect"] and x["directMediaUrl"] is None for x in r["candidates"]))
if __name__=="__main__":unittest.main()
