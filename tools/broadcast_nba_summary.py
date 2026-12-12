"""Pure NBA summary normalization shared by recorded and live-read adapters.

This module supplies provider identity only. It does not establish live capture,
independent score observations, source arrival times or trigger authorization.
"""
import hashlib
import json
import re

from broadcast_event_match import valid_transition


class SummaryError(ValueError):
    def __init__(self, status, reason):
        super().__init__(reason)
        self.status = status


def clock_seconds(value):
    match = re.fullmatch(r"(\d{1,2}):([0-5]\d(?:\.\d+)?)", str(value))
    return int(match[1]) * 60 + float(match[2]) if match else None


def _text(value):
    return " ".join(str(value).replace("’", "'").casefold().split())


def check_game(summary, event_id, away_team_id, home_team_id):
    try:
        header = summary.get("header", {})
        competitions = header.get("competitions", [])
        if (not isinstance(event_id, str) or not re.fullmatch(r"\d{5,15}", event_id)
                or str(header.get("id")) != event_id or len(competitions) != 1
                or str(competitions[0].get("id")) != event_id):
            raise SummaryError("game-mismatch", "summary must identify the exact game")
        competition = competitions[0]
        competitors = competition.get("competitors", [])
        teams = {c.get("homeAway"): str(c.get("team", {}).get("id")) for c in competitors}
        if (len(competitors) != 2 or not isinstance(away_team_id, str) or not away_team_id
                or not isinstance(home_team_id, str) or not home_team_id or away_team_id == home_team_id
                or teams != {"away": away_team_id, "home": home_team_id}):
            raise SummaryError("team-mismatch", "provider and pinned home/away roles disagree")
        return competition
    except (TypeError, KeyError, AttributeError, IndexError):
        raise SummaryError("provider-data-incomplete", "malformed game identity") from None


def _parse(summary, event_id, away_team_id, home_team_id):
    competition = check_game(summary, event_id, away_team_id, home_team_id)
    if competition.get("playByPlaySource") != "full":
        raise SummaryError("provider-data-incomplete", "full ordered play-by-play required")
    raw = summary.get("plays")
    if not isinstance(raw, list) or not 2 <= len(raw) <= 10000:
        raise SummaryError("provider-data-incomplete", "bounded full play list required")
    by_id = {}
    for p in raw:
        if (not isinstance(p, dict) or not str(p.get("id", "")).isdigit()
                or not str(p.get("id", "")).startswith(event_id)):
            raise SummaryError("provider-data-incomplete", "unrecognized play identity")
        pid = str(p["id"])
        if pid in by_id and p != by_id[pid]:
            raise SummaryError("provider-record-conflict", "duplicate play ID has conflicting records")
        by_id[pid] = p
    if any(not re.fullmatch(r"\d+", str(p.get("sequenceNumber", ""))) for p in by_id.values()):
        raise SummaryError("provider-data-incomplete", "ordered play sequence required")
    ordered = sorted(by_id.values(), key=lambda p: int(p["sequenceNumber"]))
    if len({int(p["sequenceNumber"]) for p in ordered}) != len(ordered):
        raise SummaryError("provider-record-conflict", "different play IDs share a sequence")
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
                identity = (tid, name.strip())
                if aid in roster and roster[aid] != identity:
                    raise SummaryError("provider-record-conflict", "athlete ID has conflicting roster identity")
                roster[aid] = identity
    records, signatures, sequences = {}, {}, {}
    previous = None
    # Ignore upstream wallclock and coordinates in correction identity. Neither
    # measures local receipt, and coordinate enrichment does not change a scorer.
    signature_fields = ("sequenceNumber", "awayScore", "homeScore", "period", "clock", "scoringPlay",
                        "scoreValue", "team", "participants", "text")
    for p in ordered:
        pid = str(p["id"])
        after = (p.get("awayScore"), p.get("homeScore"))
        if any(type(n) is not int or not 0 <= n <= 300 for n in after):
            raise SummaryError("provider-data-incomplete", "play score is not normalized")
        signatures[pid] = hashlib.sha256(json.dumps({k:p.get(k) for k in signature_fields},
                                                  sort_keys=True, separators=(",", ":")).encode()).hexdigest()
        sequences[pid] = int(p["sequenceNumber"])
        period = p.get("period", {}).get("number")
        clock = clock_seconds(p.get("clock", {}).get("displayValue"))
        if (previous is not None and valid_transition(previous, after) and p.get("scoringPlay") is True
                and type(p.get("scoreValue")) is int and p["scoreValue"] in (1, 2, 3)
                and max(after[i]-previous[i] for i in (0, 1)) == p["scoreValue"]
                and type(period) is int and period > 0 and clock is not None
                and 0 <= clock <= (720 if period <= 4 else 300)):
            scoring_team = (away_team_id, home_team_id)[0 if after[0] > previous[0] else 1]
            if str(p.get("team", {}).get("id")) == scoring_team:
                participants = {str(x.get("athlete", {}).get("id")) for x in p.get("participants", []) if isinstance(x, dict)}
                names = [(aid, name) for aid, (tid, name) in roster.items() if aid in participants
                         and tid == scoring_team and _text(p.get("text", "")).startswith(_text(name) + " makes ")]
                records[pid] = {"playId":pid, "sequence":sequences[pid], "period":period,
                                "clockSeconds":clock, "clock":p["clock"]["displayValue"],
                                "before":previous, "after":after, "teamId":scoring_team,
                                "kind":{1:"free-throw", 2:"two-pointer", 3:"three-pointer"}[p["scoreValue"]],
                                "playerId":names[0][0] if len(names) == 1 else None,
                                "playerName":names[0][1] if len(names) == 1 else None,
                                "description":p.get("text", "")}
                signatures[pid] = hashlib.sha256(json.dumps([signatures[pid], records[pid]["playerId"],
                                                            records[pid]["playerName"]]).encode()).hexdigest()
        previous = after
    return {"competition":competition, "records":records, "signatures":signatures,
            "sequences":sequences, "maxSequence":max(sequences.values()), "playCount":len(ordered),
            "scoringPlayIds":{str(p["id"]) for p in ordered if p.get("scoringPlay") is True}}


def parse_nba_summary(summary, event_id, *, away_team_id, home_team_id):
    try:
        return _parse(summary, event_id, away_team_id, home_team_id)
    except (TypeError, KeyError, AttributeError, IndexError):
        raise SummaryError("provider-data-incomplete", "malformed provider structure") from None
