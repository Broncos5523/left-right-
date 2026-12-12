import sys,unittest,copy
from pathlib import Path
from datetime import datetime,timezone
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools"))
from nba_core_candidates import early_baskets,early_substitutions,ref_id
EVENT="401937117"
NOW=int(datetime.now(timezone.utc).timestamp()*1000)
def comp(home):
    return {"status":{"type":{"state":"in"}},"competitors":[{"homeAway":"home","team":{"id":"12"},"score":str(home)},{"homeAway":"away","team":{"id":"10"},"score":"70"}]}
def fixture():
    s={"header":{"id":EVENT,"competitions":[comp(55)]},"plays":[],"boxscore":{"players":[{"team":{"id":"12"},"statistics":[{"athletes":[{"athlete":{"id":"3448"}}]}]}]}}
    b={"events":[{"id":EVENT,"competitions":[comp(58)]}]}
    p={"id":EVENT+"371","scoringPlay":True,"shootingPlay":True,"scoreValue":3,"homeScore":58,"awayScore":70,"text":"Brook Lopez makes three point jumper","team":{"$ref":"http://sports.core.api.espn.com/v2/sports/basketball/leagues/nba/seasons/2027/teams/12?lang=en&region=us"},"participants":[{"type":"shooter","athlete":{"$ref":"http://sports.core.api.espn.com/v2/sports/basketball/leagues/nba/seasons/2027/athletes/3448?lang=en&region=us"}}],"wallclock":datetime.fromtimestamp(NOW/1000,timezone.utc).isoformat(),"coordinate":{"x":4,"y":4}}
    return s,b,p
class TestNBACore(unittest.TestCase):
    def test_verified_basket_and_no_stats_mutation(self):
        s,b,p=fixture();original=copy.deepcopy(s)
        out=early_baskets(s,b,[p],set(),NOW)
        self.assertEqual(len(out),1)
        self.assertEqual(out[0]["play"]["participants"][0]["athlete"]["id"],"3448")
        self.assertEqual(out[0]["boxscoreStatus"],"not-yet-reconciled")
        self.assertEqual(s,original)
    def test_reject_unconfirmed_or_old(self):
        s,b,p=fixture()
        self.assertEqual(early_baskets(s,b,[p],{p["id"]},NOW),[])
        self.assertEqual(early_baskets(s,b,[p],set(),NOW+100000),[])
        b["events"][0]["competitions"][0]=comp(57)
        self.assertEqual(early_baskets(s,b,[p],set(),NOW),[])
    def test_wrong_game_and_unverified_player(self):
        s,b,p=fixture()
        p["id"]="401999999371"
        self.assertEqual(early_baskets(s,b,[p],set(),NOW),[])
        s,b,p=fixture()
        p["participants"][0]["athlete"]["$ref"]=p["participants"][0]["athlete"]["$ref"].replace("3448","9999")
        self.assertEqual(early_baskets(s,b,[p],set(),NOW),[])
    def test_explicit_substitution_and_ambiguous_roster(self):
        s,b,p=fixture()
        roster=s["boxscore"]["players"][0]["statistics"][0]["athletes"]
        roster[0]["athlete"]["displayName"]="Brook Lopez"
        roster.append({"athlete":{"id":"1234","displayName":"Fixture Reserve"},"didNotPlay":True})
        p.update({"type":{"text":"Substitution"},"text":"Fixture Reserve enters the game for Brook Lopez"})
        result=early_substitutions(s,[p],set(),NOW)
        self.assertEqual([(r["inId"],r["outId"]) for r in result],[("1234","3448")])
        self.assertEqual(early_substitutions(s,[p],{p["id"]},NOW),[])
        self.assertEqual(early_substitutions(s,[p],set(),NOW+36000),[])
        roster.append({"athlete":{"id":"5555","displayName":"Fixture Reserve"}})
        self.assertEqual(early_substitutions(s,[p],set(),NOW),[])
    def test_refs(self):
        self.assertEqual(ref_id({"$ref":"https://wrong.example/sports/basketball/leagues/nba/athletes/3448"},"athletes"),"")
if __name__=="__main__":unittest.main()
