"""Conservative broadcast-score observation gate. No live writes or takeover triggers.
Recognition adapters must supply independently read scores and calibrated confidence.
A stable scoreboard change is timing evidence, not a player or play identification.
"""
from dataclasses import dataclass
from math import isfinite
@dataclass(frozen=True)
class Observation:
    timestamp: float
    away: int
    home: int
    confidence: float
    graphic_valid: bool
    live: bool
    period: int
class ScoreGate:
    MAX_DELTA={"nba":3,"wnba":3,"cbb":3,"nhl":1,"mlb":4,"nfl":6,"cfb":6}
    def __init__(self,league,min_confidence=.85,min_frames=3,min_span=.5,max_gap=1.5):
        if league not in self.MAX_DELTA:raise ValueError("unsupported league")
        self.league=league
        self.min_confidence=min_confidence;self.min_frames=min_frames
        self.min_span=min_span;self.max_gap=max_gap
        self.baseline=None;self.pending=None;self.last_time=None;self.last_period=None
    def reset(self):
        self.baseline=None;self.pending=None;self.last_time=None;self.last_period=None
    def observe(self,o):
        if not isfinite(o.timestamp):return None
        if self.last_time is not None and o.timestamp<=self.last_time:return None
        gap=self.last_time is not None and o.timestamp-self.last_time>self.max_gap
        self.last_time=o.timestamp
        if gap:self.baseline=None;self.pending=None
        if (not o.graphic_valid or not o.live or not isfinite(o.confidence)
            or o.confidence<self.min_confidence or type(o.period)!=int or o.period<1
            or any(type(n)!=int or not 0<=n<=300 for n in (o.away,o.home))):
            self.pending=None
            # Loss of reliable live identity invalidates the previous baseline.
            self.baseline=None;self.last_period=None
            return None
        if self.last_period is not None and o.period!=self.last_period:
            self.pending=None;self.baseline=None
        self.last_period=o.period
        score=(o.away,o.home)
        if score==self.baseline:self.pending=None;return None
        if self.pending is None or self.pending[0]!=score:
            self.pending=(score,o.timestamp,1);return None
        _,start,count=self.pending
        self.pending=(score,start,count+1)
        if count+1<self.min_frames or o.timestamp-start<self.min_span:return None
        prior=self.baseline;self.baseline=score;self.pending=None
        if prior is None:return None
        da,dh=(score[i]-prior[i] for i in (0,1))
        delta=max(da,dh)
        if min(da,dh)!=0 or not 0<delta<=self.MAX_DELTA[self.league]:return None
        if self.league in ("nfl","cfb") and delta not in (1,2,3,6):return None
        return {"kind":"score-observation","league":self.league,"side":"away" if da else "home",
                "points":delta,"before":list(prior),"after":list(score),
                "firstSeen":start,"confirmedAt":o.timestamp,"period":o.period,
                "requiresEventVerification":True}
