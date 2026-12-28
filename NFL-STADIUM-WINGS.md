# NFL stadium wings v1

Opt-in presentation for the existing NFL six-player wings. No selection, scoring, or possession engine was changed. Assets are unchanged copies of the 32 supplied team stadium images; their 384×512 source resolution remains a visible quality limit.

## Review and enable

Open `nfl-stadium-wing-review.html` for a phone-friendly matchup picker using the actual renderer. It never sends assignments to TVs.

On a build hosting this branch, append `wingArt=stadium-v1` to each existing left.html/right.html receiver URL. Keep existing assignment/controller parameters. The receiver forwards the setting only for NFL. Remove that parameter to return to the original appearance. Existing production URLs do not opt in automatically.

Direct renderer: `team-board.html?sport=nfl&team=Indianapolis%20Colts&eventId=401873145&side=right&tv=1&wingArt=stadium-v1&stadiumPreview=1`. This is recorded game data, not a current live game. Remove stadiumPreview for normal live-only behavior. Pre/postgame stay on their existing presentation.

The module reads existing score/header/possession state and moves the existing timeout/challenge indicators without replacing them. It never fetches game data. The stadium loads once per selected team; load failures retain the original layout. No player or statistic is invented when upstream data is absent.

## Validation

- Chromium comparison with a recorded ESPN live snapshot: identical six player/stat rows before and after.
- Existing ESPN roster and all six selected headshots plus team logo loaded; CDN files were retrieved unchanged through a second network route because this browser environment cannot reach the CDN directly.
- Stable portrait image elements across unchanged polling, one stadium request per team, no overflow at 540×960, 720×1280, and 1080×1920.
- Defense label follows existing possession state; pregame and postgame restore the original presentation.
- Actual left/right receiver pages forwarded the NFL flag and correctly filled a 1280×720 rotated display using a mocked read-only assignment source.
- JavaScript syntax passed. Physical TV appearance remains to be reviewed. The redesign stays opt-in.
