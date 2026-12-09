# Broncos Legends deployment checkpoint

Artwork is approved and must be imported byte for byte. Do not regenerate or transform it.

Integration is based on production commit `5de268fdee45fee4ebb7c59e03b63611abf13744`, preserving the newer Greatest Moments board, GTA gallery, Leonida Map, sports boards, Firebase paths, and existing URLs.

The controller supports Random Rotation (all 50, no repeats per cycle), Individual Legend, and Custom Rotation. The default duration is 30 seconds. Only checked wing TVs receive commands; every player maintains its own shuffle. Posters use complete-image fit over a blurred matching edge fill, with crossfades, upcoming image preloading, and failed-load recovery.

## Remaining blocker

The original archive is not available in the current Work workspace or accessible saved files. The prior conversation referenced `sandbox:/mnt/data/broncos-legends-complete-50.zip` and the two split bundles. The consolidated archive must be attached before actual artwork transfer, full checksum verification, and production deployment. All 50 manifest entries remain unpublished until that import succeeds.

## Import and release

1. Import the consolidated ZIP or both checksum-verified split ZIPs with `python3 scripts/import-broncos-legends.py`.
2. Run `python3 scripts/import-broncos-legends.py --verify-published` to verify every published path against its original checksum.
3. Run the Broncos Legends integration workflow and existing Board Library/wing regressions. Browser tests use synthetic fixtures and mocked Firebase; they do not write to real TVs.
4. Compare against production again before merging. Resolve changes onto the latest production content.
5. Deploy through the existing repository publishing path and verify all 50 production URLs and the approved PNG banner.

## Third portrait receiver

Inspected `Broncos5523/Man-Cave-28-page-`, including `cloud-28/tv3-remote.js` and its staging build. It currently accepts sports boards, wrestling, Upcoming, Live Lookin, and Leonida Map; it does not support `broncos-legends`. Adding it requires a separate Cloudflare build/deployment. It is deliberately not offered by the Legends picker until that receiver is updated and verified. Its current setup is unchanged.
