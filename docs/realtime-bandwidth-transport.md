# Realtime transport bandwidth correction

The provider router previously published a new full-game snapshot on every successful poll, including unchanged final games. Each TV received the entire history again. The HTTP server also sent a full provider-status packet each second and closed streams after 25 seconds.

The proposal hashes the complete approved snapshot content and publishes only changed content or a provider-source transition. The published JSON value is frozen. Upstream polling, candidate checks, player/stat fields and the two-second shared release offset remain in place. Health still records successful upstream revalidation even when no new snapshot is needed.

Negotiated gzip compresses JSON and SSE responses. SSE uses a sync flush for each packet, so compression does not intentionally buffer a new play. Pilot streams send health heartbeats every five seconds, while changed snapshots, early NBA basket/substitution events and provider-health transitions send immediately. Stream lifetimes increase to five minutes to reduce repeat connection baselines. Closed peers release their stream slot promptly.

Reconnects return an explicit baseline plus the time its unchanged content was last successfully revalidated. The companion receiver change accepts that baseline only for the current game, a non-regressing sequence and a recent bounded revalidation. It marks the packet as recovery baseline, retaining the original sequence and release time. Existing consumer baseline handling suppresses old celebrations. Older servers retain their previous fresh-snapshot recovery path.

The receiver transport watchdog is twenty seconds to allow the quieter heartbeat plus a slow upstream request. Baseline revalidation remains limited to fifteen seconds; future, stale, wrong-game and regressing baselines are withheld. This changes transport-outage detection timing, not the intentional play-release offset.

Deploy the companion receiver change before the server change. New receivers also accept the old server format. The server patch belongs on the realtime service's source branch, while the receiver patch belongs on the GitHub Pages branch. No board layout or production URL changes are required.

Validation uses original synthetic game data: repeated identical polls retain one immutable snapshot, changed data publishes normally, three real HTTP/gzip subscribers receive the same sequence/release time, reconnects rebaseline, gzip opt-outs work, and early NBA events bypass quiet heartbeats. These checks do not measure live broadcast latency or promise a particular monthly bandwidth bill.

Code changes do not restore an exhausted hosting allowance. The hosting account must be available before production verification; no billing changes are part of this proposal.
