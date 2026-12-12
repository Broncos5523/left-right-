"""Read-only correlation of timestamped audio hints and independent score evidence.

Caller must supply one game, session, period, score order and explicit common
clock. Recorded-frame consistency is distinct from authoritative verification.
No player identity is inferred from ASR text. No production trigger is emitted.
"""
from dataclasses import dataclass
from math import isfinite

from broadcast_event_match import ScoreObservation, Play, match_score, valid_transition


@dataclass(frozen=True)
class AudioEvidence:
    event_id: str
    session: str
    league: str
    period: int
    kind: str
    start_s: float
    end_s: float
    quality_passed: bool
    timestamp_precision: str = "word-span"


DELTAS = {
    "nba": {"basket": {1, 2, 3}}, "wnba": {"basket": {1, 2, 3}}, "cbb": {"basket": {1, 2, 3}},
    "nfl": {"touchdown": {6}, "field_goal": {3}}, "cfb": {"touchdown": {6}, "field_goal": {3}},
    "nhl": {"goal": {1}}, "mlb": {"home_run": {1, 2, 3, 4}},
}
PROVIDER_KINDS = {
    "basket": {"basket", "three-pointer", "two-pointer", "free-throw", "layup", "dunk", "jumper"},
    "touchdown": {"touchdown"}, "field_goal": {"field_goal", "field-goal"},
    "goal": {"goal"}, "home_run": {"home_run", "home-run"},
}


def correlate(audio, score, *, score_session, common_clock=False, plays=None, max_gap=5):
    base = {"takeoverAuthorized": False, "requiresEventVerification": True, "playerId": None}
    if not isinstance(audio, AudioEvidence) or not isinstance(score, ScoreObservation):
        return {**base, "status": "ineligible", "reason": "normalized evidence required"}
    if (common_clock is not True or not audio.event_id or not audio.session
            or audio.session != score_session or audio.event_id != score.event_id or audio.league != score.league
            or type(audio.period) is not int or type(score.period) is not int or audio.period != score.period or audio.period < 1
            or audio.timestamp_precision != "word-span" or type(audio.quality_passed) is not bool):
        return {**base, "status": "ineligible", "reason": "game/session/period/clock mismatch or imprecise audio time"}
    times = (audio.start_s, audio.end_s, score.first_seen_s, score.confirmed_s, max_gap)
    if (any(type(x) not in (int, float) or not isfinite(x) for x in times)
            or not 0 <= audio.start_s < audio.end_s or score.confirmed_s < score.first_seen_s
            or not 0 < max_gap <= 10):
        return {**base, "status": "ineligible", "reason": "invalid evidence time"}
    try:
        valid = valid_transition(score.before, score.after)
        delta = max(score.after[i] - score.before[i] for i in range(2))
    except (TypeError, ValueError, IndexError):
        valid = False
        delta = None
    if not valid or delta not in DELTAS.get(audio.league, {}).get(audio.kind, set()):
        return {**base, "status": "inconsistent", "reason": "event kind does not fit score transition"}
    if score.confirmed_s < audio.start_s - max_gap or score.first_seen_s > audio.end_s + max_gap:
        return {**base, "status": "unmatched", "reason": "evidence outside bounded time gap"}
    evidence = {**base, "eventId": audio.event_id, "session": audio.session, "league": audio.league,
                "period": audio.period, "kind": audio.kind, "before": list(score.before), "after": list(score.after),
                "audioEndToScoreConfirmedSeconds": round(score.confirmed_s - audio.end_s, 3),
                "audioQualityPassed": audio.quality_passed}
    if score.live is False:
        return {**evidence, "status": "recorded-evidence-consistent", "authoritativePlayVerified": False,
                "note": "Recorded audio and score agree. This does not verify a live event or scorer."}
    if score.live is not True:
        return {**base, "status": "ineligible", "reason": "explicit live/recorded state required"}
    if not isinstance(plays, list) or not plays:
        return {**evidence, "status": "awaiting-authoritative-play", "authoritativePlayVerified": False}
    if len(plays) > 10000 or any(not isinstance(p, Play) for p in plays):
        return {**base, "status": "ineligible", "reason": "bounded normalized provider plays required"}
    try:
        matched = match_score(score, plays, clock_aligned=True)
    except (TypeError, ValueError, AttributeError):
        return {**base, "status": "ineligible", "reason": "invalid normalized provider record"}
    if matched["status"] != "matched-in-lab":
        return {**evidence, "status": matched["status"], "authoritativePlayVerified": False}
    if matched["kind"] not in PROVIDER_KINDS.get(audio.kind, set()):
        return {**evidence, "status": "provider-kind-conflict", "authoritativePlayVerified": False}
    return {**evidence, "status": "corroborated-in-lab" if audio.quality_passed else "audio-quality-withheld",
            "authoritativePlayVerified": True, "playId": matched["playId"], "playerId": matched["playerId"],
            "note": "Player identity, if present, is from the normalized provider play only. No television trigger authorized."}
