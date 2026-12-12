import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools"))
from broadcast_audio_lab import hints
def seg(text,t=0,prob=-.2,no=.05):
    return {"start":t,"end":t+2,"text":text,"avg_logprob":prob,"no_speech_prob":no}
class AudioHints(unittest.TestCase):
    def test_all_leagues(self):
        for league,phrase,kind in [("nba","Brown hits a three pointer","basket"),("wnba","Clark makes the layup","basket"),("cbb","Smith checks in","substitution"),("nfl","Touchdown Denver","touchdown"),("cfb","Field goal is good","field_goal"),("nhl","He scores","goal"),("mlb","He strikes out","strikeout")]:
            with self.subTest(league=league):
                r=hints(league,[seg(phrase)])
                self.assertEqual(r[0]["kind"],kind)
                self.assertTrue(r[0]["requiresEventVerification"])
    def test_reject_replay_uncertainty_and_duplicates(self):
        self.assertEqual(hints("nba",[seg("Earlier Brown hits a three"),seg("Brown hits a three",3,prob=-1),seg("Brown hits a three",6,no=.9)]),[])
        self.assertEqual(len(hints("nba",[seg("Brown hits a three"),seg("Brown hits a three",1)])),1)
        self.assertEqual(hints("nfl",[seg("No touchdown"),seg("Touchdown called back")]),[])
if __name__=="__main__":unittest.main()
