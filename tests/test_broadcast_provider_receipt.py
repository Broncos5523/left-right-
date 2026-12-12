import copy
import sys
import unittest
from dataclasses import replace
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from broadcast_audio_score_match import AudioEvidence
from broadcast_event_match import ScoreObservation
from broadcast_provider_receipt import NBAReceiptObserver
from broadcast_timing_handoff import TimingHandoff
from test_broadcast_recorded_provider import EVENT, fixture


def live_fixture():
    d = fixture()
    d["header"]["competitions"][0]["status"] = {"type":{"state":"in", "completed":False}}
    return d


def append_basket(data, sequence=4, before=33, after=35):
    d = copy.deepcopy(data)
    p = copy.deepcopy(d["plays"][1])
    p.update(id=EVENT+str(sequence), sequenceNumber=str(sequence), homeScore=after, scoreValue=after-before,
             clock={"displayValue":"7:50"}, text="Ava Mason makes 2-foot layup (Eli Parker assists)",
             wallclock="1970-01-01T00:00:00Z")
    d["plays"].append(p)
    return d


class ProviderReceiptTests(unittest.TestCase):
    def setUp(self):
        self.observer = NBAReceiptObserver(EVENT, away_team_id="10", home_team_id="20")
        self.observer.begin_session("capture-1", clock_id="local-monotonic", started_s=100)

    def call(self, data=None, observed=101, request=None, **kw):
        return self.observer.ingest(live_fixture() if data is None else data,
                                    session=kw.pop("session", "capture-1"),
                                    clock_id=kw.pop("clock_id", "local-monotonic"),
                                    request_started_s=observed-.5 if request is None else request,
                                    observed_at_s=observed, **kw)

    def test_first_snapshot_is_history_and_new_play_uses_local_receipt(self):
        first = self.call()
        self.assertEqual(first["status"], "baseline-established")
        self.assertEqual(first["plays"], [])
        r = self.call(append_basket(live_fixture()), observed=107)
        self.assertEqual(r["status"], "new-provider-plays")
        self.assertEqual(len(r["plays"]), 1)
        p = r["plays"][0]
        self.assertEqual((p.before, p.after), ((20,33), (20,35)))
        self.assertEqual(p.player_id, "700")
        self.assertEqual(p.arrival_s, 107)
        self.assertFalse(r["takeoverAuthorized"])
        self.assertFalse(r["productionWrite"])

    def test_repeated_polls_keep_one_play_and_original_receipt(self):
        self.call()
        d = append_basket(live_fixture())
        self.call(d, observed=107)
        d["plays"][-1]["wallclock"] = "2099-01-01T00:00:00Z"
        d["plays"][-1]["coordinate"] = {"x":5, "y":10}
        self.assertEqual(self.call(d, observed=112)["status"], "no-new-verified-plays")
        recent = self.observer.recent_plays(session="capture-1", clock_id="local-monotonic", now_s=113)
        self.assertEqual(len(recent), 1)
        self.assertEqual(recent[0].arrival_s, 107)

    def test_final_scheduled_and_unknown_status_never_produce_live_plays(self):
        for state in ({"state":"post", "completed":True}, {"state":"pre", "completed":False},
                      {"state":"in", "completed":True}, {"state":"in"}, {}):
            d = live_fixture()
            d["header"]["competitions"][0]["status"]["type"] = state
            r = self.call(d)
            self.assertEqual(r["status"], "non-live-game")
            self.assertFalse(r["liveProviderState"])
            self.assertEqual(r["plays"], [])
            self.setUp()

    def test_gap_skips_scores_that_arrived_while_disconnected(self):
        self.call()
        d = append_basket(live_fixture())
        r = self.call(d, observed=130)
        self.assertEqual(r["status"], "rebaseline-after-gap")
        self.assertEqual(r["plays"], [])
        self.assertEqual(self.call(d, observed=135)["plays"], [])

    def test_stale_cache_or_slow_request_requires_a_new_baseline(self):
        self.call()
        d = append_basket(live_fixture())
        self.assertEqual(self.call(d, observed=107, cache_age_s=13)["status"], "stale-response-withheld")
        self.assertEqual(self.call(d, observed=112)["status"], "baseline-established")
        self.assertEqual(self.call(d, observed=122, request=112)["status"], "stale-response-withheld")
        self.assertEqual(self.observer.recent_plays(session="capture-1", clock_id="local-monotonic", now_s=122), [])

    def test_network_failure_and_reconnect_do_not_replay_missed_scores(self):
        self.call()
        self.observer.connection_lost()
        d = append_basket(live_fixture())
        self.assertEqual(self.call(d, observed=107)["status"], "baseline-established")
        self.observer.begin_session("capture-2", clock_id="local-monotonic", started_s=110)
        self.assertEqual(self.call(d, observed=112)["status"], "ineligible")
        self.assertEqual(self.call(d, observed=112, session="capture-2")["plays"], [])
        self.assertEqual(self.call(d, observed=117, session="capture-2")["plays"], [])

    def test_corrections_and_removed_records_clear_pending_provider_evidence(self):
        self.call()
        d = append_basket(live_fixture())
        self.call(d, observed=107)
        d["plays"][-1]["text"] = "Eli Parker makes 2-foot layup"
        r = self.call(d, observed=112)
        self.assertEqual(r["status"], "provider-correction-withheld")
        self.assertEqual(r["invalidatedPlayIds"], [EVENT+"4"])
        self.assertEqual(self.observer.recent_plays(session="capture-1", clock_id="local-monotonic", now_s=112), [])
        r = self.call(live_fixture(), observed=117)
        self.assertEqual(r["status"], "provider-correction-withheld")

    def test_historical_insertions_below_sequence_watermark_are_not_live(self):
        d = live_fixture()
        tail = copy.deepcopy(d["plays"][-1]);tail.update(id=EVENT+"10", sequenceNumber="10")
        d["plays"].append(tail)
        self.call(d)
        r = self.call(append_basket(d), observed=107)
        self.assertEqual(r["plays"], [])
        self.assertEqual(r["historicalInsertionsIgnored"], 1)

    def test_unknown_scorer_and_invalid_score_delta_remain_unverified(self):
        self.call()
        d = append_basket(live_fixture());d["plays"][-1]["participants"] = []
        r = self.call(d, observed=107)
        self.assertEqual(r["plays"], [])
        self.assertEqual(r["unverifiedScoringPlayIds"], [EVENT+"4"])
        self.setUp();self.call()
        d = append_basket(live_fixture());d["plays"][-1]["scoreValue"] = 3
        self.assertEqual(self.call(d, observed=107)["plays"], [])

    def test_game_team_partial_and_conflicting_data_fail_closed(self):
        cases = []
        d = live_fixture();d["header"]["id"] = "401000999";cases.append(d)
        d = live_fixture();d["header"]["competitions"][0]["competitors"][0]["team"]["id"] = "30";cases.append(d)
        d = live_fixture();d["header"]["competitions"][0]["playByPlaySource"] = "partial";cases.append(d)
        d = live_fixture();bad = copy.deepcopy(d["plays"][1]);bad["homeScore"] = 32;d["plays"].append(bad);cases.append(d)
        cases.extend([{"header":None}, {"header":[]}])
        for d in cases:
            self.assertEqual(self.call(d)["plays"], [])
            self.assertFalse(self.observer.live)
            self.setUp()

    def test_future_regressing_wrong_clock_and_old_session_times_do_not_ingest(self):
        for kw in (dict(request=102), dict(observed=99, request=98), dict(observed=float("nan")),
                   dict(clock_id="media-time"), dict(session="old")):
            self.assertEqual(self.call(**kw)["status"], "ineligible")
        self.assertEqual(self.call()["status"], "baseline-established")

    def test_observed_provider_play_can_join_existing_shadow_handoff(self):
        self.call()
        d = append_basket(live_fixture())
        self.call(d, observed=107)
        handoff = TimingHandoff(EVENT, "nba")
        handoff.begin_session("capture-1", clock_id="local-monotonic", started_s=100)
        audio = AudioEvidence(EVENT, "capture-1", "nba", 3, "basket", 110, 111.5, True)
        score = ScoreObservation(EVENT, "nba", 3, (20,33), (20,35), 112, 113)
        recent = self.observer.recent_plays(session="capture-1", clock_id="local-monotonic", now_s=114)
        r = handoff.consider(audio, score, recent, session="capture-1", clock_id="local-monotonic",
                              audio_available_s=114, now_s=114, common_clock=True)
        self.assertEqual(r["status"], "shadow-ready")
        self.assertEqual(r["action"]["providerObservedAtMonotonicSeconds"], 107)
        d["plays"][-1]["text"] = "Eli Parker makes 2-foot layup"
        changed = self.call(d, observed=115)
        handoff.invalidate_provider_plays(changed["invalidatedPlayIds"], event_id=EVENT,
                                          session="capture-1", clock_id="local-monotonic")
        r = handoff.consider(audio, score, recent, session="capture-1", clock_id="local-monotonic",
                              audio_available_s=114, now_s=115, common_clock=True)
        self.assertEqual(r["status"], "provider-conflict-withheld")


if __name__ == "__main__":
    unittest.main()
