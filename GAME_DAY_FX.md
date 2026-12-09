# Game Day FX

Automatic, visual-only celebrations follow the game assigned to the left wing, right wing, and independent 32-inch landscape Analytics receiver. The main broadcast and the separate portrait Onn board are outside this feature. No extra hardware, sound, or live manual celebration buttons are introduced.

- NFL and college football: scoring-team fireworks on both portrait wings; the actual scoring player, rings, touchdown text, play description and team slogan on Analytics. Missing scorer images fall back to the team logo.
- NHL: oversized stationary scoring-team logo, moving spotlights and pulsing red goal light on the wings; the existing approved scorer layout on Analytics.
- Every celebration ends after eight seconds. The underlying board is retained.
- Existing controller switches remain under Settings, grouped as Game Day FX. LIVE SYNC provides the shared 0–120 second broadcast delay. Saved preferences apply to future game assignments; current-game updates only change the relevant settings fields.

`game-day-fx-live-v1.js` watches only supported same-origin game frames. Both sports use the same next five-second UTC poll boundary plus master delay. The first valid summary establishes a baseline without replaying historical scores. Football requires a matching touchdown play and six-point score increase; NHL requires a matching goal and score increase. Either feed-update order is supported.

Duplicate scores, expired confirmation credits, postgame edits, disallowed plays and shootouts do not generate new effects. Score reductions cancel a queued celebration before its broadcast-delay deadline. Disabling effects, changing games or opening idle artwork clears queued effects and stops the score poller. Feed failures retry without replacing the current board. Back-forward page restoration re-establishes the live baseline.

The original approved animation styles and NHL renderer remain unchanged. Tests use synthetic feeds and mocked Firebase for triggers and controller writes. A read-only probe also verifies recent official NFL/NHL summary schemas. Published-source hashes and browser acceptance validate the deployed files; they do not claim physical TV playback or a real scoring event has been observed in the room.
