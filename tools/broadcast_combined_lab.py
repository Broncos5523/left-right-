"""Bounded, read-only single-game recognition experiment. No transport or production writes."""
from math import isfinite
from collections import defaultdict
from broadcast_score_gate import ScoreGate,Observation
from broadcast_scoresight_adapter import ScoreSightAdapter,PROFILES
from broadcast_whisperlive_adapter import TranscriptAdapter
from broadcast_caption_lab import caption_hints
from broadcast_event_match import Play,ScoreObservation,match_score
class BroadcastLab:
    def __init__(self,league,event_id,roster):
        self.league=league;self.event_id=event_id
        self.audio=TranscriptAdapter(league,event_id,roster)
        self.video=ScoreGate(league)
        self.sight=ScoreSightAdapter(league,event_id) if league in PROFILES else None
        self.scores=[];self.audio_hints=[];self.session=None
    def reset(self,session):
        if not isinstance(session,str) or not session:raise ValueError("session required")
        self.session=session;self.scores.clear();self.audio_hints.clear()
        self.video.reset();self.audio.reset()
        if self.sight:self.sight.reset()
    def _check(self,session):
        if not self.session or session!=self.session:raise ValueError("explicit matching session required")
    def _add(self,source,r,first,confirmed):
        o=ScoreObservation(self.event_id,self.league,r["period"],tuple(r["before"]),tuple(r["after"]),first,confirmed)
        if len(self.scores)>=500:raise ValueError("bounded lab observation limit")
        self.scores.append((source,o))
    def frame(self,o,*,session):
        self._check(session)
        if not isinstance(o,Observation):raise TypeError("calibrated independent frame observation required")
        r=self.video.observe(o)
        if r:self._add("independent-frame",r,r["firstSeen"],r["confirmedAt"])
    def scoresight(self,payload,*,session,observed_at,live_verified=False):
        self._check(session)
        if not self.sight:raise ValueError("ScoreSight game profile unavailable")
        for r in self.sight.ingest(payload,session=session,observed_at=observed_at,live_verified=live_verified):
            # Arrival is the poll time, never claim upstream event log time is the first frame.
            self._add("scoresight-poll",r,r["observedAt"],r["observedAt"])
    def speech(self,segments,*,session,observed_at,live_verified=False):
        self._check(session)
        r=self.audio.ingest(segments,session=session,observed_at=observed_at,live_verified=live_verified)
        self.audio_hints=(self.audio_hints+r)[-500:]
    def report(self,plays,*,clock_aligned=False,captions=""):
        if not self.session:raise ValueError("session required")
        if not isinstance(plays,list) or len(plays)>10000 or any(not isinstance(p,Play) for p in plays):
            raise ValueError("bounded normalized provider play list required")
        if not isinstance(captions,str) or len(captions)>2_000_000:raise ValueError("bounded caption text required")
        groups=defaultdict(list);unmatched=[]
        for source,o in self.scores:
            r=match_score(o,plays,clock_aligned=clock_aligned)
            if r["status"]!="matched-in-lab":
                unmatched.append({"source":source,"period":o.period,"after":list(o.after),"status":r["status"]})
                continue
            groups[r["playId"]].append((source,o,r))
        matched=[]
        for pid,rows in groups.items():
            # A provider play ID must not represent conflicting score transitions or identities.
            signatures={(o.period,o.before,o.after,r["kind"],r["playerId"]) for _,o,r in rows}
            if len(signatures)!=1:
                unmatched.append({"playId":pid,"status":"conflicting-matched-records"});continue
            # Do not imply audio/caption verification merely from temporal proximity.
            src={}
            for source,o,r in rows:
                if source not in src or o.confirmed_s<src[source][0].confirmed_s:src[source]=(o,r)
            _,first,r=rows[0]
            matched.append({"playId":pid,"kind":r["kind"],"playerId":r["playerId"],"period":first.period,
                "before":list(first.before),"after":list(first.after),
                "sources":[{"source":name,"observedAt":o.confirmed_s,
                    "providerMinusObservedSeconds":m["providerMinusBroadcastConfirmedSeconds"]} for name,(o,m) in sorted(src.items())],
                "takeoverAuthorized":False})
        return {"eventId":self.event_id,"league":self.league,"session":self.session,
                "scoreObservations":len(self.scores),"uniqueMatchedPlays":len(matched),
                "matched":matched,"unmatched":unmatched,"unverifiedAudioHints":len(self.audio_hints),
                "offlineCaptionHints":len(caption_hints(captions,self.league)),
                "takeoverAuthorized":False,
                "note":"Audio and offline captions remain separate unverified counts. Fixture results do not establish live accuracy or latency."}
