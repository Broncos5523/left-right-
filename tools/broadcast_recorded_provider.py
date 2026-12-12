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


def _clock(value):
    match = re.fullmatch(r"(\d{1,2}):([0-5]\d(?:\.\d+)?)", str(value))
    return int(match[1]) * 60 + float(match[2]) if match else None


def _text(value):
    return " ".join(str(value).replace("’", "'").casefold().split())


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
    header = summary.get("header", {})
    competitions = header.get("competitions", [])
    if str(header.get("id")) != score.event_id or not isinstance(competitions, list) or len(competitions) != 1:
        return fail("game-mismatch", "summary must identify the exact game")
    competition = competitions[0]
    if str(competition.get("id")) != score.event_id or competition.get("playByPlaySource") != "full":
        return fail("provider-data-incomplete", "full ordered play-by-play required")
    competitors = competition.get("competitors", [])
    if not isinstance(competitors, list) or len(competitors) != 2:
        return fail("team-mismatch", "exact home and away mapping required")
    teams = {c.get("homeAway"): str(c.get("team", {}).get("id")) for c in competitors if isinstance(c, dict)}
    if (not isinstance(away_team_id, str) or not isinstance(home_team_id, str) or not away_team_id or not home_team_id
            or away_team_id == home_team_id or teams != {"away":away_team_id, "home":home_team_id}):
        return fail("team-mismatch", "recording and provider team roles disagree")
    raw_plays = summary.get("plays")
    if not isinstance(raw_plays, list) or not 2 <= len(raw_plays) <= 10000:
        return fail("provider-data-incomplete", "bounded full play list required")
    by_id = {}
    for p in raw_plays:
        if not isinstance(p, dict) or not str(p.get("id", "")).isdigit() or not str(p.get("id", "")).startswith(score.event_id):
            return fail("provider-data-incomplete", "unrecognized play identity")
        pid = str(p["id"])
        if pid in by_id and p != by_id[pid]:
            return fail("provider-record-conflict", "duplicate play ID has conflicting records")
        by_id[pid] = p
    try:
        ordered = sorted(by_id.values(), key=lambda p: int(p["sequenceNumber"]))
        sequences = [int(p["sequenceNumber"]) for p in ordered]
        if len(set(sequences)) != len(sequences):
            return fail("provider-record-conflict", "different play IDs share a sequence")
    except (KeyError, TypeError, ValueError):
        return fail("provider-data-incomplete", "ordered play sequence required")
    roster = {}
    for team in summary.get("boxscore", {}).get("players", []):
        tid = str(team.get("team", {}).get("id"))
        if tid not in (away_team_id, home_team_id):
            continue
        for group in team.get("statistics", []):
            for row in group.get("athletes", []):
                athlete = row.get("athlete", {})
                aid, name = str(athlete.get("id", "")), athlete.get("displayName")
                if not aid.isdigit() or not isinstance(name, str) or not name.strip():
                    continue
                record = (tid, name.strip())
                if aid in roster and roster[aid] != record:
                    return fail("provider-record-conflict", "athlete ID has conflicting roster identity")
                roster[aid] = record
    previous = None
    candidates = []
    for p in ordered:
        after = (p.get("awayScore"), p.get("homeScore"))
        if any(type(n) is not int or not 0 <= n <= 300 for n in after):
            return fail("provider-data-incomplete", "play score is not normalized")
        period = p.get("period", {}).get("number")
        if (previous == tuple(score.before) and after == tuple(score.after) and type(period) is int and period == score.period
                and p.get("scoringPlay") is True and type(p.get("scoreValue")) is int and p["scoreValue"] == delta):
            game_clock = _clock(p.get("clock", {}).get("displayValue"))
            side = 0 if score.after[0] > score.before[0] else 1
            scoring_team = (away_team_id, home_team_id)[side]
            if (game_clock is not None and clock_after_s <= game_clock <= clock_before_s
                    and str(p.get("team", {}).get("id")) == scoring_team):
                participants = {str(x.get("athlete", {}).get("id")) for x in p.get("participants", []) if isinstance(x, dict)}
                names = [(aid, name) for aid, (tid, name) in roster.items()
                         if aid in participants and tid == scoring_team and _text(p.get("text", "")).startswith(_text(name) + " makes ")]
                candidates.append((p, names))
        previous = after
    if len(candidates) != 1:
        return fail("ambiguous" if candidates else "unmatched", "unique exact score transition and clock match required")
    play, names = candidates[0]
    if len(names) != 1:
        return fail("scorer-unverified", "unique participating scorer name and athlete ID required")
    pid, name = names[0]
    return {**base, "status":"recorded-provider-match", "recordedPlayVerified":True,
            "eventId":score.event_id, "playId":str(play["id"]), "period":score.period,
            "clock":play["clock"]["displayValue"], "before":list(score.before), "after":list(score.after),
            "kind":{1:"free-throw",2:"two-pointer",3:"three-pointer"}[delta],
            "teamId":str(play["team"]["id"]), "playerId":pid, "playerName":name,
            "description":play["text"], "sourceUrl":"https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event="+score.event_id,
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
