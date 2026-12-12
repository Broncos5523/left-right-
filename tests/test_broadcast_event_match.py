import sys,unittest
from pathlib import Path
from dataclasses import replace
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools"))
from broadcast_event_match import Play,ScoreObservation,match_score
class TestMatch(unittest.TestCase):
    def setUp(self):
        self.o=ScoreObservation("game-a","nba",3,(48,56),(48,59),100,101)
        self.p=Play("game-a","p1","nba",3,(48,56),(48,59),105,"three-pointer","player-1")
    def match(self,plays,o=None,**kw):
        return match_score(o or self.o,plays,clock_aligned=True,**kw)
    def test_match_and_signed_latency(self):
        r=self.match([self.p])
        self.assertEqual(r["status"],"matched-in-lab")
        self.assertEqual(r["providerMinusBroadcastConfirmedSeconds"],4)
        self.assertFalse(r["takeoverAuthorized"])
        self.assertEqual(self.match([replace(self.p,arrival_s=98)])["providerMinusBroadcastConfirmedSeconds"],-3)
    def test_wrong_game_score_period_and_time(self):
        for p in [replace(self.p,event_id="game-b"),replace(self.p,after=(48,58)),replace(self.p,period=4),replace(self.p,arrival_s=180)]:
            self.assertEqual(self.match([p])["status"],"unmatched")
    def test_ambiguity_and_duplicate(self):
        self.assertEqual(self.match([self.p,replace(self.p,play_id="p2")])["status"],"ambiguous")
        self.assertEqual(self.match([self.p,self.p])["status"],"matched-in-lab")
        self.assertEqual(self.match([self.p,replace(self.p,player_id="other")])["status"],"conflicting-provider-record")
    def test_replay_and_clock(self):
        self.assertEqual(self.match([self.p],replace(self.o,live=False))["status"],"ineligible")
        self.assertEqual(match_score(self.o,[self.p])["status"],"ineligible")
    def test_all_leagues(self):
        for league,delta in [("nba",3),("wnba",2),("cbb",1),("nhl",1),("mlb",4),("nfl",6),("cfb",3)]:
            o=replace(self.o,league=league,after=(48,56+delta))
            p=replace(self.p,league=league,after=o.after)
            self.assertEqual(self.match([p],o)["status"],"matched-in-lab")
if __name__=="__main__":unittest.main()
