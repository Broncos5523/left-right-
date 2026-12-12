import sys
import unittest
from dataclasses import replace
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from broadcast_audio_score_match import AudioEvidence
from broadcast_event_match import Play, ScoreObservation
from broadcast_timing_handoff import TimingHandoff


class TimingHandoffTests(unittest.TestCase):
    def setUp(self):
        self.gate = TimingHandoff("game", "nba")
        self.gate.begin_session("capture-1", clock_id="local-monotonic", started_s=100)
        self.audio = AudioEvidence("game", "capture-1", "nba", 3, "basket", 110, 111.5, True)
        self.score = ScoreObservation("game", "nba", 3, (48, 56), (48, 59), 112, 113)
        self.play = Play("game", "play-1", "nba", 3, (48, 56), (48, 59), 114, "three-pointer", "athlete-id")

    def call(self, *, audio=None, score=None, plays=None, available=114, now=114, **kw):
        return self.gate.consider(audio or self.audio, score or self.score,
                                  [self.play] if plays is None else plays,
                                  session=kw.pop("session", "capture-1"),
                                  clock_id=kw.pop("clock_id", "local-monotonic"),
                                  audio_available_s=available, now_s=now,
                                  common_clock=kw.pop("common_clock", True), **kw)

    def test_shadow_action_waits_for_last_observed_source(self):
        r = self.call()
        self.assertEqual(r["status"], "shadow-ready")
        self.assertTrue(r["wouldEmit"])
        self.assertEqual(r["action"]["readyAtMonotonicSeconds"], 114)
        self.assertEqual(r["action"]["expiresAtMonotonicSeconds"], 117.5)
        self.assertEqual(r["action"]["playerId"], "athlete-id")
        self.assertFalse(r["takeoverAuthorized"])
        self.assertFalse(r["productionWrite"])
        self.assertTrue(r["shadowOnly"])

    def test_overlapping_decodes_and_provider_repolls_emit_once(self):
        results = [self.call(now=114+i, available=114+i,
                             plays=[replace(self.play, arrival_s=114+i)]) for i in range(3)]
        self.assertEqual([r["status"] for r in results],
                         ["shadow-ready", "duplicate-withheld", "duplicate-withheld"])
        self.assertEqual(sum(r["wouldEmit"] for r in results), 1)
        self.assertEqual(self.gate.provider_receipts["play-1"], 114)

    def test_reconnect_keeps_game_dedup_and_rejects_old_callbacks(self):
        self.call()
        self.gate.begin_session("capture-2", clock_id="local-monotonic", started_s=120)
        self.assertEqual(self.call(now=121, available=121)["status"], "ineligible")
        r = self.call(audio=replace(self.audio, session="capture-2", start_s=121, end_s=122),
                      score=replace(self.score, first_seen_s=122, confirmed_s=123),
                      plays=[replace(self.play, arrival_s=123)], session="capture-2", now=124, available=124)
        self.assertEqual(r["status"], "duplicate-withheld")
        self.assertFalse(r["wouldEmit"])
        with self.assertRaises(ValueError):
            self.gate.begin_session("capture-1", clock_id="local-monotonic", started_s=125)
        with self.assertRaises(ValueError):
            self.gate.begin_session("capture-3", clock_id="new-clock", started_s=125)

    def test_recordings_can_never_be_promoted_to_live(self):
        r = self.call(score=replace(self.score, live=False))
        self.assertEqual(r["status"], "recorded-evidence-withheld")
        self.assertFalse(r["wouldEmit"])
        self.assertEqual(len(self.gate.ledger), 0)

    def test_late_provider_result_and_queued_delivery_expire(self):
        self.assertEqual(self.call(plays=[replace(self.play, arrival_s=118)], now=118)["status"],
                         "stale-evidence-withheld")
        self.setUp()
        r = self.call(now=117)
        self.assertEqual(r["status"], "stale-evidence-withheld")
        self.assertEqual(r["readyToCheckSeconds"], 3)
        # Re-decoding and re-polling cannot refresh a ready event's expiry.
        r = self.call(now=117.1, available=117.1, plays=[replace(self.play, arrival_s=117.1)])
        self.assertEqual(r["status"], "stale-evidence-withheld")
        self.assertEqual(r["readyToCheckSeconds"], 3.1)

    def test_early_provider_data_waits_for_broadcast_evidence(self):
        self.assertEqual(self.call(plays=[])["status"], "awaiting-authoritative-play")
        r = self.call(plays=[replace(self.play, arrival_s=105)], now=114)
        self.assertEqual(r["status"], "shadow-ready")
        self.assertEqual(r["action"]["readyAtMonotonicSeconds"], 114)

    def test_bad_speech_quality_never_gets_replaced_by_provider_confidence(self):
        r = self.call(audio=replace(self.audio, quality_passed=False))
        self.assertEqual(r["status"], "audio-quality-withheld")
        self.assertFalse(r["wouldEmit"])
        self.assertEqual(self.call()["status"], "shadow-ready")

    def test_unresolved_and_ambiguous_scorers_are_withheld(self):
        self.assertEqual(self.call(plays=[replace(self.play, player_id="")])["status"], "scorer-withheld")
        self.setUp()
        self.assertEqual(self.call(plays=[self.play, replace(self.play, play_id="play-2")])["status"], "ambiguous")
        self.assertEqual(len(self.gate.ledger), 0)

    def test_provider_correction_blocks_affected_play_after_reconnect(self):
        self.call()
        corrected = replace(self.play, after=(48, 58), kind="two-pointer", arrival_s=115)
        r = self.call(score=replace(self.score, after=(48, 58)), plays=[corrected], now=115)
        self.assertEqual(r["status"], "provider-conflict-withheld")
        self.gate.begin_session("capture-2", clock_id="local-monotonic", started_s=120)
        r = self.call(audio=replace(self.audio, session="capture-2", start_s=121, end_s=122),
                      score=replace(self.score, first_seen_s=122, confirmed_s=123),
                      plays=[replace(self.play, arrival_s=123)], session="capture-2", now=124, available=124)
        self.assertEqual(r["status"], "provider-conflict-withheld")

    def test_unaligned_future_regressing_and_old_epoch_times_fail_closed(self):
        variants = [dict(common_clock=False), dict(clock_id="media-clock"), dict(session="old"),
                    dict(available=115), dict(now=float("nan")), dict(available=True),
                    dict(audio=replace(self.audio, end_s=114.1)),
                    dict(audio=replace(self.audio, start_s=99)),
                    dict(score=replace(self.score, confirmed_s=115)),
                    dict(plays=[replace(self.play, arrival_s=115)]),
                    dict(plays=[replace(self.play, arrival_s=99)])]
        for variant in variants:
            with self.subTest(variant=variant):
                self.assertEqual(self.call(**variant)["status"], "ineligible")
        self.call()
        self.assertEqual(self.call(now=113, available=113)["status"], "ineligible")

    def test_wrong_game_period_kind_and_malformed_records_do_not_emit(self):
        self.assertEqual(self.call(audio=replace(self.audio, event_id="other"))["status"], "ineligible")
        self.assertEqual(self.call(audio=replace(self.audio, period=2))["status"], "ineligible")
        self.setUp()
        self.assertEqual(self.call(plays=[replace(self.play, kind="timeout")])["status"], "provider-kind-conflict")
        for value in (None, (), "bad", (48, True)):
            self.assertFalse(self.call(score=replace(self.score, before=value))["wouldEmit"])
        for value in (None, "yesterday", float("inf"), True):
            self.assertFalse(self.call(plays=[replace(self.play, arrival_s=value)])["wouldEmit"])

    def test_separate_real_plays_remain_separate_shadow_actions(self):
        self.assertTrue(self.call()["wouldEmit"])
        r = self.call(audio=replace(self.audio, start_s=120, end_s=121),
                      score=replace(self.score, before=(48, 59), after=(50, 59), first_seen_s=122, confirmed_s=123),
                      plays=[replace(self.play, play_id="play-2", before=(48, 59), after=(50, 59),
                                     kind="two-pointer", arrival_s=123)], now=124, available=124)
        self.assertTrue(r["wouldEmit"])
        self.assertEqual(len(self.gate.ledger), 2)


if __name__ == "__main__":
    unittest.main()
