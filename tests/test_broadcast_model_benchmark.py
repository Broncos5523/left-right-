import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools"))
from broadcast_model_benchmark import evaluate
class BenchmarkTests(unittest.TestCase):
    def test_exact(self):
        self.assertEqual(evaluate("Brown hits a three-pointer","Brown hits a 3-pointer",["basket"],["basket"])["wordErrors"],0)
    def test_missed_and_false(self):
        r=evaluate("No goal","Goal",[],["goal"])
        self.assertEqual(r["wordErrors"],1);self.assertEqual(r["unexpectedKinds"],["goal"]);self.assertFalse(r["exactEventSet"])
        r=evaluate("He scores","He sores",["goal"],[])
        self.assertEqual(r["missingKinds"],["goal"]);self.assertFalse(r["exactEventSet"])
if __name__=="__main__":unittest.main()
