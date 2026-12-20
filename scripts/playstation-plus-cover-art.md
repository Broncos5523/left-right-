# PlayStation Plus cover art

Cover tiles use the existing PlayStation Plus grid, not a separate dashboard. Membership and art are separate: start from a dated US catalog with an approved source. IGDB supplies only images, not membership, start or end dates, streamability, or ownership. This development work does not enable a public feed or change the deployed controller.

Use a private noncommercial application registered using the [official IGDB developer setup](https://api-docs.igdb.com/#account-creation). Put the credentials in the local environment via a secret store; never paste them into chat, repository files, browser code, or command history. Supply a private JSON file mapping stable catalog IDs to verified IGDB game IDs. For a verified edition whose provider title differs, the value may be an object with numeric `id` and the exact provider `name`.

Run `node scripts/add-playstation-plus-covers.mjs approved-catalog.json igdb-game-map.json catalog-with-covers.json` on the private host. The output is a separate browser-import file, not a feed, and should not be committed. Successful matches preserve listing provenance and add linked IGDB credit. Existing art from another source is not silently reattributed. Missing or ambiguous covers stay missing. Import using Gaming → PlayStation → PlayStation Plus → Manage approved catalog file after the attribution change is deployed.

For a starter list, Sony's [December monthly games announcement](https://blog.playstation.com/?p=425952) covers the three Essential claimable games. Its [December catalog announcement](https://blog.playstation.com/?p=426581) covers additions only, not all existing Extra and Premium titles. In particular LEGO Party!, Marvel Cosmic Invasion, and Tales of the Shire were announced for December 22 in the US, not December 15. Keep updates labeled partial unless completeness is independently verified.

Validation: the integration tests use mocked responses from the documented IGDB endpoints. No live credentials or catalog data feed are installed by this change.
