# Broncos Legends deployment checkpoint

Artwork is approved and must be imported byte for byte. Do not regenerate or transform it.

Integration is based on production commit `5de268fdee45fee4ebb7c59e03b63611abf13744`, preserving the newer Greatest Moments board, GTA gallery, Leonida Map, sports boards, Firebase paths, and existing URLs.

The controller supports Random Rotation (all 50, no repeats per cycle), Individual Legend, and Custom Rotation. The default duration is 30 seconds. Only checked wing TVs receive commands; every player maintains its own shuffle. Posters use complete-image fit over a blurred matching edge fill, with crossfades, upcoming image preloading, and failed-load recovery.

## Artwork transfer status

The uploaded `broncos-legends-originals-handoff.zip` contains 23 original posters and a 50-name inventory. All 23 included posters passed ZIP CRC, image integrity, unique hash, dimensions, and SHA256 checks against that inventory. They were uploaded directly to GitHub and their returned Git blob hashes matched the local original bytes exactly. No artwork was decoded and rewritten, resized, cropped, or recompressed.

The handoff archive does not contain the other 27 original posters or the approved controller banner. Its README explicitly identifies that shortfall. `broncos-legends-missing-assets.json` lists the exact missing IDs and paths. `broncos-legends-inventory.json` preserves the supplied inventory and source hashes for the 23 included files.

All 50 playback manifest entries remain unpublished until the complete original collection and approved banner are verified. Production has not been changed. The original complete/split archives from the prior conversation are still unavailable. The remaining 27 posters and banner can be supplied together in one ZIP; the 23 posters already uploaded do not need to be sent again.

## Completed verification

The GitHub browser workflow passed controller gating, all 50 synthetic thumbnails, random/static/custom selections, selected-TV isolation, both wing receivers, portrait rotation geometry, a full 50-poster shuffle cycle, boundary repeat prevention, individual hold, custom subsets, and failed-image recovery. Existing Board Library and live wing compatibility checks also passed. Firebase writes and images were mocked; these checks do not claim playback of the incomplete original collection on physical TVs.

The archive importer also passed synthetic valid-import, changed-poster rejection, unexpected-path rejection, and invalid-controller-anchor checks. Invalid inputs were rejected before project files changed.

## Import and release

1. Import the consolidated ZIP or both checksum-verified split ZIPs with `python3 scripts/import-broncos-legends.py`.
2. Run `python3 scripts/import-broncos-legends.py --verify-published` to verify every published path against its original checksum.
3. Run the Broncos Legends integration workflow and existing Board Library/wing regressions. Browser tests use synthetic fixtures and mocked Firebase; they do not write to real TVs.
4. Compare against production again before merging. Resolve changes onto the latest production content.
5. Deploy through the existing repository publishing path and verify all 50 production URLs and the approved PNG banner.

## Third portrait receiver

Inspected `Broncos5523/Man-Cave-28-page-`, including `cloud-28/tv3-remote.js` and its staging build. It currently accepts sports boards, wrestling, Upcoming, Live Lookin, and Leonida Map; it does not support `broncos-legends`. Adding it requires a separate Cloudflare build/deployment. It is deliberately not offered by the Legends picker until that receiver is updated and verified. Its current setup is unchanged.
