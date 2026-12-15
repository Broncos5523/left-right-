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

## Approved design lock — NFL and NCAA football, 2026-12-15
Jason approved Broadcast V6 with the final defensive-play adjustment. Both leagues share the field-mode renderer in virtual-playing-surface-review-v2.html and model in virtual-playing-surface-model-v2.mjs. Preserve the approved visual hierarchy, metallic scoreboard, full-width turf, team-colored end zones, home midfield logo, centered drive pill, blue line of scrimmage, yellow first-down line, directional arrows and bottom play-by-play ticker. Pass/run player graphics and touchdown/field-goal result graphics remain; sacks, interceptions and fumbles are ticker-only (no on-field result banner). Preserve the seven-second live banner duration and demo selector. Team-specific feed branding remains dynamic. End-zone lettering uses styled team nicknames, not verified official wordmark artwork. Do not redesign or change event behavior without explicit approval. Baseline receiver commit: 43ade408194a586bfeec5b4a773c959040b5c74f; defensive-play browser coverage commit: 42e1135033311817037b83eb3803d2b0f310a798. Design approval is not production cutover approval; live source and TV acceptance gates still apply.

## Superseding visual design lock — NFL and NCAA football dark mode, 2026-12-15
Jason approved the deployed dual-team dark-mode preview after visual review. Exact approved preview: football-dark-turf-preview.html at commit d04ed9d8db064ac32c8eb9760c938e21d5371321 (successful Pages deployment: https://github.com/Broncos5523/left-right-/actions/runs/49670483675). This supersedes the earlier metallic visual treatment for the eventual football receiver; retain the earlier approved event behavior and layout. Preserve pure black scoreboard surround, floating scores/logos/clock, 25% natural green turf over black, existing painted end zones, midfield logo, yard markings, blue line of scrimmage, yellow first-down line, and directional indicators. Preserve opaque charcoal backing under subtle dual-team gradients: 15% down-and-distance, 12% play-by-play label, 18% routine player/result banner. Keep text, logos and player headshots fully opaque; no field-line bleed-through. Keep special scoring graphics at their existing brightness. The gradient uses away branding on the left and home branding on the right, including both teams' primary/accent colors. No further visual redesign without explicit approval. The approved preview is an isolated demo, not a live receiver; port only its visual styling to NFL/CFB in the shared receiver when integrating, not its demo-only routing. Production routing and existing live boards remain unchanged pending consolidated integration/acceptance.
