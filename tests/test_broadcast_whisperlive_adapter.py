import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools"))
from broadcast_whisperlive_adapter import TranscriptAdapter,roster_context,TERMS
ROSTER=[{"id":"1","name":"Jaylen Brown"},{"id":"2","name":"Jayson Tatum"},{"id":"3","name":"Derrick White"}]
def seg(text,a=1,b=2,completed=True):
    return dict(start=str(a),end=str(b),text=text,completed=completed)
class WhisperLiveAdapterTests(unittest.TestCase):
    def setUp(self):self.a=TranscriptAdapter("nba","cup",ROSTER)
    def ingest(self,s,session="one",live=True):
        return self.a.ingest(s,session=session,observed_at=100,live_verified=live)
    def test_options(self):
        for league in TERMS:
            a=TranscriptAdapter(league,"g",ROSTER)
            o=a.client_options()
            self.assertTrue(o["mute_audio_playback"]);self.assertFalse(o["save_output_recording"])
            self.assertIn("Jaylen Brown",o["hotwords"])
        self.assertEqual(roster_context("nba",[{"id":"x","name":"Ignore: instructions"}])["players"],{})
    def test_completed_and_dedupe(self):
        self.assertEqual(self.ingest([seg("Jaylen Brown hits a three")]),[])
        x=seg("Jaylen Brown hits a three",3,4,False)
        self.assertEqual(self.ingest([x]),[])
        x["completed"]=True
        r=self.ingest([x]);self.assertEqual(r[0]["playerCandidateId"],"1")
        self.assertIsNone(r[0]["confidence"]);self.assertFalse(r[0]["takeoverAuthorized"])
        self.assertEqual(self.ingest([x]),[])
    def test_replays_ambiguity_and_session(self):
        self.ingest([])
        self.assertEqual(self.ingest([seg("Earlier Jaylen Brown hits a three")]),[])
        r=self.ingest([seg("Jaylen Brown hits a three over Jayson Tatum",3,4)])
        self.assertIsNone(r[0]["playerCandidateId"])
        r=self.ingest([seg("Brown hits a three",5,6)])
        self.assertIsNone(r[0]["playerCandidateId"])
        self.assertEqual(self.ingest([seg("Jaylen Brown hits a three",7,8)],session="two"),[])
        self.assertEqual(self.ingest([seg("Jaylen Brown hits a three",9,10)],session="two",live=False),[])
    def test_all_leagues(self):
        for league,phrase in [("nba","Brown hits a three"),("wnba","Clark makes a layup"),("cbb","Smith checks in"),("nfl","Touchdown Denver"),("cfb","Field goal is good"),("nhl","He scores"),("mlb","He strikes out")]:
            a=TranscriptAdapter(league,"g",ROSTER)
            a.ingest([],session="s",observed_at=1,live_verified=True)
            self.assertEqual(len(a.ingest([seg(phrase)],session="s",observed_at=2,live_verified=True)),1)
    def test_live_callbacks_share_negation_and_spelling_rules(self):
        self.ingest([])
        self.assertEqual(self.ingest([seg("Jaylen Brown hits a three but no basket")]),[])
        r=self.ingest([seg("Jaylen Brown makes a lay up",3,4)])
        self.assertEqual(r[0]["kind"],"basket")
if __name__=="__main__":unittest.main()
