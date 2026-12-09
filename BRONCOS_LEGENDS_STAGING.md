# Broncos Legends deployment checkpoint

Artwork is approved and must be imported byte for byte. Do not regenerate or transform it.

Integration is based on production commit `5de268fdee45fee4ebb7c59e03b63611abf13744`, preserving the newer Greatest Moments board, GTA gallery, Leonida Map, sports boards, Firebase paths, and existing URLs.

The controller supports Random Rotation (all 50, no repeats per cycle), Individual Legend, and Custom Rotation. The default duration is 30 seconds. Only checked wing TVs receive commands; every player maintains its own shuffle. Posters fill the entire portrait viewport, with crossfades, upcoming image preloading, and failed-load recovery. The 13 wider 1024×1536 originals scale vertically to fill 9:16 without cropping their text or artwork; the 37 originals already near 9:16 keep their intended fit. The original image files remain byte-identical.

## Artwork transfer status

All 50 approved portrait posters (45 players and five coaches) and the approved 1774×887 PNG controller banner are present. The originals were recovered from the handoff and both approved split archives. The split ZIP checksums match the expected SHA256 values:

- `broncos-legends-upload-1.zip`: `4c3510888c670b798781df08385caa1e489da0ae18819ea32d9315d5f6b56739`
- `broncos-legends-upload-2.zip`: `d3c08723a571b9385e4e1323e4b383cd691bd4a444896e120f6fcb658e0e8c66`

ZIP CRC, image integrity, unique poster hashes, dimensions, and all 51 source SHA256 checks passed. Every direct binary upload returned the exact expected Git blob hash. Artwork was imported byte for byte, without regeneration, resizing, cropping, or recompression.

All 50 manifest entries are published. `broncos-legends-inventory.json` records the complete collection and original hashes; `broncos-legends-checksums.sha256` verifies every poster and the approved banner; `broncos-legends-missing-assets.json` has no missing entries. The repository release and production URL verification remain the final steps.

## Completed verification

The GitHub browser workflow passed controller gating, all 50 synthetic thumbnails, random/static/custom selections, selected-TV isolation, both wing receivers, portrait rotation geometry, a full 50-poster shuffle cycle, boundary repeat prevention, individual hold, custom subsets, and failed-image recovery. Existing Board Library and live wing compatibility checks also passed. Firebase writes and images were mocked; these checks do not claim playback on physical TVs.

The archive importer also passed synthetic valid-import, changed-poster rejection, unexpected-path rejection, and invalid-controller-anchor checks. Invalid inputs were rejected before project files changed.

## Import and release

1. Originals are imported. Future imports must use the consolidated ZIP or both checksum-verified split ZIPs with `python3 scripts/import-broncos-legends.py`.
2. Run `python3 scripts/import-broncos-legends.py --verify-published` to verify every published path against its original checksum.
3. Run the Broncos Legends integration workflow and existing Board Library/wing regressions. Browser tests use synthetic fixtures and mocked Firebase; they do not write to real TVs.
4. Compare against production again before merging. Resolve changes onto the latest production content.
5. Deploy through the existing repository publishing path. The published-collection workflow checks all 50 production URLs and the approved PNG banner against their original SHA256 hashes, decodes every thumbnail in the mobile picker, and exercises both production wing receivers using mocked Firebase only.

## Third portrait receiver

`Broncos5523/Man-Cave-28-page-` adds the same random, individual, and custom Legends protocol to the existing `screens/third` receiver. Its fixed Cloudflare URL and CCW stage geometry remain in place. It reuses the published original posters and player, with complete-image fit.

After the deployed receiver check passes, the controller offers Left Wing, Right Wing, and 32″ Portrait Onn. Sending to the third TV alone uses the established direct `screens/third` write; mixed selections update only the checked screen keys. Each player shuffles independently. Tests use mocked Firebase; physical TV playback requires an on-device check.

