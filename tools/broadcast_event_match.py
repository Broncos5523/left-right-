"""Read-only broadcast / authoritative play matching. Never emits a takeover.
Both sources must be normalized to the same game, score order and timebase.
arrival_s is the observed local timestamp, not the provider's game clock.
"""
from dataclasses import dataclass
from math import isfinite
LEAGUES=frozenset(("nba","wnba","cbb","nfl","cfb","nhl","mlb"))
@dataclass(frozen=True)
class Play:
    event_id: str
    play_id: str
    league: str
    period: int
    before: tuple
    after: tuple
    arrival_s: float
    kind: str
    player_id: str=""
@dataclass(frozen=True)
class ScoreObservation:
    event_id: str
    league: str
    period: int
    before: tuple
    after: tuple
    first_seen_s: float
    confirmed_s: float
    live: bool=True
def valid_transition(before,after):
    if any(len(x)!=2 or any(type(n)!=int or not 0<=n<=300 for n in x) for x in (before,after)):return False
    d=[after[i]-before[i] for i in range(2)]
    return min(d)==0 and max(d)>0
def match_score(o,plays,*,clock_aligned=False,max_gap=45):
    if (not clock_aligned or not o.live or not o.event_id or o.league not in LEAGUES or
        type(o.period)!=int or o.period<1 or not valid_transition(o.before,o.after) or
        not all(map(isfinite,(o.first_seen_s,o.confirmed_s,max_gap))) or
        o.confirmed_s<o.first_seen_s or max_gap<=0):
        return {"status":"ineligible"}
    candidates={}
    for p in plays:
        if (p.event_id!=o.event_id or p.league!=o.league or p.period!=o.period or
            not p.play_id or p.before!=o.before or p.after!=o.after or
            not isfinite(p.arrival_s) or abs(p.arrival_s-o.confirmed_s)>max_gap):continue
        old=candidates.get(p.play_id)
        if old and (old.kind,old.player_id)!=(p.kind,p.player_id):
            return {"status":"conflicting-provider-record"}
        if not old or p.arrival_s<old.arrival_s:candidates[p.play_id]=p
    if len(candidates)!=1:return {"status":"ambiguous" if candidates else "unmatched","candidateCount":len(candidates)}
    p=next(iter(candidates.values()))
    return {"status":"matched-in-lab","eventId":p.event_id,"playId":p.play_id,
            "kind":p.kind,"playerId":p.player_id or None,
            "providerMinusBroadcastFirstSeenSeconds":round(p.arrival_s-o.first_seen_s,3),
            "providerMinusBroadcastConfirmedSeconds":round(p.arrival_s-o.confirmed_s,3),
            "takeoverAuthorized":False}
