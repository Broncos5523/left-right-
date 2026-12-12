import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools"))
from broadcast_caption_lab import cues,caption_hints
class CaptionLab(unittest.TestCase):
    def test_srt_and_vtt(self):
        s="1\r\n00:00:01,100 --> 00:00:03,200\r\n<i>Brown hits a three pointer!</i>\r\n"
        v="WEBVTT\n\nNOTE ignored\nthis is a note\n\ncue-1\n00:01.100 --> 00:03.200 align:start\nBrown hits a three pointer!"
        for raw in (s,v):
            r=caption_hints(raw,"nba")
            self.assertEqual(len(r),1);self.assertEqual(r[0]["mediaStartSeconds"],1.1)
            self.assertFalse(r[0]["takeoverAuthorized"])
    def test_all_sports(self):
        for league,phrase,kind in [("nba","Brown hits a three pointer","basket"),("wnba","Clark makes the layup","basket"),("cbb","Smith checks in","substitution"),("nfl","Touchdown Denver","touchdown"),("cfb","Field goal is good","field_goal"),("nhl","He scores","goal"),("mlb","He strikes out","strikeout")]:
            with self.subTest(league=league):
                r=caption_hints("1\n00:00:01,000 --> 00:00:02,000\n"+phrase,league)
                self.assertEqual(r[0]["kind"],kind)
    def test_replay_invalid_duplicate(self):
        s="WEBVTT\n\n00:01.000 --> 00:02.000\nTouchdown Denver\n\n00:02.000 --> 00:04.000\nTouchdown Denver\n\n00:05.000 --> 00:06.000\nEarlier touchdown Denver\n\n00:09.000 --> 00:08.000\nTouchdown Denver"
        self.assertEqual(len(caption_hints(s,"nfl")),1)
        self.assertEqual(len(list(cues(s))),3)
if __name__=="__main__":unittest.main()
