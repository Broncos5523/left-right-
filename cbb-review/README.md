# NCAA Division I men's basketball review — 2026-12-28

Isolated college-only development. No production receiver, controller, Firebase, gateway, NFL, NBA, WNBA or other sports files changed. No deployment.

- 88 schools across ACC, Big Ten, Big 12, SEC, Big East and Pac-12 have both supplied overhead court and portrait wing artwork; eight more have portrait artwork. Numeric ESPN team IDs, not ambiguous abbreviations, select assets. Neutral-site or missing courts have a labeled generic court; missing wing art is neutral.
- Source artwork and recorded ESPN fixtures are retained in the private review package, not published with this branch. Install accompanying assets into the matching paths before visual use; the source assets are not venue photographs. The top-left board keeps the existing approved venue archive/fallback independent of the new artwork.
- Pregame/postgame top-right, wings and six-tile 32-inch analytics; live top-right play results and first-half recap; live wing and analytics adaptations. Current coach names are a dated identity registry only; transparent portraits have not been sourced/installed. No lineup data invented when feed lacks the necessary evidence.
- Review router: `cbb-review/index.html?event=401922769&screen=top-right`. Other screen values: `top-left`, `left-wing`, `right-wing`, `analytics`.
- Contract tests: `node --test cbb-review/test-cbb-contract.mjs`. Recorded data tests require the private fixtures. College full-screen takeover policy and production integration still await review and approval.
