# Coordinated room sports feed

This independent Worker replaces the shared ESPN-summary data path when the
Render feeds are unavailable. It serves the same source game summary to the wing
and analytics receivers, with one persistent sequence and release time per game.
It does not require a computer or microphone in the room.

Status: automated Node/workerd/SQLite checks passed. The Cloudflare build
integration is configured for `realtime-bandwidth-receivers` and this folder;
endpoint availability and receiver cutover still need live verification.
The receiver selects this host only when
its own URL has `feed=cloudflare`. Existing production URLs retain their current
transport until the new host is verified. No approved artwork or pairing data
is modified.

## Deployable unit

- Worker: `man-cave-room-feed`
- Repository: `Broncos5523/left-right-`
- Branch for the isolated deployment: `realtime-bandwidth-receivers`
- Root: `cloudflare/room-feed`
- Build command: none
- Deploy command: `npx --yes wrangler@4.173.1 deploy`
- Production branch in Settings → Builds: `realtime-bandwidth-receivers`
- Secrets: none
- Binding: `GAME_FEEDS`, SQLite-backed `GameFeed`, created by the v1 migration

Check the actual account's Workers Free plan and remaining daily usage before
deploying. Do not upgrade a plan, add a payment method, or enable a paid product.
The deployment creates a separate Worker and sports-only object namespace; it
does not replace the Xfinity bridge or the 28-board Worker.

The expected address after deployment is
`https://man-cave-room-feed.broncos5523.workers.dev`.
This address is a target, not evidence that deployment has happened.

## Contract

| Route | Behavior |
| --- | --- |
| `GET /health` | Public runtime, configuration and capability flags |
| `GET /clock` | Fast clock sample with no upstream fetch |
| `GET /feed/{league}/{event}?since={seq}` | Changed snapshots and source health |
| `GET /sync/{league}/{event}` | Latest full source summary with shared timing |
| `GET /fx/{league}/{event}?since={seq}` | Bounded journal with shared timing |

Leagues: NFL, CFB, NBA, CBB, WNBA, NHL and MLB. Game identity, two distinct teams,
league slug when supplied, game state and live/final play data are validated.
Only hardcoded ESPN summary and ESPN CDN URLs are fetched. No arbitrary proxy,
private account access, remote-control commands or uploaded recordings exist.
The CDN is an alternate ESPN endpoint, not an independent data provider.

Each league/event maps to one globally coordinated Durable Object. Its latest
six changed summaries are stored in SQLite (also bounded to 6 MB). New readers,
missed history and provider changes establish a baseline. A failed provider
returns an unavailable response instead of calling a saved snapshot current.
The provider is revalidated after an object restart before serving data.

The display release is 6.5 seconds after the first observation of changed
content, plus the existing user-selected broadcast delay. Revalidating unchanged
content preserves its original sequence and release. Final and upcoming games
poll their source once a minute; live games at most once every four seconds.
No background timers, alarms or permanent SSE connections run in an object.

Receivers share a network read across their board and effects consumers. They
sample `/clock` separately once a minute so a slow sports response does not bias
the estimated clock offset. Physical panel latency and broadcast delay still
need one room-level calibration; network timing is not a measurement of either.

## Free-plan budget

Cloudflare's documented Workers Free allowance is 100,000 requests/day shared
across the account, with 10 ms CPU per ordinary Worker invocation. SQLite Durable
Objects have separate daily allowances: 100,000 requests, 13,000 GB-s duration,
100,000 written rows and 5 million read rows. The ordinary Worker only routes;
summary processing happens inside the object. Idle objects have no pending work.

Approximate receiver requests, including one clock request per minute:

| Continuously live screens | Hours/day | Requests/day |
| --- | --- | --- |
| 3 | 8 | 23,040 |
| 3 | 24 | 69,120 |
| 11 | 8 | 84,480 |

These are planning estimates, not a quota guarantee. Other Workers, controller
requests, retries and unrelated boards share account limits. Final-game polling
is much lower. Do not run every screen at a four-second interval around the
clock without reviewing actual usage. Provider latency and the number of active
games also affect object duration. Free-tier exhaustion can still stop service;
moving hosts does not remove resource limits.

## Scope before production cutover

This is a coordinated summary-feed recovery path. It preserves the full source
summary, including player box scores and analytics inputs, without reconstructing
or inventing missing data. It does not yet port Render's faster NBA Core basket
and substitution channel, NFL Core confirmation/scoreboard enrichment, the NHL
official on-ice relay, or model-specific tracking endpoints. `fastEvents: false`
advertises that limit. Existing Render early-event code remains intact for URLs
using that transport.

Deployment gates:

1. Verify `/health` and same-game `/feed`, `/sync`, `/fx`, and `/clock` in the
   actual Cloudflare account on the free plan.
2. Load isolated wing/analytics receiver previews with `feed=cloudflare`; verify
   fresh data, recovery, and common deadlines before changing room assignments.
3. Port or explicitly account for the listed specialist feed dependencies.
4. Keep approved URLs, Firebase assignments and TV pairings until cutover is
   verified. The optional receiver parameter is the rollback boundary.

## Validation

`node --test cloudflare/room-feed/worker.test.mjs tests/cloudflare-room-receivers.mjs tests/realtime-bandwidth-recovery.mjs`

The 27 checks cover shared fetches, stable unchanged snapshots, source identity,
bounded journals, unavailable sources, recovery baselines, three clock offsets,
slow-provider clock isolation, consumer coalescing and the original SSE channel.

The separate `runtime.test.mjs` exercises actual workerd and SQLite storage with
three receivers and a Worker reload. It can also read a public ESPN NBA summary
from `ROOM_FEED_SOURCE_FIXTURE`; no private recordings are needed. The CI pins
Miniflare 5.20261208.1, runs that runtime check, and bundles with Wrangler 4.173.1
without deployment or account credentials.

Sources checked December 12, 2026:

- https://developers.cloudflare.com/workers/platform/pricing/
- https://developers.cloudflare.com/durable-objects/platform/pricing/
- https://developers.cloudflare.com/durable-objects/reference/in-memory-state/
