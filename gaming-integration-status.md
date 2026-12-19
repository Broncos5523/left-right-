# Gaming integration

Draft branch: `gaming-integration`. Production remains unchanged.

## Implemented

- Gaming replaces Sync in the bottom navigation. Settings retains the complete existing Sync screen.
- Xbox and PlayStation choices; Xbox defaults. PlayStation connection remains pending.
- Installed-title discovery using the existing authenticated companion request/receipt flow.
- Three-column covers, search, alphabetical sorting, local favorites, title details, Play, and Xbox & Chill Game Night.
- Exact Microsoft product-ID cover lookup, bounded catalog requests, seven-day art cache, and fallback when art is unavailable.
- Optional gamertag, gamerscore, account presence, console power, foreground console title, and last title when explicitly reported by the presence service. Displays the observation time; does not claim continuous live monitoring.
- Controller account changes clear loaded profile and library data and invalidate outstanding command results.

## Local companion update

The profile snapshot requires the updated pair `hardware-xbox-network.mjs` and `hardware-xbox-network-adapter.mjs` on the existing trusted hardware host, followed by restarting that companion process. Both files are already in the companion build allowlist. Existing Microsoft authorization and console selection are reused. No new request key or Firebase rule change is required: profile metadata accompanies the existing Apps receipt.

The utility keeps the old `apps` CLI output compatible. The adapter's new `library` action returns inventory plus optional profile/presence/console observations. Optional account API errors do not prevent the installed library from loading. Older deployed companions continue providing installed games; the UI identifies the missing profile capability.

Only bounded display fields enter Firebase receipts. Microsoft access tokens, refresh tokens, Xbox authorization headers, raw profile responses, and XUIDs stay out of those receipts.

## Not complete

- Owned entitlements and Game Pass catalog/account eligibility.
- PlayStation account and console connection.
- Exact matching against the previously approved mockup images, which have not been located.
- Full browser visual review and live Xbox/scene acceptance on the user's equipment.
- User-openable preview URL. The branch has not been deployed to GitHub Pages.

## Validation

Run `node --test tests/hardware-xbox-network-adapter.test.mjs tests/xbox-gaming-snapshot.test.mjs tests/xbox-catalog-art.test.mjs`.

Sixteen tests cover power/launch behavior, wake timing, exact artwork matching/cache/failure, profile normalization, unknown fields on API failure, account versus console state, and receipt field filtering. Syntax checks and isolated DOM navigation checks also pass. Live Microsoft catalog lookup and controller-origin CORS response were checked. Authenticated profile/presence calls require acceptance against the local account.

Browser testing in the current workspace is blocked by the missing Chromium executable and denied browser-download endpoint. No rendered visual approval is claimed.

## API references

- https://learn.microsoft.com/en-us/gaming/gdk/docs/reference/live/rest/json/json-profile
- https://learn.microsoft.com/en-us/gaming/gdk/docs/reference/live/rest/uri/presence/uri-usersmeget
- https://github.com/microsoft/winget-cli/blob/master/src/AppInstallerCommonCore/MSStoreDownload.cpp
