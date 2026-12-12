import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools"))
from broadcast_combined_lab import BroadcastLab
from broadcast_event_match import Play
from broadcast_score_gate import Observation
def frames(lab,t,a,h):
    for i in range(3):lab.frame(Observation(t+i*.25,a,h,.99,True,True,2),session="s")
def sight(i,t,h):
    return dict(id=i,at=t,kind="score",team="home",delta=3,home=h,away=48,period=2,value=h,clock="4:32")
def snap(*events):return dict(sport="basketball",events=list(events),final=False)
class Combined(unittest.TestCase):
    def test_seven_leagues(self):
        for league,delta in [("nba",3),("wnba",2),("cbb",1),("nhl",1),("mlb",4),("nfl",6),("cfb",3)]:
            with self.subTest(league=league):
                l=BroadcastLab(league,"g",[]);l.reset("s")
                frames(l,100,48,56);frames(l,100.75,48,56+delta)
                p=Play("g","p",league,2,(48,56),(48,56+delta),102,"score","player")
                r=l.report([p],clock_aligned=True)
                self.assertEqual(r["uniqueMatchedPlays"],1)
                self.assertEqual(r["matched"][0]["sources"][0]["providerMinusObservedSeconds"],.75)
                self.assertFalse(r["takeoverAuthorized"])
    def test_two_sources_one_play_and_separate_text(self):
        l=BroadcastLab("nba","g",[{"id":"p","name":"Jaylen Brown"}]);l.reset("s")
        frames(l,100,48,56);frames(l,100.75,48,59)
        a,b=sight(1,100,56),sight(2,101,59)
        l.scoresight(snap(a),session="s",observed_at=100.1,live_verified=True)
        l.scoresight(snap(a,b),session="s",observed_at=101.4,live_verified=True)
        l.speech([],session="s",observed_at=100,live_verified=True)
        l.speech([dict(start=1,end=2,text="Jaylen Brown hits a three",completed=True)],session="s",observed_at=102,live_verified=True)
        p=Play("g","p1","nba",2,(48,56),(48,59),103,"three-pointer","p")
        r=l.report([p],clock_aligned=True,captions="1\n00:00:01,000 --> 00:00:02,000\nBrown hits a three")
        self.assertEqual(r["scoreObservations"],2);self.assertEqual(r["uniqueMatchedPlays"],1)
        self.assertEqual(len(r["matched"][0]["sources"]),2)
        self.assertEqual(r["unverifiedAudioHints"],1);self.assertEqual(r["offlineCaptionHints"],1)
        self.assertEqual(l.report([p])["uniqueMatchedPlays"],0)
    def test_ambiguity_reset(self):
        l=BroadcastLab("nba","g",[]);l.reset("s")
        frames(l,100,48,56);frames(l,100.75,48,59)
        ps=[Play("g",x,"nba",2,(48,56),(48,59),102,"score") for x in ("a","b")]
        self.assertEqual(l.report(ps,clock_aligned=True)["unmatched"][0]["status"],"ambiguous")
        l.reset("new");self.assertEqual(l.report(ps)["scoreObservations"],0)
        with self.assertRaises(ValueError):frames(l,105,48,59)
if __name__=="__main__":unittest.main()
