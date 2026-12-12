import math
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from broadcast_context_audio import RollingPCM, valid_segments, window_hypotheses, HintLedger


def segment(text, start, end, no_speech=.1):
    parts = text.split()
    duration = (end - start) / len(parts)
    return dict(start=start, end=end, text=text, avg_logprob=-.2, no_speech_prob=no_speech,
                compression_ratio=1, words=[dict(word=w, start=start + i * duration,
                end=start + (i + 1) * duration, probability=.9) for i, w in enumerate(parts)])


class ContextAudioTests(unittest.TestCase):
    def test_audio_history_is_bounded_and_contains_no_future(self):
        b = RollingPCM(3, rate=2)
        first = b.append(b"aa" * 4, 0)
        second = b.append(b"bb" * 4, 4)
        self.assertEqual((first["start"], first["end"]), (0, 2))
        self.assertEqual((second["start"], second["end"]), (1, 4))
        self.assertEqual(second["pcm"], b"aa" * 2 + b"bb" * 4)
        self.assertFalse(second["discontinuity"])

    def test_gap_does_not_join_old_audio_to_new_session(self):
        b = RollingPCM(3, rate=2)
        b.append(b"aa" * 4, 0)
        frame = b.append(b"bb" * 2, 20)
        self.assertTrue(frame["discontinuity"])
        self.assertEqual(frame["pcm"], b"bb" * 2)
        self.assertEqual((frame["start"], frame["end"]), (10, 11))
        with self.assertRaises(ValueError):
            b.append(b"x", 22)

    def test_decoder_padding_cannot_create_events_after_window(self):
        rows = [segment("Brown hits a three", 3, 6.46), segment("Brown hits a three", 3, 5.9)]
        valid, rejected = valid_segments(rows, 3, 6)
        self.assertEqual(rejected, 1)
        self.assertEqual(len(valid), 1)
        self.assertEqual(valid_segments([dict(start=0, end=math.nan)], 0, 3), ([], 1))
        self.assertEqual(valid_segments([segment("He scores", 0, 3.1)], 0, 3), ([], 1))
        broken = segment("He scores", 0, 2)
        broken["avg_logprob"] = math.nan
        self.assertEqual(valid_segments([broken], 0, 3), ([], 1))

    def test_cross_segment_confirmation_is_kept_with_word_time(self):
        rows = [segment("She takes a jumper", 6, 7), segment("and knocks it down.", 7, 8)]
        result = window_hypotheses("wnba", rows)
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["kind"], "basket")
        self.assertEqual(result[0]["timestampPrecision"], "word-span")
        self.assertAlmostEqual(result[0]["end"], 8)
        self.assertTrue(result[0]["qualityPassed"])
        self.assertFalse(result[0]["takeoverAuthorized"])

    def test_cross_segment_negation_and_replay_are_withheld(self):
        for reason in ("but no basket.", "On the replay."):
            rows = [segment("Brown hits a three", 6, 7), segment(reason, 7, 8)]
            self.assertEqual(window_hypotheses("nba", rows), [])

    def test_bad_confidence_stays_diagnostic(self):
        rows = [segment("Brown hits a three", 6, 8, no_speech=.6)]
        result = window_hypotheses("nba", rows)
        self.assertEqual(len(result), 1)
        self.assertFalse(result[0]["qualityPassed"])
        self.assertTrue(result[0]["requiresEventVerification"])

    def test_two_confirmations_in_one_window_remain_separate(self):
        rows = [segment("Brown hits a three. Smith makes a layup.", 1, 9)]
        result = window_hypotheses("nba", rows)
        self.assertEqual(len(result), 2)
        self.assertLess(result[0]["end"], result[1]["start"])

    def test_widely_separated_segments_do_not_create_a_confirmation(self):
        rows = [segment("He takes a shot", 1, 2), segment("and makes it from the corner.", 6, 7)]
        self.assertEqual(window_hypotheses("nba", rows), [])

    def test_overlap_repeats_are_not_independent_events(self):
        ledger = HintLedger()
        h = window_hypotheses("nba", [segment("Brown hits a three", 6, 8)])[0]
        first, new = ledger.add(h, window_end=9, observed_at=10)
        again, is_new = ledger.add({**h, "start":6.1, "end":8.1}, window_end=12, observed_at=13)
        self.assertEqual(first, again)
        self.assertTrue(new)
        self.assertFalse(is_new)
        self.assertEqual(len(ledger.items), 1)
        self.assertEqual(ledger.items[0]["seenWindowEnds"], [9, 12])
        self.assertEqual(ledger.items[0]["independentEvidenceSources"], 1)
        self.assertFalse(ledger.items[0]["takeoverAuthorized"])
        ledger.add({**h, "start":16, "end":18}, window_end=18, observed_at=20)
        self.assertEqual(len(ledger.items), 2)


if __name__ == "__main__":
    unittest.main()
