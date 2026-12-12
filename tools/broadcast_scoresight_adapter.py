"""Read-only adapter for documented ScoreSight /game snapshots.
Never treats polling as independent OCR frames or OCR states as numeric confidence.
Session/game association and live status are externally asserted, not inferred.
"""
import math
PROFILES={"nba":{"basketball"},"wnba":{"basketball"},"cbb":{"basketball_halves","basketball"},"nfl":{"football"},"cfb":{"football"},"nhl":{"hockey"}}
STEPS={"nba":{1,2,3},"wnba":{1,2,3},"cbb":{1,2,3},"nfl":{1,2,3,6},"cfb":{1,2,3,6},"nhl":{1}}
def integer(v,lo=0,hi=300):return type(v) is int and lo<=v<=hi
def number(v):return type(v) in (float,int) and math.isfinite(v)
class ScoreSightAdapter:
    def __init__(self,league,event_id):
        if league not in PROFILES or not isinstance(event_id,str) or not event_id:raise ValueError("explicit supported league/game required; MLB not supported by upstream game profile")
        self.league=league;self.event_id=event_id;self.reset()
    def reset(self):
        self.session=None;self.last_id=None;self.last_at=None;self.last_observed=None
    def ingest(self,payload,*,session,observed_at,live_verified=False):
        # Require full /game snapshots, not /game?since, for restart detection.
        if (not live_verified or not isinstance(session,str) or not session or not number(observed_at)
            or not isinstance(payload,dict) or payload.get("sport") not in PROFILES[self.league]
            or not isinstance(payload.get("events"),list) or payload.get("final") is not False):
            self.reset();return []
        events=payload["events"]
        if any(not isinstance(e,dict) or not integer(e.get("id"),1,10**12) or not number(e.get("at")) for e in events):
            self.reset();return []
        ids=[e["id"] for e in events]
        if ids!=sorted(set(ids)) or any(b["at"]<a["at"] for a,b in zip(events,events[1:])):
            self.reset();return []
        if not events:self.reset();return []
        tail=events[-1]
        if (session!=self.session or self.last_id is None or self.last_id not in ids
            or observed_at<=self.last_observed or observed_at-self.last_observed>5
            or events[ids.index(self.last_id)]["at"]!=self.last_at):
            self.session=session;self.last_id=tail["id"];self.last_at=tail["at"];self.last_observed=observed_at;return []
        new=[e for e in events if e["id"]>self.last_id]
        # Don't call a backlog a live scoring observation. A gap re-baselines.
        prior=self.last_id
        self.last_id=tail["id"];self.last_at=tail["at"];self.last_observed=observed_at
        if any(e["id"]!=prior+i+1 for i,e in enumerate(new)):return []
        out=[]
        for e in new:
            if e.get("kind")!="score" or not 0<=observed_at-e["at"]<=5:continue
            side=e.get("team");delta=e.get("delta");away=e.get("away");home=e.get("home");period=e.get("period")
            if side not in ("home","away") or type(delta)!=int or delta not in STEPS[self.league] or not integer(away) or not integer(home) or not integer(period,1,100):continue
            after=(away,home);before=(away-delta,home) if side=="away" else (away,home-delta)
            if min(before)<0 or e.get("value")!=(away if side=="away" else home):continue
            out.append({"kind":"scoresight-score-hint","league":self.league,"eventId":self.event_id,
                        "sourceSession":session,"sourceEventId":e["id"],"sourceEventAt":e["at"],
                        "observedAt":observed_at,"period":period,"clock":e.get("clock"),
                        "before":list(before),"after":list(after),"points":delta,"side":side,
                        "requiresEventVerification":True,"takeoverAuthorized":False,
                        "timingNote":"source log creation and polling times; not first visible broadcast frame"})
        return out
