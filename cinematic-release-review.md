# NFL / NBA cinematic release (Dec 28, 2026)
Development only. Main, controller, assignments, scenes, unrelated sports and physical devices remain unchanged until the integrated release has passed review.

## Locked visual references
- NFL 5 × pre/live/final, all 32 franchises including exact legacy venue and portrait/field art; top-right play and drive tracker, LOS and first-down lines.
- NBA 5 × pre/live/final, all 30 franchises including exact legacy arena/court/wing art; top-right full-court background and real credited player play result, no live shot markers on top-right; bottom retains six-panel layout and shot chart.
- Quarter/half recap: period-specific verified aggregates.
- Game-state transitions: [NFL](https://drive.google.com/file/d/1lTkJrGlpiX4kMFQgF4p3y-Z2CDg8rtVb/view), [NBA](https://drive.google.com/file/d/15YtpgZEkP377Hs0oTxqjKWCzI-cnlonE/view). Schedule intro 30 s before start, once while pregame; never mark live based on scheduled time. Period start only full clock + no reported first play, banner only. Never replay stale transitions. Final only on completed game, tie and OT explicitly handled.
- NFL event takeover [nine approved](https://drive.google.com/file/d/1xdef4q7uwne9G33FRKBK7TJAtWU1Wpeq/view): touchdown, field goal, fumble recovery, interception, pick six, safety, turnover on downs, two-point conversion, blocked kick. Both upper and both wings celebrate event team with team-only branding; 32 shows actual credited player/drive; no player on wing. Duplicate TD+conversion / interception+pick-six must merge.
- NBA [17 approved](https://drive.google.com/file/d/1D_VGi2wkLZr9S22VX1B-tk4R1MVxGD2P/view): winner confirmed; quarter or halftime buzzer-beater; go-ahead or tie final 10 s regulation or OT; 40, 50, 60, 70, 80, 90, 100, 101+ verified record; unanswered run thresholds 15, 20, 25, 30. Deduplicate thresholds crossed on same event. Players only on 32. Maintain approved hot/cold and banner effects.
- Main game TV never touched; retain original URLs and no hardware changes.

## QA / rollout gate
1. Test all 62 home artwork identities (never label fallback as actual venue; retain no-crop).
2. Replay fixtures through original routes for pre/live/quarter/half/final and missing, cancelled, delayed, overtime and stale input. Verify score mirroring on wing and original controller assignment unchanged.
3. Confirm live score clock, actual stats, missing-data handling, actor/role/headshot identity, correct shot classification, drive tracker and quarter totals. No fabricated coordinates or stats.
4. Run browser tests at television and portrait sizes; isolate no reload of unchanged player cards, keep banner effects.
5. Verify synchronized FX and no double mount, idempotence, no late event, stale assignment protection, intro delay, short display, replay final. Physical timing cannot be certified from fixture simulation alone.
6. Reuse existing local gateway: exact tested commit, read-only compatibility check, retain current fallback, safe rollback. No new web address or repeated Termius steps.
7. Report verified results and genuine blockers separately. Release stays isolated pending validated integrated review.
