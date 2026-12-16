# Upper-screen integration staging

Branch only; not a production cutover. The existing analytics, wing, controller, Harmony and cable files are untouched.

## Receiver URLs (after a staging deployment)
- upper-screen-integrated-review.html?side=top-left
- upper-screen-integrated-review.html?side=top-right

Both read the existing analytics assignment, and check both wing assignments to distinguish the full GTA scene from a standalone map. Sports route to the existing locked review boards. The five static scenes and GTA use the 12 explicit pending artwork slots in review-data/upper-scene-artwork-v1.json. Only approved full-width images with matching SHA-256 and dimensions are displayed. No image stretch, substitute, or write to Firebase.

The separate FX adapter retains the current production engine's shared feed, detection, deduplication, delay and cancellation behavior. Overlay presentation uses the approved master animation functions inside a shadow root. Right-side branding is withheld if a distinct secondary logo is not approved; the optional reviewLogos=1 flag permits only inspected review images. No changes to legacy FX renderers. Existing engine currently uses 8 seconds for football/ordinary NHL goals, 5 for NHL power-play and 10 for hat tricks, conflicting with the documented universal 8-second design; resolve before production. Single-room siren audio and manual FX test delivery to upper screens are not implemented in this slice. The approved dark-turf mockup has not yet been ported to the live field renderer. Live and physical TV acceptance remain pending; automated tests cover routing and artwork gates, not full live behavior. No writes to controller or hardware.

## Artwork handoff
For each scene add upper-left and upper-right files under assets/scenes/<scene-id>/ and set the manifest entry status to approved, path, original width, height, and SHA-256 (lowercase). Never mark an image approved without Jason's approval. No modification of original artwork. The controller's existing scene activation and restoration remain authoritative.
