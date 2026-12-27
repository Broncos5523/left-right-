import importlib.util,pathlib,unittest
spec=importlib.util.spec_from_file_location('model',pathlib.Path(__file__).parents[1]/'scripts/build_nfl_matchup.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class ModelTests(unittest.TestCase):
    def row(self,**kw):
        r=dict(game_id='g',play_id='1',posteam='BUF',defteam='DEN',season_type='REG',game_date='2026-12-20',play_type='pass',epa='1',success='1',qb_dropback='1',sack='0',pass_location='left',pass_length='deep',yards_gained='22',down='3',ydstogo='8',first_down='1',yardline_100='15',fixed_drive='1',touchdown='1',td_team='BUF');r.update(kw);return r
    def test_excludes_future_spikes_kneels_and_duplicates(self):
        rows=[self.row(),self.row(),self.row(play_id='2',qb_spike='1'),self.row(play_id='3',qb_kneel='1'),self.row(play_id='4',game_date='2026-12-28')]
        d=m.build(rows,[],2026,'2026-12-27');a=d['teams']['BUF']['offense'];self.assertEqual(a['n'],1);self.assertEqual(a['epa'],1);self.assertEqual(a['redZone'],1);self.assertEqual(a['thirdLong'],1)
    def test_missing_charting_is_not_zero(self):
        a=m.summarize([self.row()],{});self.assertIsNone(a['fiveRate']);self.assertIsNone(a['epaVsFive']);self.assertEqual(a['sackRate'],0)
    def test_rusher_split_not_pressure(self):
        a=m.summarize([self.row()],{('g','1'):{'n_pass_rushers':'5'}});self.assertEqual(a['fiveRate'],1);self.assertEqual(a['epaVsFive'],1)
    def test_defense_and_offense_match(self):
        d=m.build([self.row(),self.row(play_id='2',posteam='DEN',defteam='BUF',epa='-1',success='0')],[],2026,'2026-12-27');self.assertEqual(d['teams']['BUF']['defense']['epa'],-1);self.assertEqual(d['teams']['DEN']['defense']['epa'],1)
if __name__=='__main__':unittest.main()
