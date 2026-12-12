import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools"))
from broadcast_scoresight_adapter import ScoreSightAdapter,PROFILES
def event(i,at,delta=3,home=24,away=21,kind="score",team="home"):
    return dict(id=i,at=at,kind=kind,team=team,delta=delta,home=home,away=away,period=2,value=home if team=="home" else away,clock="4:32")
def snapshot(*events,sport="basketball",final=False):
    return dict(sport=sport,events=list(events),final=final)
class AdapterTest(unittest.TestCase):
    def setUp(self):self.a=ScoreSightAdapter("nba","game-a")
    def ingest(self,p,t,session="s1",live=True):
        return self.a.ingest(p,session=session,observed_at=t,live_verified=live)
    def test_baseline_then_new_event(self):
        a,b=event(41,100),event(42,101,home=27)
        self.assertEqual(self.ingest(snapshot(a),100.1),[])
        r=self.ingest(snapshot(a,b),101.2)
        self.assertEqual(r[0]["before"],[21,24]);self.assertEqual(r[0]["after"],[21,27])
        self.assertFalse(r[0]["takeoverAuthorized"]);self.assertEqual(self.ingest(snapshot(a,b),102),[])
    def test_reset_gap_replay(self):
        a,b=event(41,100),event(42,101,home=27)
        self.ingest(snapshot(a),100.1)
        self.assertEqual(self.ingest(snapshot(a,b),101.2,live=False),[])
        self.assertEqual(self.ingest(snapshot(a,b),102),[])
        self.assertEqual(self.ingest(snapshot(event(1,103)),103.1,session="s2"),[])
        self.assertEqual(self.ingest(snapshot(event(1,103),event(2,109)),109.1,session="s2"),[])
    def test_correction_stale_and_backlog(self):
        a=event(41,100);self.ingest(snapshot(a),100.1)
        b=event(42,101,delta=-1,home=23)
        self.assertEqual(self.ingest(snapshot(a,b),101.1),[])
        c=event(44,102,home=26)
        self.assertEqual(self.ingest(snapshot(a,b,c),102.1),[])
        d=event(45,102.2,home=29)
        self.assertEqual(self.ingest(snapshot(a,b,c,d),107.2),[])
    def test_profiles(self):
        for league,profiles in PROFILES.items():
            for sport in profiles:
                a=ScoreSightAdapter(league,"g")
                d=1 if league=="nhl" else 3
                e=event(1,10,delta=d);f=event(2,11,delta=d,home=24+d)
                self.assertEqual(a.ingest(snapshot(e,sport=sport),session="s",observed_at=10.1,live_verified=True),[])
                self.assertEqual(len(a.ingest(snapshot(e,f,sport=sport),session="s",observed_at=11.1,live_verified=True)),1)
        with self.assertRaises(ValueError):ScoreSightAdapter("mlb","g")
if __name__=="__main__":unittest.main()
