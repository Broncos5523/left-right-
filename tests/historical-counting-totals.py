import importlib.util,json,pathlib,unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('counts',ROOT/'scripts/historical_counting.py');counts=importlib.util.module_from_spec(spec);spec.loader.exec_module(counts)
class CountingTests(unittest.TestCase):
    def test_average_is_never_a_total(self):
        self.assertEqual(counts.extract({'averages:avgPoints':'25.3','averages:fieldGoalPct':'46.7'}),{})
        self.assertEqual(counts.extract({'totals:points':'100','averages:avgPoints':'25.0'}),{'totalpoints':100})
    def test_missing_and_shooting_pairs(self):
        self.assertEqual(counts.combine([{'totalpoints':10},{'totalpoints':None}])['totalpoints'],None)
        self.assertEqual(counts.extract({'totals:fieldGoalsMade-fieldGoalsAttempted':'0-3'}),{'fgm':0,'fga':3})
        self.assertEqual(counts.extract({'totals:fieldGoalsMade-fieldGoalsAttempted':'4-3'}),{'fgm':None,'fga':None})
    def test_real_retired_wnba_and_college_careers(self):
        for league,pid,points,threes in [('wnba','585',10646,1447),('ncaab','32284',2635,414)]:
            p=json.loads((ROOT/'historical-data'/league/'players'/f'{pid[-2:]}.json').read_text())[pid]
            values=counts.combine([counts.extract(r['stats']) for r in p['seasons']])
            self.assertEqual(values['totalpoints'],points);self.assertEqual(values['fg3m'],threes)
if __name__=='__main__':unittest.main()
