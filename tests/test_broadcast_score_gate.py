import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools"))
from broadcast_score_gate import ScoreGate,Observation
class TestGate(unittest.TestCase):
    def obs(self,t,a,h,confidence=.99,live=True,graphic=True,period=3):
        return Observation(t,a,h,confidence,graphic,live,period)
    def stable(self,g,t,a,h,**kw):
        return [g.observe(self.obs(t+i*.25,a,h,**kw)) for i in range(3)]
    def test_arbitrary_scores(self):
        g=ScoreGate("nba")
        self.assertEqual(self.stable(g,0,48,56),[None]*3)
        e=self.stable(g,.75,48,59)[-1]
        self.assertEqual((e["points"],e["side"],e["firstSeen"]),(3,"home",.75))
        self.assertTrue(e["requiresEventVerification"])
        self.assertEqual(self.stable(g,1.5,48,59),[None]*3)
        self.assertEqual(self.stable(g,2.25,50,59)[-1]["points"],2)
    def test_bad_read_and_replay(self):
        g=ScoreGate("nba")
        self.stable(g,0,48,56)
        self.assertIsNone(g.observe(self.obs(.75,48,99,confidence=.4)))
        self.assertEqual(self.stable(g,1,48,59),[None]*3)
        self.assertEqual(self.stable(g,1.75,48,56,live=False),[None]*3)
        self.assertEqual(self.stable(g,2.5,48,59),[None]*3)
    def test_single_frame_noise_and_correction(self):
        g=ScoreGate("nba")
        self.stable(g,0,48,56)
        self.assertIsNone(g.observe(self.obs(.75,48,99)))
        self.assertEqual(self.stable(g,1,48,56),[None]*3)
        self.assertEqual(self.stable(g,1.75,47,56),[None]*3)
    def test_all_leagues(self):
        for league,delta in [("nba",3),("wnba",2),("cbb",1),("nhl",1),("mlb",4),("nfl",6),("cfb",3)]:
            with self.subTest(league=league):
                g=ScoreGate(league);self.stable(g,0,0,0)
                self.assertEqual(self.stable(g,.75,delta,0)[-1]["points"],delta)
    def test_gap_period_or_unknown_graphic_rebaseline(self):
        g=ScoreGate("nba");self.stable(g,0,48,56)
        self.assertEqual(self.stable(g,10,48,59),[None]*3)
        self.assertEqual(self.stable(g,10.75,50,59,period=4),[None]*3)
        self.assertEqual(self.stable(g,11.5,51,59,graphic=False,period=4),[None]*3)
if __name__=="__main__":unittest.main()
