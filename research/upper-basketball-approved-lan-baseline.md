# Upper basketball board: approved LAN baseline

User approved the larger shot chart on December 16, 2026, at 12:11 AM local time.

- Locked renderer revision: `02dbb337e873b1123e5b17ab207da6d27dae09d7`.
- Preserve all ten cards, court sizing, marker styles, player portraits, stats, black backgrounds and reported coordinate mapping for NBA, WNBA and CBB.
- Existing LAN URL: `http://192.168.4.27:8794/follow.html`. Preserve the existing Harmony bridge and device configuration.
- Separate connection-only gateway candidate: `381337837d3961ff8daf460485637e2ed4b5b78e`, file `upper-tv-gateway-stable.cjs`.
- Gateway retains mounted last-selected board during transient controller request errors, labels it as reconnecting, removes the label after recovery without reloading the same assignment, and clears on a confirmed unassigned state. It also compares proxied logo URLs correctly to avoid unnecessary image loads.
- Five isolated checks against the actual embedded wrapper script passed: initial selection, transient failure retaining the iframe, same-selection recovery, switching event, and confirmed assignment clearing. Installation verified by user's Termius screenshot at 12:13 AM local time: syntax and Git blob check completed, previous gateway backed up, new gateway restarted and /follow.html returned HTTP 200. Physical browser acceptance of reconnect handling and headshot stability remains pending.
- No design edits are included in the gateway candidate. Do not substitute the gateway commit for the pinned renderer revision.
