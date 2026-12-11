import unittest
from datetime import datetime, timezone
from tools.realtime_engine import RealtimeJournal, LEAGUES, LEAD_MS

def summary(event,plays,state="in",scoring=None):
    return {"header":{"id":event,"competitions":[{"status":{"type":{"state":state}}}]},
            "plays":plays,"scoringPlays":scoring or []}
def play(pid,kind,**kwargs):
    return {"id":pid,"type":{"text":kind},"team":{"id":"1"},**kwargs}

class JournalTests(unittest.TestCase):
    def setUp(self):
        self.now=1796958000000
        self.j=RealtimeJournal(clock=lambda:self.now)
    def test_leagues(self):
        samples={"nfl":play("p","Pass Interception Return"),"cfb":play("p","Field Goal",scoringPlay=True),
                 "nba":play("p","Jump Shot",scoringPlay=True,scoreValue=2),
                 "cbb":play("p","Three Point Jumper",scoringPlay=True,scoreValue=3),
                 "wnba":play("p","Substitution"),"nhl":play("p","Goal",scoringPlay=True),
                 "mlb":play("p","Home Run",scoringPlay=True)}
        self.assertEqual(set(samples),LEAGUES)
        for i,(league,p) in enumerate(samples.items()):
            event=str(401900001+i)
            self.assertEqual(self.j.observe(league,event,summary(event,[])),[])
            cursor=self.j.read(league,event)["cursor"]
            events=self.j.observe(league,event,summary(event,[p]))
            self.assertEqual(len(events),1,league)
            self.assertEqual(events[0]["releaseAt"],self.now+LEAD_MS)
            self.assertEqual(events[0]["timestampBasis"],"first-observed")
            self.assertEqual(self.j.observe(league,event,summary(event,[p])),[])
            self.assertEqual(self.j.read(league,event)["events"],[])
            self.assertEqual(self.j.read(league,event,cursor)["events"],events)
    def test_clock_and_reconnect(self):
        e="401873109"
        self.j.observe("nfl",e,summary(e,[play("old","Interception")]))
        prior=self.j.observe("nfl",e,summary(e,[play("old","Interception"),play("seed","Interception")]))
        cursor=prior[0]["seq"]
        self.now+=2000
        ts=lambda t:datetime.fromtimestamp(t/1000,timezone.utc).isoformat()
        p=play("fresh","Pass Interception Return",wallclock=ts(self.now-1000),clock={"displayValue":"00:01"},period={"number":1})
        q=play("stale","Interception",wallclock=ts(self.now-60000))
        r=play("no","Interception",text="No play")
        out=self.j.observe("nfl",e,summary(e,[p,q,r]))
        self.assertEqual([x["playId"] for x in out],["fresh"])
        self.assertEqual(out[0]["providerAt"],self.now-1000)
        self.assertEqual(out[0]["timestampBasis"],"provider-wallclock")
        self.assertEqual(self.j.read("nfl",e,cursor)["events"],out)
        self.now+=11000
        self.assertEqual(self.j.read("nfl",e,cursor)["events"],[])
    def test_scoring_priority_and_final(self):
        e="401873109"
        self.j.observe("nfl",e,summary(e,[]))
        p=play("p","Interception Return Touchdown")
        out=self.j.observe("nfl",e,summary(e,[p],scoring=[p]))
        self.assertEqual(len(out),1)
        self.assertEqual(out[0]["kind"],"pick6")
        self.j.observe("nfl",e,summary(e,[p],state="post"))
        self.assertEqual(self.j.observe("nfl",e,summary(e,[play("later","Interception")],state="post")),[])
    def test_wrong_game(self):
        with self.assertRaises(ValueError):
            self.j.observe("nfl","401873109",summary("401000001",[]))

    def test_defensive_team_and_turnover_on_downs(self):
        e="401873109"
        d=summary(e,[])
        d["header"]["competitions"][0]["competitors"]=[{"team":{"id":"16"}},{"team":{"id":"17"}}]
        self.j.observe("nfl",e,d)
        d["drives"]={"previous":[{"id":"d1","team":{"id":"16"},"result":"Downs","plays":[play("downs","Incomplete Pass",start={"down":4})]}],"current":{"id":"d2","team":{"id":"17"},"plays":[play("int","Pass Interception Return",text="Pass intercepted by defender")]}}
        out=self.j.observe("nfl",e,d)
        self.assertEqual({x["playId"]:(x["kind"],x["teamId"]) for x in out},{"downs":("downs-candidate","17"),"int":("interception","16")})

if __name__=="__main__":
    unittest.main()
