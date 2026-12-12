import copy
import sys
import unittest
from dataclasses import replace
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from broadcast_event_match import ScoreObservation
from broadcast_recorded_provider import verify_recorded_basket,corroborate_recorded_audio
from broadcast_audio_score_match import AudioEvidence


EVENT = "401000001"


def fixture():
    before = dict(id=EVENT+"1",sequenceNumber="1",homeScore=30,awayScore=20,
                  period={"number":3},clock={"displayValue":"8:01"},scoringPlay=False,scoreValue=0)
    made = dict(id=EVENT+"2",sequenceNumber="2",homeScore=33,awayScore=20,
                period={"number":3},clock={"displayValue":"7:59"},scoringPlay=True,scoreValue=3,
                text="Ava Mason makes 22-foot three point jumper (Eli Parker assists)",
                team={"id":"20"},participants=[{"athlete":{"id":"701"}},{"athlete":{"id":"700"}}])
    after = dict(id=EVENT+"3",sequenceNumber="3",homeScore=33,awayScore=20,
                 period={"number":3},clock={"displayValue":"7:58"},scoringPlay=False,scoreValue=0)
    return dict(header={"id":EVENT,"competitions":[{"id":EVENT,"playByPlaySource":"full",
                    "competitors":[{"homeAway":"home","team":{"id":"20"}},
                                   {"homeAway":"away","team":{"id":"10"}}]}]},
                plays=[before,made,after],boxscore={"players":[{"team":{"id":"20"},"statistics":[{"athletes":[
                    {"athlete":{"id":"700","displayName":"Ava Mason"}},
                    {"athlete":{"id":"701","displayName":"Eli Parker"}}]}]}]})


class RecordedProviderTests(unittest.TestCase):
    def setUp(self):
        self.score=ScoreObservation(EVENT,"nba",3,(20,30),(20,33),12,13,live=False)

    def call(self, data=None, score=None, **kwargs):
        options=dict(away_team_id="10",home_team_id="20",clock_before_s=481,clock_after_s=478)
        options.update(kwargs)
        return verify_recorded_basket(fixture() if data is None else data,score or self.score,**options)

    def test_scorer_is_not_the_first_participant_or_assister(self):
        r=self.call()
        self.assertTrue(r["recordedPlayVerified"])
        self.assertEqual(r["playerId"],"700")
        self.assertEqual(r["playerName"],"Ava Mason")
        self.assertFalse(r["takeoverAuthorized"])
        self.assertFalse(r["livePlayVerified"])
        self.assertFalse(r["liveArrivalMeasured"])

    def test_game_team_period_clock_and_score_must_agree(self):
        data=fixture();data["header"]["id"]="401000999"
        self.assertEqual(self.call(data)["status"],"game-mismatch")
        self.assertEqual(self.call(home_team_id="10",away_team_id="20")["status"],"team-mismatch")
        self.assertEqual(self.call(score=replace(self.score,period=2))["status"],"unmatched")
        self.assertEqual(self.call(clock_before_s=470,clock_after_s=460)["status"],"unmatched")
        self.assertEqual(self.call(score=replace(self.score,after=(20,32)))["status"],"unmatched")

    def test_live_state_and_fake_timestamp_cannot_be_substituted(self):
        self.assertEqual(self.call(score=replace(self.score,live=True))["status"],"ineligible")
        self.assertEqual(self.call(clock_before_s=float("nan"))["status"],"ineligible")

    def test_prior_score_is_required_not_reconstructed(self):
        d=fixture();d["plays"]=d["plays"][1:]
        self.assertEqual(self.call(d)["status"],"unmatched")
        d=fixture();d["header"]["competitions"][0]["playByPlaySource"]="partial"
        self.assertEqual(self.call(d)["status"],"provider-data-incomplete")

    def test_non_scoring_records_cannot_identify_a_basket(self):
        for field,value in [("scoringPlay",False),("scoreValue",2),("team",{"id":"10"})]:
            d=fixture();d["plays"][1][field]=value
            self.assertEqual(self.call(d)["status"],"unmatched")

    def test_identity_must_exist_in_roster_and_participate(self):
        d=fixture();d["plays"][1]["participants"]=[{"athlete":{"id":"701"}}]
        self.assertEqual(self.call(d)["status"],"scorer-unverified")
        d=fixture();d["boxscore"]["players"][0]["statistics"][0]["athletes"][0]["athlete"]["displayName"]="Someone Else"
        self.assertEqual(self.call(d)["status"],"scorer-unverified")

    def test_conflicts_and_multiple_score_matches_are_withheld(self):
        d=fixture();bad=copy.deepcopy(d["plays"][1]);bad["text"]="Other text";d["plays"].append(bad)
        self.assertEqual(self.call(d)["status"],"provider-record-conflict")
        d=fixture();reset=copy.deepcopy(d["plays"][0]);reset.update(id=EVENT+"4",sequenceNumber="4")
        again=copy.deepcopy(d["plays"][1]);again.update(id=EVENT+"5",sequenceNumber="5")
        d["plays"].extend([reset,again])
        self.assertEqual(self.call(d)["status"],"ambiguous")

    def test_malformed_data_is_withheld(self):
        for d in ({"header":None},{"header":[]},fixture()):
            if isinstance(d.get("header"),dict):d["boxscore"]={"players":None}
            self.assertFalse(self.call(d)["recordedPlayVerified"])

    def combined(self,audio=None,score=None,**kwargs):
        options=dict(score_session="s",common_clock=True,away_team_id="10",home_team_id="20",
                     clock_before_s=481,clock_after_s=478)
        options.update(kwargs)
        return corroborate_recorded_audio(fixture(),audio or AudioEvidence(EVENT,"s","nba",3,"basket",10,11.5,True),
                                          score or self.score,**options)

    def test_recorded_joint_success_has_provider_identity_not_live_authorization(self):
        r=self.combined()
        self.assertEqual(r["status"],"recorded-play-corroborated")
        self.assertEqual(r["playerId"],"700")
        self.assertFalse(r["speechNameUsedForIdentity"])
        self.assertFalse(r["takeoverAuthorized"])
        self.assertFalse(r["livePlayVerified"])
        self.assertTrue(r["requiresLiveValidation"])

    def test_provider_identity_does_not_bypass_audio_quality(self):
        a=AudioEvidence(EVENT,"s","nba",3,"basket",10,11.5,False)
        r=self.combined(audio=a)
        self.assertEqual(r["status"],"audio-quality-withheld")
        self.assertEqual(r["playerId"],"700")
        self.assertFalse(r["takeoverAuthorized"])

    def test_combined_requires_explicit_alignment_and_correct_session(self):
        self.assertEqual(self.combined(common_clock=False)["status"],"ineligible")
        self.assertEqual(self.combined(score_session="other")["status"],"ineligible")
        self.assertEqual(self.combined(score=replace(self.score,live=True))["status"],"ineligible")


if __name__=="__main__":
    unittest.main()
