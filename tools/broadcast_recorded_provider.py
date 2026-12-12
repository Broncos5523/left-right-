"""Verify an archived NBA play without inventing provider arrival timestamps.

Consumes an already fetched full ESPN summary. Game, score order, period and
game-clock bounds must be supplied from independent recording evidence.
Scorer identity requires both a participating athlete ID and a unique exact
made-shot name prefix in the provider's text, cross-checked with its box score.
There is no ASR-name matching, network request or television trigger here.
"""
import math
import re

from broadcast_event_match import ScoreObservation, valid_transition
from broadcast_nba_summary import SummaryError, parse_nba_summary



def _verify_recorded_basket(summary, score, *, away_team_id, home_team_id, clock_before_s, clock_after_s):
    base = {"takeoverAuthorized": False, "livePlayVerified": False, "recordedPlayVerified": False,
            "liveArrivalMeasured": False, "playerId": None, "playerName": None}
    def fail(status, reason):
        return {**base, "status": status, "reason": reason}
    if (not isinstance(summary, dict) or not isinstance(score, ScoreObservation) or score.live is not False
            or score.league != "nba" or not re.fullmatch(r"\d{5,15}", str(score.event_id))
            or type(score.period) is not int or score.period < 1):
        return fail("ineligible", "explicit recorded NBA score evidence required")
    clock_limit = 720 if score.period <= 4 else 300
    if (any(type(v) not in (int, float) or not math.isfinite(v) for v in (clock_before_s, clock_after_s))
            or not 0 <= clock_after_s <= clock_before_s <= clock_limit):
        return fail("ineligible", "bounded countdown game-clock interval required")
    try:
        if not valid_transition(score.before, score.after):
            return fail("ineligible", "one positive score transition required")
        delta = max(score.after[i] - score.before[i] for i in range(2))
    except (TypeError, ValueError, IndexError):
        return fail("ineligible", "invalid score transition")
    if delta not in (1, 2, 3):
        return fail("ineligible", "single basketball scoring play required")
    try:
        parsed = parse_nba_summary(summary, score.event_id, away_team_id=away_team_id, home_team_id=home_team_id)
    except SummaryError as exc:
        return fail(exc.status, str(exc))
    candidates = [p for p in parsed["records"].values() if p["period"] == score.period
                  and p["before"] == tuple(score.before) and p["after"] == tuple(score.after)
                  and clock_after_s <= p["clockSeconds"] <= clock_before_s]
    if len(candidates) != 1:
        return fail("ambiguous" if candidates else "unmatched", "unique exact score transition and clock match required")
    play = candidates[0]
    if not play["playerId"]:
        return fail("scorer-unverified", "unique participating scorer name and athlete ID required")
    return {**base, "status":"recorded-provider-match", "recordedPlayVerified":True,
            "eventId":score.event_id, "playId":play["playId"], "period":score.period,
            "clock":play["clock"], "before":list(score.before), "after":list(score.after),
            "kind":play["kind"], "teamId":play["teamId"], "playerId":play["playerId"],
            "playerName":play["playerName"], "description":play["description"],
            "sourceUrl":"https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event="+score.event_id,
            "note":"Archived provider identity verified against recording state. Provider wallclock is not an observed arrival time; no live latency or TV trigger verified."}


def verify_recorded_basket(summary, score, *, away_team_id, home_team_id, clock_before_s, clock_after_s):
    try:
        return _verify_recorded_basket(summary, score, away_team_id=away_team_id, home_team_id=home_team_id,
                                       clock_before_s=clock_before_s, clock_after_s=clock_after_s)
    except (TypeError, ValueError, KeyError, IndexError, AttributeError):
        return {"status":"provider-data-incomplete", "reason":"malformed provider structure",
                "takeoverAuthorized":False, "livePlayVerified":False, "recordedPlayVerified":False,
                "liveArrivalMeasured":False, "playerId":None, "playerName":None}


def corroborate_recorded_audio(summary, audio, score, *, score_session, common_clock=False,
                              away_team_id, home_team_id, clock_before_s, clock_after_s):
    """Join recorded audio/score timing with an independently retrieved play identity."""
    from broadcast_audio_score_match import correlate
    base = {"takeoverAuthorized":False, "livePlayVerified":False, "liveArrivalMeasured":False,
            "requiresLiveValidation":True, "recordedPlayVerified":False, "playerId":None, "playerName":None}
    if not isinstance(score, ScoreObservation) or score.live is not False:
        return {**base, "status":"ineligible", "reason":"recorded evidence only"}
    aligned = correlate(audio, score, score_session=score_session, common_clock=common_clock)
    if aligned["status"] != "recorded-evidence-consistent":
        return {**base, "status":aligned["status"], "reason":aligned.get("reason", "recorded audio and score disagree")}
    verified = verify_recorded_basket(summary, score, away_team_id=away_team_id, home_team_id=home_team_id,
                                     clock_before_s=clock_before_s, clock_after_s=clock_after_s)
    if not verified["recordedPlayVerified"]:
        return {**base, "status":verified["status"], "reason":verified.get("reason"),
                "audioQualityPassed":audio.quality_passed}
    return {**verified, "status":"recorded-play-corroborated" if audio.quality_passed else "audio-quality-withheld",
            "audioQualityPassed":audio.quality_passed, "sourceSession":audio.session,
            "audioStartSeconds":audio.start_s, "audioEndSeconds":audio.end_s,
            "audioEndToScoreConfirmedSeconds":aligned["audioEndToScoreConfirmedSeconds"],
            "requiresLiveValidation":True, "playerIdentitySource":"provider play text, participant IDs and game boxscore",
            "speechNameUsedForIdentity":False}
