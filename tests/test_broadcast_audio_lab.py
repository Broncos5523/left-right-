import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools"))
from broadcast_audio_lab import hints,event_kinds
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
    def test_transcription_spelling_variants(self):
        for text in ("Clark makes a lay up", "Clark makes a lay-up", "Brown hits a 3-pointer", "White makes a free throw"):
            self.assertEqual(event_kinds("nba",text),["basket"])
    def test_negated_and_reversed_calls(self):
        for league,text in [("nba","Brown hits a three, but no basket"),
                            ("nba","Brown hits a three, but it is not a basket"),
                            ("nfl","Touchdown Denver, but it wasn't a touchdown"),
                            ("nfl","He did not score a touchdown"),
                            ("nhl","He scores, but it is not a goal"),
                            ("mlb","A home run, but the umpire signals foul ball"),
                            ("cbb","Smith does not check in")]:
            with self.subTest(league=league,text=text):
                self.assertEqual(event_kinds(league,text),[])
    def test_invalid_confidence_and_repetitive_output(self):
        for field,value in [("avg_logprob",float('nan')),("no_speech_prob",float('nan')),
                            ("no_speech_prob",-1),("avg_logprob","bad"),("compression_ratio",5.2)]:
            s=seg("Touchdown Denver");s[field]=value
            self.assertEqual(hints("nfl",[s]),[])
        self.assertEqual(hints("nfl",[None,{},dict(start=0,end=2,text=None)]),[])
    def test_observed_asr_error_regressions(self):
        self.assertEqual(event_kinds("nfl","Touch down Denver"),["touchdown"])
        self.assertEqual(event_kinds("nfl","No touch down"),[])
        self.assertEqual(event_kinds("nfl","Touchdown Denver but the players call back for holding"),[])
        self.assertEqual(event_kinds("mlb","It looks like a home run but the ball is foul"),[])
        self.assertEqual(event_kinds("nhl","He scores but the referee waves it off"),[])
    def test_confirmation_can_follow_shot_description(self):
        for league in ("nba","wnba","cbb"):
            self.assertEqual(event_kinds(league,"They leave the shot open and she makes it from the corner."),["basket"])
            self.assertEqual(event_kinds(league,"He takes a jumper and knocks it down."),["basket"])
            self.assertEqual(event_kinds(league,"The shot clock makes it to zero."),[])
            self.assertEqual(event_kinds(league,"If he takes that shot and makes it from the corner."),[])
            self.assertEqual(event_kinds(league,"On the replay, he takes a jumper and knocks it down."),[])
            self.assertEqual(event_kinds(league,"She takes a shot and makes it, but no basket."),[])
    def test_new_wording_does_not_relax_audio_confidence(self):
        text="He takes a shot and makes it from the corner."
        self.assertEqual(len(hints("nba",[seg(text)])),1)
        self.assertEqual(hints("nba",[seg(text,no=.37)]),[])
if __name__=="__main__":unittest.main()
