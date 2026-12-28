# NFL stadium wings v1

Opt-in presentation for the existing NFL six-player wings. No selection, scoring, or possession engine was changed. Assets are unchanged copies of the 32 supplied team stadium images; their 384×512 source resolution remains a visible quality limit.

## Review and enable

On a build hosting this branch, append `wingArt=stadium-v1` to each existing left.html/right.html receiver URL. Keep existing assignment/controller parameters. The receiver forwards the setting only for NFL. Remove that parameter to return to the original appearance. Existing production URLs do not opt in automatically.

Direct renderer: `team-board.html?sport=nfl&team=Indianapolis%20Colts&eventId=401873145&side=right&tv=1&wingArt=stadium-v1&stadiumPreview=1`. This is recorded game data, not a current live game. Remove stadiumPreview for normal live-only behavior. Pre/postgame stay on their existing presentation.

The module reads existing score/header/possession state and moves the existing timeout/challenge indicators without replacing them. It never fetches game data. The stadium loads once per selected team; load failures retain the original layout. No player or statistic is invented when upstream data is absent.

## Validation

Browser comparison with a recorded ESPN live snapshot: same six player/stat rows before and after; local stadium loaded; no horizontal overflow at 540×960; postgame restores original layout. Headshots/logos were blocked in the offline fixture run, so their asset delivery and TV appearance still need a connected device review. JavaScript syntax check passed. No production deployment.
