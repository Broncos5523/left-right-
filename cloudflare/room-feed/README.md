# Coordinated room sports feed

This independent Worker replaces the shared ESPN-summary data path when the
Render feeds are unavailable. It serves the same source game summary to the wing
and analytics receivers, with one persistent sequence and release time per game.
It does not require a computer or microphone in the room.

Status: backend deployed and verified against real game summaries in all seven
leagues. The receiver release uses Cloudflare by default on the original URLs;
`feed=render` selects the previous Render transport for rollback. Receiver
refresh receipts and physical display timing remain separate verification steps.
No approved artwork or pairing data is modified.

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

The deployed address is `https://man-cave-room-feed.broncos5523.workers.dev`.
Verified backend version: `e52a2ef5-2d65-44af-97c6-833dd5fb5bd4`.
Public `/health`, `/clock` and the three same-game feed routes passed live HTTP
checks using archived fixtures for all seven leagues. These checks verify
routing, game identity, common deadlines and unchanged-data deduplication; they
do not measure broadcast or physical TV latency.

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

## Coverage and receiver rollout

This is a coordinated summary-feed recovery path. It preserves the full source
summary, including player box scores and analytics inputs, without reconstructing
or inventing missing data. It does not yet port Render's faster NBA Core basket
and substitution channel, NFL Core confirmation/scoreboard enrichment, the NHL
official on-ice relay, or model-specific tracking endpoints. `fastEvents: false`
advertises that limit. Existing Render early-event code remains intact for URLs
using that transport.

Receiver rollout:

1. Backend health and same-game feed, sync, effects and clock routes are verified
   on the existing free-plan account for seven archived league fixtures.
2. The left, right and analytics pages use fresh R8 script versions and the
   Cloudflare feed by default. Existing paths, assignments and pairings remain.
3. Refresh the receiver pages through the existing bounded refresh command and
   inspect R8 receipts. Establish a baseline on reconnect instead of replaying
   old celebrations.
4. The specialist dependencies listed above remain separate work. Do not infer
   that a generic summary restores official on-ice tracking or early Core plays.

## Validation

`node --test cloudflare/room-feed/worker.test.mjs tests/cloudflare-room-receivers.mjs tests/realtime-bandwidth-recovery.mjs`

The 28 checks cover shared fetches, stable unchanged snapshots, source identity,
bounded journals, unavailable sources, recovery baselines, three clock offsets,
slow-provider clock isolation, consumer coalescing and the explicit Render rollback channel.

The separate `runtime.test.mjs` exercises actual workerd and SQLite storage with
three receivers and a Worker reload. It can also read a public ESPN NBA summary
from `ROOM_FEED_SOURCE_FIXTURE`; no private recordings are needed. The CI pins
Miniflare 5.20261208.1, runs that runtime check, and bundles with Wrangler 4.173.1
without deployment or account credentials.

Sources checked December 12, 2026:

- https://developers.cloudflare.com/workers/platform/pricing/
- https://developers.cloudflare.com/durable-objects/platform/pricing/
- https://developers.cloudflare.com/durable-objects/reference/in-memory-state/
