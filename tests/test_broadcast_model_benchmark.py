import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools"))
from broadcast_model_benchmark import evaluate,summarize,decode_options
class BenchmarkTests(unittest.TestCase):
    def test_exact(self):
        self.assertEqual(evaluate("Brown hits a three-pointer","Brown hits a 3-pointer",["basket"],["basket"])["wordErrors"],0)
    def test_missed_and_false(self):
        r=evaluate("No goal","Goal",[],["goal"])
        self.assertEqual(r["wordErrors"],1);self.assertEqual(r["unexpectedKinds"],["goal"]);self.assertFalse(r["exactEventSet"])
        r=evaluate("He scores","He sores",["goal"],[])
        self.assertEqual(r["missingKinds"],["goal"]);self.assertFalse(r["exactEventSet"])
    def test_negatives_do_not_inflate_recall(self):
        rows=[]
        for text,kinds,actual,detected,kind in [
            ("Touchdown Denver",["touchdown"],"",[],"speech"),
            ("No goal",[],"No goal",[],"speech"),
            ("",[],"He scores",["goal"],"noise")]:
            rows.append(dict(expectedKinds=kinds,actual=actual,fixtureType=kind,
                             durationSeconds=2,inferenceSeconds=.2,unexpectedRosterNames=[],
                             **evaluate(text,actual,kinds,detected)))
        r=summarize(rows)
        self.assertEqual(r["hintRecall"],0)
        self.assertEqual(r["exactPositiveCaseCount"],0)
        self.assertEqual(r["negativeCaseCount"],2)
        self.assertEqual(r["falseHintCaseCount"],1)
        self.assertEqual(r["nonSpeechTranscriptCaseCount"],1)
        self.assertEqual(r["wordErrorRate"],.5)
    def test_roster_is_only_an_ablation_variable(self):
        roster=[dict(id="x",name="Jaylen Brown")]
        baseline=decode_options("baseline","nba",roster)
        guarded=decode_options("guarded","nba",roster)
        context=decode_options("roster","nba",roster)
        self.assertFalse(baseline["vad_filter"])
        self.assertTrue(guarded["vad_filter"])
        self.assertNotIn("hotwords",guarded)
        self.assertIn("Jaylen Brown",context["hotwords"])
        self.assertEqual({k:v for k,v in context.items() if k not in ("initial_prompt","hotwords")},guarded)
    def test_no_predictions_are_not_perfect_precision(self):
        r=summarize([])
        self.assertIsNone(r["hintPrecision"])
        self.assertIsNone(r["hintRecall"])
        self.assertIsNone(r["wordErrorRate"])
if __name__=="__main__":unittest.main()
