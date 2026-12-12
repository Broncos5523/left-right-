# Observing actual NBA provider receipts

`tools/broadcast_provider_receipt.py` can poll the public ESPN NBA summary for one explicit game. It measures the local monotonic time after the response body has been read and parsed. That observation becomes a newly verified scoring `Play.arrival_s`; the provider's upstream wallclock is never used as an arrival timestamp.

This is the provider data connection only. It does not capture or transcribe broadcast audio, read a TV score, send a takeover or establish a delay against a television. The standalone runner creates its own session; an integrated capture runner must explicitly share the same session and observed monotonic clock with its audio/score adapters and `TimingHandoff`.

Example with explicit provider event and team IDs:

```sh
python tools/broadcast_provider_receipt.py --event EVENT_ID --away AWAY_TEAM_ID --home HOME_TEAM_ID --seconds 20 --interval 4 --output provider-receipts.json
```

Polling is bounded to at most 120 seconds with a 3–10 second interval, an eight-second request timeout and an eight-megabyte response cap. The host and path are fixed; only a validated numeric game ID enters the URL. No credentials, accounts or purchases are used. The result records request duration, available cache headers and each local receipt. Poll interval, network time and upstream caching all affect when an event becomes observable; these receipts do not establish the instant a play happened or ESPN first published it. Missing cache-age headers mean cache age is unknown.

## Admission and baseline rules

Only the exact pinned game and home/away team mapping can enter the observer. The game must explicitly report `state: in` and `completed: false` with full ordered play-by-play. Scheduled, final and unknown statuses remain `non-live-game` and produce no live scoring plays.

The first live response establishes the baseline. Its existing baskets are historical and cannot become new arrivals. Later responses can admit only previously unseen IDs with a sequence higher than the previous watermark. Historical insertions below that watermark are ignored. Identical polls retain the original local receipt and do not emit again.

`tools/broadcast_nba_summary.py` supplies shared score/scorer normalization to this observer and the archived recording verifier. A scoring record needs the actual preceding ordered provider score, a valid one/two/three-point change, scoring flag, scoring team and period/game clock. Scorer identity requires a unique matching made-shot name prefix, participating athlete ID and correct-team box-score identity. The first participant is not assumed to be the shooter. Missing or ambiguous identities are withheld; no transcript names are used.

An observation gap over 20 seconds, a request taking over eight seconds, reported cache age over 12 seconds, malformed data or an explicit connection failure clears pending evidence. The next valid live snapshot rebaselines instead of emitting missed baskets. These are conservative lab freshness limits rather than tuned broadcast-delay settings. Reconnects require a fresh explicit session on the same monotonic clock, and preserve game identity history. Histories are bounded and in memory.

Corrections to an existing outcome/scorer or removal of an existing record clear pending evidence and return `invalidatedPlayIds`. The integration must pass those IDs to `TimingHandoff.invalidate_provider_plays` before checking another action. Corrections remain withheld across reconnects. Ordinary coordinate enrichment or changes to the upstream wallclock do not refresh arrival or change scorer identity.

`recent_plays` exposes recent verified provider records for a same-session timing check without refreshing their original receipt. It returns nothing for a lost/stale connection, wrong session or clock. All results retain `takeoverAuthorized: false` and `productionWrite: false`.

## Verification limits

Unit tests use original synthetic game records and cover baseline suppression, exact local receipt, repeated polls, scheduled/final/unknown status, gaps, stale responses, reconnects, corrections, historical insertions, missing identity, malformed records and the existing shadow handoff. The public endpoint smoke checks cover connectivity and inactive-game withholding. A real newly arriving live scoring play, live audio, independent automated score reading and TV synchronization still require observation.
