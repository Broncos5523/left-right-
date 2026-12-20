# Gaming integration

Draft branch: `gaming-integration`. Production remains unchanged.

## Implemented

- Gaming replaces Sync in the bottom navigation. Settings retains the complete existing Sync screen.
- Xbox and PlayStation choices; Xbox defaults. PlayStation connection remains pending.
- Installed-title discovery using the existing authenticated companion request/receipt flow.
- Three-column covers, search, alphabetical sorting, local favorites, title details, Play, and Xbox & Chill Game Night.
- Exact Microsoft product-ID cover lookup, bounded catalog requests, seven-day art cache, and fallback when art is unavailable.
- US Game Pass console catalog snapshot with exact names and cover art, source timestamp, search, favorites and installed-only filter. Play and Game Night require a matching installed product ID. The initial snapshot contains 631 titles with no unresolved product IDs.
- Optional gamertag, gamerscore, account presence, console power, foreground console title, and last title when explicitly reported by the presence service. Displays the observation time; does not claim continuous live monitoring.
- Controller account changes clear loaded profile and library data and invalidate outstanding command results.

## Local companion update

The profile snapshot requires the updated pair `hardware-xbox-network.mjs` and `hardware-xbox-network-adapter.mjs` on the existing trusted hardware host, followed by restarting that companion process. Both files are already in the companion build allowlist. Existing Microsoft authorization and console selection are reused. No new request key or Firebase rule change is required: profile metadata accompanies the existing Apps receipt.

The utility keeps the old `apps` CLI output compatible. The adapter's new `library` action returns inventory plus optional profile/presence/console observations. Optional account API errors do not prevent the installed library from loading. Older deployed companions continue providing installed games; the UI identifies the missing profile capability.

Only bounded display fields enter Firebase receipts. Microsoft access tokens, refresh tokens, Xbox authorization headers, raw profile responses, and XUIDs stay out of those receipts.

## Not complete

- Owned entitlements and Game Pass account eligibility. The public console catalog is implemented; subscription tier and account entitlement are not inferred from catalog membership.
- PlayStation account and console connection.
- User acceptance of the rebuilt dashboard against the recovered clean mockup images.
- Full browser visual review and live Xbox/scene acceptance on the user's equipment.
- Production controller deployment. The branch has not been deployed to GitHub Pages.

## Private visual review

https://man-cave-gaming-review-jason.bigaz5523.chatgpt.site

The private review serves the same Gaming dashboard module with read-only review enabled, the real 631-product catalog snapshot, search, game details, favorites, and store links. Console commands are disabled and no personal account data is simulated. Other controller tabs are disabled because this review covers Gaming only. The production module defaults to normal connected-controller behavior.

Browser review confirmed catalog search, Microsoft cover loading, selected-game details, and disabled launch commands without an installed inventory. The dashboard now reuses the recovered clean mockup artwork for the brand header, console-logo selectors, avatar, Madden theme banner, and illustrated library tiles. Profile, controls and storage remain HTML elements; unavailable account values are not copied from the artwork. Dashboard and library are separate views. A full phone viewport review and user visual acceptance are still pending.

## Validation

Run `node --test tests/hardware-xbox-network-adapter.test.mjs tests/xbox-gaming-snapshot.test.mjs tests/xbox-catalog-art.test.mjs`.

Nineteen tests cover power/launch behavior, wake timing, exact artwork matching/cache/failure, profile normalization, unknown fields on API failure, account versus console state, receipt field filtering, and Game Pass snapshot validation. Syntax checks and isolated DOM navigation checks also pass, including catalog loading, installed-only filtering, launch blocking for uninstalled titles, and exact-ID launch. Live Microsoft catalog lookup and controller-origin CORS response were checked. Authenticated profile/presence calls require acceptance against the local account.

Refresh Game Pass data with `node scripts/refresh-xbox-gamepass.mjs` or the manual Refresh Xbox Game Pass catalog workflow. The refresh stops without replacing data if too many products cannot be resolved. It is not scheduled automatically. The UI shows the snapshot date; catalog membership is not a subscription guarantee.

The cloud browser successfully rendered the private review after local browser installation was unavailable. No user visual approval is claimed.

## API references

- https://learn.microsoft.com/en-us/gaming/gdk/docs/reference/live/rest/json/json-profile
- https://learn.microsoft.com/en-us/gaming/gdk/docs/reference/live/rest/uri/presence/uri-usersmeget
- https://github.com/microsoft/winget-cli/blob/master/src/AppInstallerCommonCore/MSStoreDownload.cpp

## Library and details styling

The library uses full-art three-column tiles, search/sort in one row, and All games/Installed/Favorites pills. Detail pages load exact Microsoft product artwork, publisher, description and screenshots. Play/Game Night require a matching installed ID. Personal game statistics remain unavailable, displayed as em dashes. Browser review verified live Madden artwork and screenshots.

## Game-dependent activity banner

Current Xbox console activity takes priority. Otherwise, the banner uses Xbox console title history or a locally saved real activity observation, scoped to controller account and gamertag. Game identity is matched by exact product/title ID or an unambiguous normalized name; different years and ambiguous editions are not guessed. Madden 27 and NBA 2K27 use approved game-specific artwork; other games use their own Microsoft hero artwork. With no verified activity, the banner stays neutral. Acknowledged launch requests alone are not recorded as played. Tapping opens that game detail page. Dashboard refreshes read-only activity every minute while visible.

The title-history addition requires updating the active v2 companion pair. Local tests cover current-versus-last priority, offline/stale state, history sorting, theme switching and title matching; authenticated history acceptance is pending.
