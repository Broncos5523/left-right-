# Rehearsing the live timing handoff

`tools/broadcast_timing_handoff.py` joins the existing audio/score/provider matcher to a stateful shadow handoff. A passing event produces one `shadow-ready` result with `wouldEmit: true`. This represents a proposed action for an eventual television bridge. It sends nothing, retains `takeoverAuthorized: false` and `productionWrite: false`, and does not alter board/controller code.

The caller supplies one game, one capture session and one explicitly shared local monotonic clock. Use `begin_session` when the actual input connection starts. `consider` accepts normalized `AudioEvidence`, an independent live `ScoreObservation`, normalized provider scoring `Play` records, the observed audio decode completion time and the current dispatch-check time. It requires the existing speech quality gate, exact game/period/score, a compatible scoring kind, unique provider play and provider scorer ID.

The caller must establish that every source uses that clock. Estimated word timestamps in a recording, elapsed decoder runtime, provider wallclock and the scoreboard game clock are different clocks. The handoff never converts or silently equates them. In particular, do not pass an archived provider record as a newly observed live play, or label manually checked recording frames as live input. The archive verifier remains a separate recorded path.

The action becomes ready at the latest of the eligible decode completion, independent score confirmation and locally observed provider receipt. The default rehearsal expires an event six seconds after the estimated audio word end, and withholds checks more than two seconds after all evidence was ready. These are configurable conservative lab defaults, not validated broadcast synchronization settings. The module does not hold a queue or add a broadcast delay. It must be checked at the point where the future bridge would dispatch.

Repeated overlapping decodes and identical provider polls cannot emit the same play again or refresh its readiness time. The duplicate key includes league, game and provider play ID; it does not depend on a changing transcript or audio-window ID. Explicit reconnects reject old callbacks and old timestamps while retaining the game duplicate ledger and provider identity conflicts. Reusing a session ID or changing the monotonic clock requires a new game-level handoff rather than an implicit time conversion. A full ledger withholds new work instead of evicting old duplicate history.

This ledger is in memory. A process restart loses it; a future production bridge must persist its own idempotency keys before it can promise duplicate protection across restarts. The current module makes that promise only for its running game instance.

Provider score/identity corrections are withheld for the affected play, including across reconnects. Conflicting IDs, ambiguous matching plays, missing scorer IDs, low-quality speech, recordings, future times, time regressions and stale results never produce a proposed action. Other valid plays remain separate.

Run the existing suite:

```sh
python -m unittest discover -s tests -p 'test_broadcast_*.py'
```

The [NBA receipt adapter](broadcast-provider-receipt.md) supplies locally observed provider scoring records for this interface. Its correction IDs must be applied with `invalidate_provider_plays` before another handoff check. The timing tests use synthetic normalized evidence and measure logic only. They establish neither live recognition accuracy nor TV delay. Actual live audio capture, automatic score reading, measurement against the user's TV and a production transport remain outstanding. No private recordings or results belong in public repository fixtures or CI artifacts.
