# Upper-board release review — 2026-12-15

## Review entrypoints
- Top left: stadium-seven-league-no-crop-review.html
- Top right: top-right-surface-router-review-v2.html
- 32-inch: analytics-tv-upper-board-review.html (read-only assignment router, not a production replacement)
- NHL direct: nhl-five-panel-review-v2.html?tv=1&event=ESPN_EVENT_ID; add &mode=shots for top right.

All three use the existing screens/analytics assignment. The review routers do not send assignments or hardware commands. Existing league analytics receivers are reused unchanged; their own behavior is not modified. No production routing changes in this handoff. The 32-inch review does not reproduce custom scenes, receiver maintenance, takeover handling or the production parent live-sync plumbing; retain those in any eventual production integration.

## Verified
- [Seven-league browser fixtures](https://github.com/Broncos5523/left-right-/actions/runs/49646383383): passed all leagues, basketball substitutions and shot histories, football drive banners, NHL rink ratio and five panels, unchanged baseball receiver.
- [College venue audit](https://github.com/Broncos5523/left-right-/actions/runs/49646622136): 161/185 football and 177/366 basketball venues with metadata candidates. No individual visual approvals; 213 missing venue candidates. 911 landscape photos, 758 native 1080p or larger, 98 near-exact 16:9.
- No-crop screen fit retest pending at handoff.

## Remaining gates
- Verify the new 32-inch review route in an isolated browser; verify all three receivers on a shared assignment.
- Confirm real live data, current-five transitions and football participants across actual games. Missing source data must not be invented.
- Verify actual venue photo identity, licensing, composition and framing; favor native 16:9 and keep full photo with padding. College photos remain review-only.
- Preserve production scenes, synchronization, receiver maintenance, manual hold behavior and rollback paths. Never replace production analytics-tv.html with the reduced review router.
- One consolidated on-site TV check before production cutover. Existing receivers remain available.
