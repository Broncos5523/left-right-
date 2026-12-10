# Command Center 2.0 — coverage and verification

Review date: December 10, 2026 (Eastern). Status: **working review build; production replacement is not approved and has not occurred.**

The review preserves the approved Command Center logo, existing television URLs and original shared board files. A separate review entry point opens the existing authenticated Firebase and Xfinity command paths. The database readback is deliberately distinguished from physical television playback.

## What is implemented and checked

- Seven-sport score/schedule integration; complete reported team and player tables; game leaders, available headshots, starter/active/on-ice source flags, play explorer, scoring flow, injuries, news, standings, odds and available probability series. Missing fields remain unavailable.
- Basketball shot charts and player/team filters, four factors, effective FG%, estimated true shooting and possessions. Football drive summaries and down/distance/play-success analysis. NHL official-event possession intelligence, event-location zone share, takeaways/giveaways and guarded model xG estimates. MLB pitch/strike-zone and measured movement tables with pitcher filtering.
- Existing approved Analytics Center layouts can be opened inside the controller. Data-derived measures are labeled with their methods; tracking-only lineup performance, possession time and unavailable measurements are not invented.
- Universal indexed historical search retains separate provider IDs. Career/season tables, career charts, franchise research, original MLB/NHL drafts and records, NFL draft classes, bounded counting-stat record tables, ABA seasons, Hall of Legends, current home-venue lookup and official rulebook references are connected.
- Manual saved presets capture without sending and restore the four saved board assignments through the existing command transport. Existing automatic scoring celebrations and synchronization logic are preserved.
- Compact search buckets and season roster payloads avoid downloading the entire historical index at startup.

## Historical coverage actually present

| Archive | Verified scope | Limits |
|---|---|---|
| MLB | 24,015 player IDs; 202 franchise identities; 1871–2025 | Fields, leagues and eras vary; this is not a claim of complete records for every historical field |
| NFL statistics | 11,368 player IDs; 1999–2025; team results from 1920 | Earlier individual season statistics remain incomplete |
| Pro football rosters | 142,778 source rows; 2,448 team-seasons; 1920–2026 | 72,362 source identities include season-scoped records, not unique people; no career linking by name |
| NFL draft snapshots | 12,927 selections, 1980–2026; 11,173 source player IDs | Reported career snapshots, not a replacement for missing per-season statistics; undrafted and earlier classes incomplete |
| NBA expanded careers | 4,968 canonical NBA player IDs; records starting with 1946–47 | Early BAA/NBA and defunct-franchise coverage remain partial; modern NBA Stats rows replace overlapping source box-score sums |
| WNBA | 1,209 player IDs; 1997–2026 | Source season type remains reported where regular/postseason identity was not retained |
| NCAA Football | 58,313 published source IDs; 2004–2025 | Earlier individual statistics incomplete; early team identities are not early player statistics |
| NCAA Men's Basketball | 79,039 published source IDs; 2003–2026 | Earlier individual statistics incomplete; source field/type coverage varies |
| NHL | Official career, season, franchise, roster and awards APIs | Availability varies by endpoint and era; no unsupported total-player count asserted |
| AFL / AAFC | Existing 117 team-season rosters and all 14 championship results retained | Individual career and season statistics remain incomplete |
| ABA | All nine seasons, 95 team-seasons, champions and reported arenas | Individual statistics and comprehensive franchise continuity remain incomplete |
| NFL Next Gen | Released passing/rushing/receiving summaries, 2016–2026 | Weekly/season source aggregates; not live player tracking for the selected game |

Published college player counts include 31 obvious aggregate `Team` identities; those records are retained in the archive and excluded from player search. Identity counts across providers must never be added as unique people.

## Accuracy repairs and representative cases

- The NBA raw source sums Wilt Chamberlain to **31,417**, versus the official reference **31,419**. The import now succeeds while retaining an explicit discrepancy; it does not silently add two points.
- Raw NBA source player rows cover only one game in 2021–22. The expanded archive chooses modern NBA Stats season totals for overlapping canonical player/year/type groups. LeBron James's 2021–22 total is 1,695 points, from that modern source. Early gaps remain.
- Michael Jordan: 32,292 regular-season points. Bill Russell: 14,522. These source checks are enforced by the import.
- WNBA and NCAA basketball totals previously omitted `totals:points` and related counting fields. The correction matches Diana Taurasi's 10,646 points/1,447 threes and Stephen Curry's 2,635 college points/414 threes. Averages and percentages are never added as career totals.
- David Ortiz: 541 career HR; Boston franchise leader Ted Williams: 521 Boston HR; 2004 Boston roster includes Ortiz.
- Wayne Gretzky: 2,857 NHL regular-season points and 382 playoff points; official Boston franchise and season cases also checked.
- 1920 Canton roster includes Jim Thorpe; 1946 Cleveland includes Otto Graham; 1960 Denver includes Frank Tripucka; 1998 Denver includes John Elway. The roster presence itself does not establish appearances or statistics.
- First/final ABA championship cases: 1968 Pittsburgh Pipers and 1976 New York Nets.
- 58 source GSIS IDs contain conflicting birth dates. Their roster rows are kept separately and flagged in the manifest. No disputed cross-season identity is inferred.

## Verification evidence

[Consolidated passing workflow](https://github.com/Broncos5523/left-right-/actions/runs/48511964406)

| Check | Observed result | Practical boundary |
|---|---|---|
| Automated data/logic checks | 32 Node checks + 3 Python checks passed | Representative cases and invariants, not proof of every published row |
| Seven public sports feeds | Scoreboards, summaries, news, standings and leaders returned successfully | Source retrieval time is not upstream freshness; NHL sample has no win-probability series |
| Mobile Chromium and WebKit | Both passed at 390×844 | Browser emulation, not a physical iPhone benchmark |
| Actual seven-sport summary rendering | Deep statistics, analytics and plays rendered; no tested horizontal overflow or JS errors | Recorded actual provider responses were replayed for deterministic browser checks |
| Search and research | Ortiz, Denver, ABA first/final seasons, Taurasi leaders, venue identity and early roster cases passed | Historical coverage remains bounded as above |
| Controller sends and presets | Actual existing handlers saved away-left/home-right, analytics and presets through test transport | Firebase transport was mocked; authenticated production writes were not performed |
| Live Cloudflare receiver | Connected to Firebase, read saved rotation assignment and displayed an approved board | Public read path; physical TV playback and authenticated controller writes remain unverified |
| Xfinity Worker / NHL relay | Public health endpoint succeeded; NHL relay returned requested ESPN and NHL identities | Health/read success does not prove cable tuning or remote playback |
| Stale data | Failed refresh retained the last data and visibly marked it stale | Outage test was controlled |
| Video player | Muted inline playback, skip and audio-button cleanup passed in both engines | A synthetic codec test clip was used; this is not the requested cinematic footage |
| Approved 28-board audit | In progress in the separate board repository | NFL standings/bracket inconsistency found and under investigation |

Browser evidence is retained as workflow artifacts. The test transport records zero unintended external write requests.

## Remaining blockers and external limits

**THE AWAKENING is not complete.** HeyGen ID `b7095049ccb85244ad0ff7fb7439ac61` was not found in the connected account. No verified cinematic footage or usable original room-reference photograph was recovered. The intro uses the approved logo while video is unavailable. No paid generation or subscription was initiated. A room reference and a confirmed free generation route are needed to produce the requested accurate moving footage.

**Production write/playback verification is not complete.** The cloud controller is signed out of Firebase. The live receiver read path is verified, but test-transport success is not authenticated command acceptance, cable tuning or physical television playback.

**NFL standings/bracket board needs a data correction.** The live board's current division records disagreed with its early-season bracket records (for example, Denver 9–3 in the division table versus 2–2 in the bracket's hunt section). The affected surface is the NFL Page 1 standings/bracket board. Its approved design remains untouched. This blocks an unqualified all-boards-verified claim.

**All-era encyclopedia coverage is still partial.** Full pre-1999 NFL individual seasons, AFL/AAFC individual statistics, early NCAA careers, ABA individual statistics, early/defunct NBA records, historical coaching/retired-number/draft/awards completeness and all historical games have not been recovered as complete permitted structured archives. Records existing somewhere does not establish a complete redistributable database. Sports Reference remains a linked research source; no restricted wholesale scrape was imported. A mirrored source's license claim does not resolve upstream redistribution rights.

These are not described as statistics that never existed. Some measurements were not recorded historically; other records exist but are not yet recovered in a complete, verified and permitted structured source.

## Deployment preparation

The original controller is backed up at `backup/command-center-before-2-20261210`, based on `20585836e6f6c1f4706d1c2f2d0c718b5facbb4f`. Work is retained on `command-center-2-final-review`. The production preparation script defaults to a dry run and creates a timestamped local backup before any explicitly approved entry-point activation; it never commits, pushes or deploys by itself.

A separate preview adds new files and archive directories. It does not replace the original controller, change television URLs or modify approved artwork. Corrected WNBA/college counting values are applied by the review reader and a separate leaders index; existing production archive files are preserved when the preview is published.

Production replacement remains withheld pending resolution of the blockers, final validation and the user's final approval.

## Primary data sources

- [SportsDataverse](https://github.com/sportsdataverse) and [NBA Stats archive](https://github.com/sportsdataverse/hoopR-nba-stats-data)
- [nflverse data and source licenses](https://github.com/nflverse/nflverse-data)
- [SABR Lahman](https://sabr.org/lahman-database/)
- [Official NHL player and game services](https://www.nhl.com/)
- [MLB Stats API](https://statsapi.mlb.com/)
- Eoin Moore source manifests retain the Kaggle dataset version, original file hashes and CC0 provenance.
- ABA source revisions and CC BY-SA attribution are retained in its manifest and season records.
