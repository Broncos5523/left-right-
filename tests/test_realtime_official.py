import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools"))
from realtime_official import identity,matches,official_id,official_plays

def sample(away,home):
    return {"header":{"id":"401000001","competitions":[{"date":"2026-12-11T01:00:00Z","competitors":[{"homeAway":"away","team":{"abbreviation":away}},{"homeAway":"home","team":{"abbreviation":home}}]}]}}

class OfficialTests(unittest.TestCase):
    def test_nba_alias_and_match(self):
        def fetch(url):
            self.assertIn("cdn.nba.com",url)
            return {"scoreboard":{"games":[{"gameId":"0022600001","awayTeam":{"teamTricode":"NYK"},"homeTeam":{"teamTricode":"BOS"},"gameTimeUTC":"2026-12-11T01:00:00Z"}]}}
        self.assertEqual(official_id("nba",sample("NY","BOS"),fetch),"0022600001")
        self.assertEqual(official_plays("nba","0022600001",{"game":{"gameId":"0022600001","actions":[{"actionNumber":1}]}}),[{"actionNumber":1}])
    def test_nhl_match(self):
        def fetch(url):
            self.assertIn("2026-12-10",url)
            return {"gameWeek":[{"games":[{"id":2026020301,"awayTeam":{"abbrev":"LAK"},"homeTeam":{"abbrev":"SJS"},"startTimeUTC":"2026-12-11T01:00:00Z"}]}]}
        self.assertEqual(official_id("nhl",sample("LA","SJ"),fetch),"2026020301")
    def test_ambiguity_and_wrong_side_rejected(self):
        i=identity("nba",sample("NY","BOS"))
        rows=[("0022600001","NYK","BOS","2026-12-11T01:00:00Z"),("0022600002","NYK","BOS","2026-12-11T02:00:00Z")]
        self.assertIsNone(matches("nba",i,rows))
        self.assertIsNone(matches("nba",i,[("0022600001","BOS","NYK","2026-12-11T01:00:00Z")]))
        self.assertIsNone(matches("nba",i,[("0022600001","NYK","BOS","2026-12-12T01:00:00Z")]))
    def test_wrong_official_game(self):
        with self.assertRaises(ValueError):official_plays("nhl","2026020301",{"id":2026020302,"plays":[]})

    def test_mlb_schedule_and_identity(self):
        def fetch(url):
            self.assertIn("statsapi.mlb.com/api/v1/schedule",url)
            self.assertIn("hydrate=team",url)
            return {"dates":[{"games":[{"gamePk":812345,"gameDate":"2026-12-11T01:00:00Z","teams":{"away":{"team":{"abbreviation":"CWS"}},"home":{"team":{"abbreviation":"BOS"}}}}]}]}
        self.assertEqual(official_id("mlb",sample("CHW","BOS"),fetch),"812345")
        self.assertEqual(official_plays("mlb","812345",{"gamePk":812345,"liveData":{"plays":{"allPlays":[{"atBatIndex":1}]}}}),[{"atBatIndex":1}])
    def test_wnba_candidate(self):
        def fetch(url):
            self.assertIn("cdn.wnba.com",url)
            return {"scoreboard":{"games":[{"gameId":"1022600001","awayTeam":{"teamTricode":"IND"},"homeTeam":{"teamTricode":"CHI"},"gameTimeUTC":"2026-12-11T01:00:00Z"}]}}
        self.assertEqual(official_id("wnba",sample("IND","CHI"),fetch),"1022600001")
        self.assertEqual(official_plays("wnba","1022600001",{"game":{"gameId":"1022600001","actions":[]}}),[])
    def test_mlb_wrong_game(self):
        with self.assertRaises(ValueError):official_plays("mlb","812345",{"gamePk":812346})

if __name__=="__main__":unittest.main()
