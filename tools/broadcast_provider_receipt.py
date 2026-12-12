"""Bounded read-only ESPN NBA receipt observer. No broadcast or TV connection."""
import argparse
import json
import re
import time
import urllib.request
from dataclasses import asdict
from http.client import HTTPException
from math import isfinite
from pathlib import Path

from broadcast_event_match import Play
from broadcast_nba_summary import SummaryError, check_game, parse_nba_summary

ESPN = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event="


def _time(value):
    return type(value) in (int, float) and isfinite(value) and value >= 0


class NBAReceiptObserver:
    def __init__(self, event_id, *, away_team_id, home_team_id, max_gap_s=20, max_request_s=8, max_cache_age_s=12):
        if (not isinstance(event_id, str) or not re.fullmatch(r"\d{5,15}", event_id)
                or any(not isinstance(x, str) or not x.isdigit() for x in (away_team_id, home_team_id))
                or away_team_id == home_team_id):
            raise ValueError("exact game and pinned numeric home/away team IDs required")
        if any(not _time(x) or not 1 <= x <= 60 for x in (max_gap_s, max_request_s, max_cache_age_s)):
            raise ValueError("bounded receipt freshness limits required")
        self.event_id, self.away_team_id, self.home_team_id = event_id, away_team_id, home_team_id
        self.max_gap_s, self.max_request_s, self.max_cache_age_s = max_gap_s, max_request_s, max_cache_age_s
        self.session = self.clock_id = self.started_s = self.last_observed_s = None
        self.used_sessions = set()
        self.signatures = {}
        self.conflicts = set()
        self.max_sequence = -1
        self.last_ids = None
        self.recent = {}
        self.live = False

    def begin_session(self, session, *, clock_id, started_s):
        if (not isinstance(session, str) or not 0 < len(session) <= 200 or session in self.used_sessions
                or not isinstance(clock_id, str) or not 0 < len(clock_id) <= 200 or not _time(started_s)
                or len(self.used_sessions) >= 100):
            raise ValueError("fresh bounded session and observed monotonic clock required")
        if self.clock_id is not None and (clock_id != self.clock_id or started_s < self.last_observed_s):
            raise ValueError("reconnect must preserve and advance the local monotonic clock")
        self.session, self.clock_id = session, clock_id
        self.started_s = self.last_observed_s = started_s
        self.used_sessions.add(session)
        self.last_ids = None
        self.recent.clear()
        self.live = False

    def _result(self, status, **extra):
        return {"status":status, "eventId":self.event_id, "session":self.session, "clockId":self.clock_id,
                "plays":[], "liveProviderState":False, "takeoverAuthorized":False, "productionWrite":False,
                "sourceUrl":ESPN+self.event_id, **extra}

    def connection_lost(self):
        self.last_ids = None
        self.recent.clear()
        self.live = False

    def recent_plays(self, *, session, clock_id, now_s):
        if (not self.live or session != self.session or clock_id != self.clock_id or not _time(now_s)
                or not self.last_observed_s <= now_s <= self.last_observed_s + self.max_gap_s):
            return []
        return [p for p in self.recent.values() if 0 <= now_s-p.arrival_s <= 45 and p.play_id not in self.conflicts]

    def ingest(self, summary, *, session, clock_id, request_started_s, observed_at_s, cache_age_s=None):
        if (self.session is None or session != self.session or clock_id != self.clock_id
                or not all(_time(t) for t in (request_started_s, observed_at_s))
                or not self.last_observed_s <= request_started_s <= observed_at_s):
            return self._result("ineligible", reason="current capture session and sequential local receipt times required")
        gap = observed_at_s-self.last_observed_s > self.max_gap_s
        self.last_observed_s = observed_at_s
        receipt = {"observedAtMonotonicSeconds":observed_at_s,
                   "requestSeconds":round(observed_at_s-request_started_s, 3),
                   "cacheAgeSeconds":cache_age_s if _time(cache_age_s) else None}
        if (observed_at_s-request_started_s > self.max_request_s
                or cache_age_s is not None and (not _time(cache_age_s) or cache_age_s > self.max_cache_age_s)):
            self.connection_lost()
            return self._result("stale-response-withheld", **receipt)
        try:
            competition = check_game(summary, self.event_id, self.away_team_id, self.home_team_id)
            state = competition.get("status", {}).get("type", {})
            if state.get("state") != "in" or state.get("completed") is not False:
                self.connection_lost()
                return self._result("non-live-game", providerState=state.get("state"), **receipt)
            parsed = parse_nba_summary(summary, self.event_id, away_team_id=self.away_team_id, home_team_id=self.home_team_id)
        except SummaryError as exc:
            self.connection_lost()
            return self._result(exc.status, reason=str(exc), **receipt)
        except (TypeError, AttributeError):
            self.connection_lost()
            return self._result("provider-data-incomplete", reason="malformed live status", **receipt)
        current = parsed["signatures"]
        if len(self.signatures.keys() | current.keys()) > 10000:
            self.connection_lost()
            return self._result("capacity-withheld", **receipt)
        new_ids = current.keys()-self.signatures.keys()
        changed = {pid for pid in current.keys() & self.signatures.keys() if current[pid] != self.signatures[pid]}
        removed = set() if self.last_ids is None else self.last_ids-current.keys()
        self.conflicts.update(changed | removed)
        first = self.last_ids is None
        previous_max = self.max_sequence
        self.signatures.update(current)
        self.max_sequence = max(self.max_sequence, parsed["maxSequence"])
        self.last_ids = set(current)
        self.live = True
        details = {**receipt, "liveProviderState":True, "playCount":parsed["playCount"],
                   "newRecordCount":len(new_ids), "invalidatedPlayIds":sorted(changed | removed),
                   "arrivalOrigin":"local completed response observation; upstream wallclock ignored"}
        if first or gap or changed or removed:
            self.recent.clear()
            status = ("provider-correction-withheld" if changed or removed else
                      "rebaseline-after-gap" if gap and not first else "baseline-established")
            return self._result(status, **details)
        eligible_ids = {pid for pid in new_ids if parsed["sequences"][pid] > previous_max and pid not in self.conflicts}
        plays = []
        for record in sorted(parsed["records"].values(), key=lambda p:p["sequence"]):
            pid = record["playId"]
            if pid not in eligible_ids or not record["playerId"]:
                continue
            plays.append(Play(self.event_id, pid, "nba", record["period"], record["before"], record["after"],
                              observed_at_s, record["kind"], record["playerId"]))
        self.recent = {pid:p for pid,p in self.recent.items() if observed_at_s-p.arrival_s <= 45 and pid not in self.conflicts}
        if len(self.recent)+len(plays) > 500:
            self.connection_lost()
            return self._result("capacity-withheld", **details)
        self.recent.update({p.play_id:p for p in plays})
        return self._result("new-provider-plays" if plays else "no-new-verified-plays", plays=plays,
                            historicalInsertionsIgnored=len(new_ids-eligible_ids),
                            unverifiedScoringPlayIds=sorted((parsed["scoringPlayIds"] & eligible_ids)-{p.play_id for p in plays}),
                            **details)


def fetch_summary(event_id):
    if not isinstance(event_id, str) or not re.fullmatch(r"\d{5,15}", event_id):
        raise ValueError("numeric game ID required")
    request = urllib.request.Request(ESPN+event_id, headers={"Accept":"application/json",
                                   "User-Agent":"ManCaveSportsBook/1.0", "Cache-Control":"no-cache"})
    started = time.monotonic()
    with urllib.request.urlopen(request, timeout=8) as response:
        raw = response.read(8_000_001)
        if len(raw) > 8_000_000:
            raise ValueError("provider response size limit")
        summary = json.loads(raw)
        headers = {k:response.headers.get(k) for k in ("Age", "Date", "Cache-Control")}
    observed = time.monotonic()
    age = None if headers["Age"] is None else float(headers["Age"])
    return summary, started, observed, age, headers


def poll(event_id, *, away_team_id, home_team_id, seconds=20, interval=4):
    if type(seconds) is not int or not 1 <= seconds <= 120 or type(interval) is not int or not 3 <= interval <= 10:
        raise ValueError("bounded polling duration and interval required")
    observer = NBAReceiptObserver(event_id, away_team_id=away_team_id, home_team_id=home_team_id)
    started = time.monotonic()
    session, clock_id = f"provider-{time.monotonic_ns()}", "local-monotonic"
    observer.begin_session(session, clock_id=clock_id, started_s=started)
    rows = []
    while time.monotonic() < started+seconds:
        tick = time.monotonic()
        try:
            summary, request_started, observed, age, headers = fetch_summary(event_id)
            result = observer.ingest(summary, session=session, clock_id=clock_id, request_started_s=request_started,
                                     observed_at_s=observed, cache_age_s=age)
            row = {**result, "plays":[asdict(p) for p in result["plays"]], "headers":headers}
        except (OSError, ValueError, HTTPException) as exc:
            observer.connection_lost()
            row = observer._result("request-failed", reason=type(exc).__name__)
        rows.append(row)
        print(json.dumps({"status":row["status"], "newPlays":len(row["plays"]),
                          "requestSeconds":row.get("requestSeconds")}), flush=True)
        remaining = min(interval-(time.monotonic()-tick), started+seconds-time.monotonic())
        if remaining > 0:
            time.sleep(remaining)
    return {"source":"bounded public ESPN NBA receipt poll", "eventId":event_id,
            "pollIntervalSeconds":interval, "observations":rows,
            "newVerifiedProviderPlays":sum(len(r["plays"]) for r in rows), "takeoverAuthorized":False,
            "broadcastAudioConnected":False, "independentLiveScoreConnected":False,
            "limitations":"Provider response receipts only. Poll interval, request duration and cache affect detection. No TV latency or live speech accuracy measured."}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--event", required=True)
    parser.add_argument("--away", required=True)
    parser.add_argument("--home", required=True)
    parser.add_argument("--seconds", type=int, default=20)
    parser.add_argument("--interval", type=int, default=4)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    result = poll(args.event, away_team_id=args.away, home_team_id=args.home, seconds=args.seconds, interval=args.interval)
    Path(args.output).write_text(json.dumps(result, indent=2)+"\n")
