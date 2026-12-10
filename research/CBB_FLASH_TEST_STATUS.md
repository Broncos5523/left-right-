# CBB Scoring Flash — Regression Results

Run UTC: 2026-12-10T06:05:46.951Z
Test status: **PASS**
Node tests passed: unknown
Node tests failed: unknown

Live ESPN summary check: ok
Real-event PBP shot attempts: 136
Real-event shots with X/Y: 136
Real-event shots with shooter IDs: 136

The code tests cover: locked NBA SVG parity, CBB live team matching, three-pointers (8 seconds), twos (6 seconds), first-load baseline, no duplicate flash, 30-second broadcast delay, unassigned-player skipping, missing coordinates, and NHL regressions.
Live output uses the college ESPN game summary. This is not a physical Fire TV acceptance test.

## Test log excerpt
```
✔ CBB production, NBA review, and CBB review share the same locked scoreboard layout (5.163927ms)
✔ CBB flash preserves the exact approved NBA V4 SVG, sizes, court and 6/8 second durations (0.264066ms)
✔ new Alabama three plays only on Alabama wing and returns in 8 sec (5.036917ms)
✔ new Kennesaw two flashes on its own side for six seconds (1.65328ms)
✔ two quick college scoring events queue in game order without duplicate playback (1.861813ms)
✔ late ESPN backfill still flashes a new basket even when a later timeout already arrived (1.630286ms)
✔ production college flash follows the already-delayed wing score with no second timer or stale animation backlog (2.208013ms)
✔ 30-second TV delay holds score and shot graphic in order without slowing 10-second feed (1.78602ms)
✔ a shot with no athlete ID does not trigger an invented player spotlight (1.196626ms)
✔ missing coordinates remain unplotted, and missing headshots use genuine college team logo (1.388573ms)
✔ first load of already-completed college game never auto-replays final baskets (0.851588ms)
✔ production team board preserves Gold Master markup and CSS while using updated live data scripts (6.982135ms)
✔ NBA scorer flashes only on own wing, from real ESPN plays, then returns to player board (5.635955ms)
✔ same ESPN snapshot updates scoreboard before a live NBA scoring flash (1.701468ms)
✔ when no NBA game is selected, other sports preserve their existing player boards (0.198437ms)
✔ NBA live wing uses one delayed scoreboard snapshot, with no second 30s wait or queued stale shot (1.150897ms)
✔ 30-second NBA broadcast sync holds team score and shot flash together (1.234272ms)
✔ exact approved V4 black/red/green shot-chart and frameless headshot kept (1.404958ms)
✔ preview wing receivers use V4, approved live receivers are preserved (1.551538ms)
✔ historical archive contains real scorer and coordinates without assuming every event has a location (4.102625ms)
✔ live scoring engine flashes each new basket in order, not historical or duplicates (2.635755ms)
✔ production and approved preview use identical six-row NHL engine without touching layout (4.908053ms)
✔ six real IDs sort C/F/D/G and update when the live NHL lineup changes (191.092877ms)
✔ holding prior NHL verified players is clearly labelled when onIce temporarily disappears (300.787666ms)
✔ missing onIce never falsely labels arbitrary box score roster as current on ice (1.140761ms)
✔ end-of-period reporting keeps lineup visible without claiming players are currently skating (1.001722ms)
✔ power plays and overtime can show fewer players without inventing active players (0.776374ms)
✔ 30-second NHL broadcast sync holds live score and line changes without slowing fetch checks (1.03312ms)
ℹ tests 28
ℹ suites 0
ℹ pass 28
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 659.775102

```
