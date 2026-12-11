# Historical documentary data integration

The historical development branch includes a compressed, attributed source archive and a browser data adapter. This is usable data access, separate from the approved controller's navigation and the production deployment. No controller, TV pairing, artwork, screen assignment or live endpoint is changed.

`encyclopedia-documentary.mjs` exports `createDocumentaryArchive()`. It looks up National Association gamebooks and source player profiles, including historical Retrosheet transactions. Queries use namespaced IDs; names are never an automatic join key.

```js
import {createDocumentaryArchive} from './encyclopedia-documentary.mjs';
const archive = createDocumentaryArchive();
const games = await archive.games({season: 1871});
const gamebook = await archive.game(games[0].id);
const profile = await archive.player('ruthb101');
```

The package contains 537 existing-result gamebooks and 101,594 transaction source rows. They add **zero** to the primary game-result count. All gamebook batting, pitching, fielding, documented lineups, inning scores, officials and original source evidence survive packaging. Transactions preserve raw/approximate dates, missing IDs and duplicate source rows; player lookup accepts only stable Retrosheet IDs. It does not merge names, infer exact dates or treat a transaction as a game appearance.

Browser lookup loads the relevant compressed monthly gamebook or annual transaction shards on demand. Both compressed and original document SHA256 hashes are checked; failed requests are not cached permanently. The package is approximately 2.8 MB compressed, versus 30.2 MB of documentary JSON and indexes. It uses standard browser fetch, streams, gzip decompression and Web Crypto; the integration test runs under Node 24. Phone/browser end-to-end controller consumption remains a separate acceptance gate.

Reproduce package integrity and database inputs:

```sh
python scripts/verify-historical-documentary-release.py --unpack encyclopedia-verification/sources
node scripts/test-encyclopedia-documentary.mjs
python scripts/run-historical-encyclopedia-validation.py --build-database
```

The release manifest retains upstream attribution, rights URLs, source hashes, source limitations and independent member hashes. Source archives are committed; large redundant SQLite databases are produced as compressed workflow artifacts. Source selected statistics, exact reconstruction candidates, statistical estimates and official record eligibility remain distinct layers.

Production integration is incomplete. Source integrity blocks promotion, and the approved controller has not been modified to use the new adapter. Existing production NBA derived files remain unchanged until a separate successful rebuild and deployment. See the validation, source-consistency and coverage reports for the unresolved gaps.
