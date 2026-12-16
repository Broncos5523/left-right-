# Consolidated upper-board and scene review — December 16, 2026

## Confirmed by direct execution of current main routing module with synthetic assignments

- 14/14 sport routing cases passed (NFL, CFB, NBA, CBB, WNBA, NHL, MLB × top-left and top-right).
- 12/12 entertainment routing and approved manifest-entry checks passed (GTA VI, Madden, NBA 2K, Xbox & Chill, Time to Audit, Wrestling × both upper screens).
- GTA test included matching wing assignment timestamps. This is not a verification of rotating gallery behavior.
- Controller source contains all six entertainment scene IDs, Game Time, NFL Game Day, sportsRoomPatch and requestSceneHardware. Source presence alone is not a hardware execution test.
- Basketball renderer stays pinned at 02dbb337e873b1123e5b17ab207da6d27dae09d7. Installed gateway 381337837d3961ff8daf460485637e2ed4b5b78e returned HTTP 200 per user's terminal screenshot.
- Football LAN preview is separately staged at f5462f22ba3654a376a3c2451370b4625b65bdf6; not installed or automatically routed.

## Outstanding

- Public receiver still used for non-basketball sports and entertainment on the installed right gateway. Physical Silk behavior is not confirmed for those paths.
- NHL has separate script dependencies; MLB uses older surface renderer and model; top-left stadium receiver uses independent Firebase and venue catalog. Do not blindly reuse basketball feed loader for them.
- Verify actual approved artwork bytes against manifest, visual display, GTA rotation, two upper Samsung input options, all hardware receipts and physical device behavior, scene-to-sports transitions, takeovers and reconnect stability.
- No hardware commands, Firebase writes, artwork edits or production deployments were performed during this audit.
- Consolidate remaining changes before physical acceptance. Do not call the 26 fixture checks an end-to-end room test.
