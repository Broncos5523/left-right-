import sys
import unittest
from dataclasses import replace
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from broadcast_audio_score_match import AudioEvidence, correlate
from broadcast_event_match import ScoreObservation, Play


class AudioScoreMatchTests(unittest.TestCase):
    def setUp(self):
        self.audio = AudioEvidence("g", "s", "nba", 3, "basket", 10, 11.5, True)
        self.score = ScoreObservation("g", "nba", 3, (48, 56), (48, 59), 12, 13, live=False)
        self.play = Play("g", "p", "nba", 3, (48, 56), (48, 59), 15, "three-pointer", "provider-player")

    def call(self, audio=None, score=None, **kwargs):
        return correlate(audio or self.audio, score or self.score, score_session="s", common_clock=True, **kwargs)

    def test_recorded_consistency_is_not_live_verification(self):
        r = self.call(plays=[self.play])
        self.assertEqual(r["status"], "recorded-evidence-consistent")
        self.assertFalse(r["authoritativePlayVerified"])
        self.assertFalse(r["takeoverAuthorized"])
        self.assertIsNone(r["playerId"])
        self.assertEqual(r["audioEndToScoreConfirmedSeconds"], 1.5)

    def test_identity_clock_and_session_do_not_get_inferred(self):
        self.assertEqual(correlate(self.audio, self.score, score_session="s")["status"], "ineligible")
        for audio in (replace(self.audio, event_id="other"), replace(self.audio, session="reconnect"),
                      replace(self.audio, league="wnba"), replace(self.audio, period=2),
                      replace(self.audio, timestamp_precision="segment-span")):
            self.assertEqual(self.call(audio=audio)["status"], "ineligible")

    def test_live_requires_actual_provider_play_and_quality(self):
        live = replace(self.score, live=True)
        self.assertEqual(self.call(score=live)["status"], "awaiting-authoritative-play")
        r = self.call(score=live, plays=[self.play])
        self.assertEqual(r["status"], "corroborated-in-lab")
        self.assertEqual(r["playerId"], "provider-player")
        self.assertFalse(r["takeoverAuthorized"])
        self.assertEqual(self.call(audio=replace(self.audio, quality_passed=False), score=live,
                                   plays=[self.play])["status"], "audio-quality-withheld")

    def test_ambiguous_or_conflicting_provider_is_withheld(self):
        live = replace(self.score, live=True)
        self.assertEqual(self.call(score=live, plays=[self.play, replace(self.play, play_id="other")])["status"], "ambiguous")
        self.assertEqual(self.call(score=live, plays=[self.play, replace(self.play, player_id="other")])["status"], "conflicting-provider-record")
        self.assertEqual(self.call(score=live, plays=[replace(self.play, kind="timeout")])["status"], "provider-kind-conflict")
        self.assertEqual(self.call(score=live, plays=[{}])["status"], "ineligible")
        self.assertEqual(self.call(score=live, plays=[replace(self.play, arrival_s="bad")])["status"], "ineligible")

    def test_time_and_score_corrections_do_not_match(self):
        self.assertEqual(self.call(audio=replace(self.audio, start_s=30, end_s=31))["status"], "unmatched")
        self.assertEqual(self.call(score=replace(self.score, after=(48, 55)))["status"], "inconsistent")
        self.assertEqual(self.call(audio=replace(self.audio, end_s=float("nan")))["status"], "ineligible")

    def test_supported_scoring_kinds_across_seven_leagues(self):
        for league, kind, delta in [("nba","basket",3),("wnba","basket",2),("cbb","basket",1),
                                    ("nfl","touchdown",6),("cfb","field_goal",3),
                                    ("nhl","goal",1),("mlb","home_run",4)]:
            audio = replace(self.audio, league=league, kind=kind)
            score = replace(self.score, league=league, after=(48, 56+delta))
            self.assertEqual(self.call(audio=audio, score=score)["status"], "recorded-evidence-consistent")
        self.assertEqual(self.call(audio=replace(self.audio, kind="substitution"))["status"], "inconsistent")


if __name__ == "__main__":
    unittest.main()
