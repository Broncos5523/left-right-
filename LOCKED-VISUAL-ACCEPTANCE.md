# NFL/NBA visual acceptance, Dec 28
The previously approved screenshots are the design authority, rather than generic HTML approximations. Sources: Jason's approved pregame and postgame preview messages and the two approved nine-state transition review PDFs. This checklist does not override existing routing, artwork, authentication, data definitions or the no-production-change gate.

## Reference-specific content
- NFL pregame 32: one Advanced Analytics header; scoring profile with season points scored/allowed bars; defensive matchup with opponent yards/play, third-down stops, red-zone stops; miniature starting-field position fields and reported-start coverage; drive efficiency (yards per drive and TD/FG drives); explosive gains created (20+ yards, pass/rush and allowed); turnover margin and takeaways/giveaways.
- NBA pregame 32: same one-header treatment; possession efficiency (estimated per 100 possessions); scoring mix (2PT/3PT/FT actual points and percent shares); rebounds (offensive, defensive, margin); ball movement (assists / FGM and APG); turnover pressure (margin, opponent and own TO per game); paint and transition scoring bars.
- NFL final 32: final result header; win probability by elapsed game clock; scoring margin and largest lead; average own yard line; points/scoring possessions per drive; 20+ yard gains pass/rush and longest; points off turnovers on ensuing drives. Never fabricate missing play positions or point totals.
- NBA final 32: final score/winner header; away and home offense (3-by-2 FG%, 3PT%, REB, AST, TO, paint points); Four Factors with comparative bars; win probability; score margin chart; situational basketball comparison.
- Each top-left final: exact approved venue art behind two large team marks, winner-side tint, oversized scores, venue centrally above FINAL, names/records under marks, single winner banner. Date and season on top right. No duplicated player stats.
- NFL final wings: the latest approved Sideline supersedes earlier player-centric concepts. Coach portrait, four real turning-point tiles, pass/rush tendencies and net-efficiency cards, tendencies by down, key reported coaching decisions, fourth-down/third-down/red-zone outcomes.
- NBA final wings: coach photo, four real game turning points, shooting tendencies/efficiency, reported coaching decisions and possession metrics; no duplicate player box score.
- Top-right final: headline game review, two oversized credited leaders, period recap and six supporting standout portraits over approved field/court art, not a generic stats grid.
- Final transition: both upper screens celebrate winner, wings show their own team identity and final score, 32-inch presents both scores and final margin; only after confirmed completed status. Tie and overtime remain distinct. No replay of stale transition.

## Verification
For each reference-specific screen, capture the actual HTML/CSS browser render at its physical aspect ratio with recorded ESPN receipts. Compare same fixture teams/event when available. Validate all labels and numbers, clipping, identity, and conditional missing data. Preserve live board URLs, controller assignments, legacy leagues, silent takeovers, and rollback. Re-run consolidated CI. Physical TV browser/network behavior remains a separate verification step.

A passing unit test does not certify visual parity. Obtain Jason's consolidated visual approval before a production deployment.
