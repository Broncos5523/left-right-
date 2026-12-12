"""Stateful, read-only rehearsal of a verified live scoring-event handoff.

All timestamps must already use one observed local monotonic clock. This module
does not convert media time, provider wallclock or game clocks into that clock.
It neither captures broadcasts nor sends television/Firebase messages.
"""
from math import isfinite

from broadcast_audio_score_match import AudioEvidence, correlate
from broadcast_event_match import LEAGUES, Play, ScoreObservation, valid_transition


def _time(value):
    return type(value) in (int, float) and isfinite(value) and value >= 0


def _identity(value):
    return isinstance(value, str) and 0 < len(value) <= 200 and value.strip() == value


class TimingHandoff:
    """At most one shadow action per provider play, including after reconnects.

    The event ledger lasts for this object's entire game. New connections must
    explicitly begin a new session; they do not clear already rehearsed plays.
    Ledger exhaustion stops new actions rather than evicting duplicate history.
    """

    def __init__(self, event_id, league, *, max_event_age_s=6, max_delivery_lag_s=2):
        if not _identity(event_id) or league not in LEAGUES:
            raise ValueError("one explicit game and supported league required")
        if (not _time(max_event_age_s) or not 1 <= max_event_age_s <= 15
                or not _time(max_delivery_lag_s) or not 0 <= max_delivery_lag_s <= 5):
            raise ValueError("bounded event and delivery expiry limits required")
        self.event_id = event_id
        self.league = league
        self.max_event_age_s = max_event_age_s
        self.max_delivery_lag_s = max_delivery_lag_s
        self.session = None
        self.clock_id = None
        self.started_s = None
        self.last_now_s = None
        self.used_sessions = set()
        self.ledger = {}
        self.provider_signatures = {}
        self.conflicted_plays = set()
        self.provider_receipts = {}
        self.first_ready = {}

    def begin_session(self, session, *, clock_id, started_s):
        if (not _identity(session) or not _identity(clock_id) or not _time(started_s)
                or session in self.used_sessions or len(self.used_sessions) >= 100):
            raise ValueError("a fresh bounded session and observed monotonic start required")
        if self.clock_id is not None and (clock_id != self.clock_id or started_s < self.last_now_s):
            raise ValueError("reconnect must keep the clock and advance its observed time")
        self.session = session
        self.clock_id = clock_id
        self.started_s = self.last_now_s = started_s
        self.used_sessions.add(session)
        self.provider_receipts.clear()
        self.first_ready.clear()

    @staticmethod
    def _result(status, **extra):
        return {"status": status, "wouldEmit": False, "shadowOnly": True,
                "takeoverAuthorized": False, "productionWrite": False, **extra}

    def invalidate_provider_plays(self, play_ids, *, event_id, session, clock_id):
        """Apply explicit provider correction notices before considering actions."""
        if (self.session is None or event_id != self.event_id or session != self.session or clock_id != self.clock_id
                or not isinstance(play_ids, list) or len(play_ids) > 1000
                or any(not _identity(pid) for pid in play_ids)):
            raise ValueError("bounded current-game/session provider correction IDs required")
        if len(self.conflicted_plays | set(play_ids)) > 1000:
            raise ValueError("provider conflict ledger limit")
        self.conflicted_plays.update(play_ids)

    def consider(self, audio, score, plays, *, session, clock_id, audio_available_s,
                 now_s, common_clock=False):
        """Evaluate current evidence without queueing or authorizing a TV event.

        audio_available_s is when the eligible decode actually completed, never
        the estimated word end. Provider arrival_s is when this session observed
        that record, not an upstream timestamp. now_s is the dispatch check time.
        """
        fail = self._result
        if (self.session is None or session != self.session or clock_id != self.clock_id
                or common_clock is not True):
            return fail("ineligible", reason="explicit current session and common clock required")
        if (not _time(now_s) or not _time(audio_available_s) or now_s < self.last_now_s
                or not self.started_s <= audio_available_s <= now_s):
            return fail("ineligible", reason="invalid, future or regressing observation time")
        self.last_now_s = now_s
        if not isinstance(audio, AudioEvidence) or not isinstance(score, ScoreObservation):
            return fail("ineligible", reason="normalized independent audio and score required")
        if score.live is not True:
            return fail("recorded-evidence-withheld", reason="recordings cannot enter a live timing rehearsal")
        if (audio.event_id != self.event_id or score.event_id != self.event_id
                or audio.league != self.league or score.league != self.league or audio.session != session):
            return fail("ineligible", reason="game, league or capture session mismatch")
        try:
            score_valid = valid_transition(score.before, score.after)
        except (TypeError, ValueError, IndexError):
            score_valid = False
        if not score_valid:
            return fail("ineligible", reason="normalized increasing score transition required")
        if (not all(_time(t) for t in (audio.start_s, audio.end_s, score.first_seen_s, score.confirmed_s))
                or not self.started_s <= audio.start_s < audio.end_s <= audio_available_s
                or not self.started_s <= score.first_seen_s <= score.confirmed_s <= now_s):
            return fail("ineligible", reason="evidence predates capture, arrives in the future or mixes timebases")
        if (not isinstance(plays, list) or len(plays) > 10000
                or any(not isinstance(p, Play) for p in plays)):
            return fail("ineligible", reason="bounded normalized provider records required")
        # Check every current-game record, including corrections that no longer
        # match the originally rehearsed before/after score.
        current = [p for p in plays if p.event_id == self.event_id and p.league == self.league]
        for p in current:
            try:
                valid = (_identity(p.play_id) and _identity(p.kind)
                         and isinstance(p.player_id, str) and len(p.player_id) <= 200
                         and type(p.period) is int and p.period > 0
                         and _time(p.arrival_s) and self.started_s <= p.arrival_s <= now_s
                         and valid_transition(p.before, p.after))
            except (TypeError, ValueError, IndexError):
                valid = False
            if not valid:
                return fail("ineligible", reason="provider receipt time and normalized scoring identity required")
        for p in current:
            signature = (p.period, tuple(p.before), tuple(p.after), p.kind, p.player_id)
            if p.play_id in self.provider_signatures and self.provider_signatures[p.play_id] != signature:
                self.conflicted_plays.add(p.play_id)
            if p.play_id not in self.provider_signatures:
                if len(self.provider_signatures) >= 1000:
                    return fail("capacity-withheld", reason="provider identity ledger is full")
                self.provider_signatures[p.play_id] = signature
            self.provider_receipts[p.play_id] = min(self.provider_receipts.get(p.play_id, p.arrival_s), p.arrival_s)
        if any(p.play_id in self.conflicted_plays and (tuple(p.before), tuple(p.after)) ==
               (tuple(score.before), tuple(score.after)) for p in current):
            return fail("provider-conflict-withheld", reason="provider play identity changed")
        matched = correlate(audio, score, score_session=session, common_clock=True, plays=current)
        if matched["status"] != "corroborated-in-lab":
            return fail(matched["status"], reason=matched.get("reason", "all evidence checks must pass"))
        pid = matched["playId"]
        if pid in self.conflicted_plays:
            return fail("provider-conflict-withheld", reason="provider play identity changed")
        if pid in self.ledger:
            return fail("duplicate-withheld", playId=pid, actionKey=self.ledger[pid]["actionKey"])
        if not matched["playerId"]:
            return fail("scorer-withheld", reason="provider scorer ID required for player graphic")
        if len(self.ledger) >= 500:
            return fail("capacity-withheld", reason="game handoff ledger is full")
        # The earliest retained local receipt for a repeated identical record
        # prevents a new poll from making an old event appear newly ready.
        provider_arrival_s = self.provider_receipts[pid]
        ready_s = max(audio_available_s, score.confirmed_s, provider_arrival_s)
        ready_s = self.first_ready[pid] = min(self.first_ready.get(pid, ready_s), ready_s)
        deadline_s = audio.end_s + self.max_event_age_s
        age = now_s - audio.end_s
        delivery_lag = now_s - ready_s
        if age > self.max_event_age_s or delivery_lag > self.max_delivery_lag_s:
            return fail("stale-evidence-withheld", playId=pid, eventAgeSeconds=round(age, 3),
                        readyToCheckSeconds=round(delivery_lag, 3))
        action = {"actionKey": f"{self.league}:{self.event_id}:{pid}", "eventId": self.event_id,
                  "playId": pid, "league": self.league, "session": session, "kind": audio.kind,
                  "playerId": matched["playerId"], "period": score.period,
                  "before": list(score.before), "after": list(score.after),
                  "readyAtMonotonicSeconds": ready_s, "expiresAtMonotonicSeconds": deadline_s,
                  "checkedAtMonotonicSeconds": now_s, "eventAgeSeconds": round(age, 3),
                  "audioAvailableAtMonotonicSeconds": audio_available_s,
                  "scoreConfirmedAtMonotonicSeconds": score.confirmed_s,
                  "providerObservedAtMonotonicSeconds": provider_arrival_s}
        self.ledger[pid] = action
        return fail("shadow-ready", wouldEmit=True, action=action)
