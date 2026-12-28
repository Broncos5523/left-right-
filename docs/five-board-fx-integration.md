# Five-board NFL / NBA takeover integration (development only)

Approved December 28, 2026. This package replaces the **full-screen** NFL event effect and introduces the approved NBA major-moment effect. It intentionally does not change existing scoring banners, player hot/cold indicators, lineup/card updates, the live statistics body, team/venue cards, controller assignments, HDMI, scenes, the main game TV, or any other league.

## Existing receivers
Import from the root of each stable receiver parent:

    import { createFiveBoardFX } from './five-board-fx.mjs';
    const fx = createFiveBoardFX({
      mount: document.body,
      league: 'nfl',                  // or 'nba'
      eventId: assignedEventId,
      role: 'top-left',                // top-right, left-wing, right-wing, analytics
      config: {enabled: () => existingEffectEnabled},
      delaySeconds: () => window.ManCaveSync?.delay || 0,
      teamBranding: approvedBrandingMap,
      verifiedLeagueRecord: 100        // NBA only; verify current record before future release
    });
    const stop = fx.startJournal({
      onSnapshot: (summary, packet) => { /* optional existing phase routing */ },
      onError: console.debug
    });

On assignment change or when leaving NFL/NBA, call stop() and fx.dispose(); instantiate only for valid assigned NFL or NBA. Skip the legacy **full-screen** NFL renderer specifically when new five-board opt-in is active; do not disable CFB/NHL or NBA existing per-board banner FX. Calling fx.ingest(packet) on existing shared-journal subscriptions is preferred to a second poll. On eligible NFL games, startJournal automatically subscribes to the existing parent-owned ManCaveRealtimeFeed (SSE or Cloudflare shared path); it uses the provided localReleaseAt/localObservedAt, stops journal requests while push is active, and re-baselines on both handoffs without replaying consumed event IDs. The existing feed's watchdog controls fallback/reconnect. For NBA or unavailable realtime, startJournal uses the shared journal. No new EventSource is created by this module. Never instantiate on the main game TV. The FX is mounted on the stable parent document, so replacing its game-phase iframe cannot restart the effect. Physical wings respect existing cw/ccw rotated team-receiver CSS.

Input packet contract is the existing shared release journal's {summary,seq,releaseAt,localReleaseAt?,recoveryBaseline?}. Release uses ManCaveSharedSports.localAt(releaseAt) plus managed broadcast delay, not local arrival time. Duplicate sequence, assignment mismatch, stale release, historic baseline and recovery baseline are suppressed. New confirmed events consume lower-priority simultaneous events without queuing. A score reversal/removed play cancels a pending event. The renderer aligns short local CSS transitions using elapsed time and removes itself at the original shared-window end. No audio, hardware changes or full-body DOM remounting. Scheduled pregame intro is a 2.3s animation starting 30 seconds before the schedule, only while a recent verified pregame sample exists; late arrivals don't get a replay and delayed games stay pregame. Start-of-period effects are banners with the live body visible. At final/ties/OT and quarter breaks, the shared state supplies actual scores. If shared clock fails, fallback reads support existing phase callback only; unsynchronized five-screen celebrations are withheld until the real shared journal recovers and re-baselines. For local gateway, pass fallbackRead(signal) using existing gateway ESPN proxy if needed.

## Asset policy
The existing approved branding artwork is passed in explicitly at runtime. The map can be league keyed: {nfl:{DEN:{approved:true,primaryLogo,secondaryLogo,cry,color,accent}},nba:{BOS:{...}}}. Without an approved secondary override, the primary logo is used on both screens. No review-only logo from the public research branch is promoted to production. Exact Celtics leprechaun and Denver classic D require authorized existing assets to be supplied through that map. On 192.168.4.27:8794 only teamlogos and headshots ESPN image URLs are rewritten through the existing /espn-image proxy.

The 100-point verified record value is an integration argument, not a permanent factual constant. As verified for release from the 2026–27 official NBA Guide, p.199: https://cdn.nba.com/manage/2026/10/2026-27-NBA-Guide_v2.pdf#page=199. After a record is actually broken, refresh the verified record before any future claim. A threshold crossed by a basket uses actual resulting points/run (e.g. 102 rather than fabricating 101). The preview gallery's mock numbers are illustrative only.

## Triggers and safeguards
- NFL: confirmed score rows with actual credited team and increments, opponent-drive turnovers (including explicit recovery team/end team on muffed punts), pick six dedup, TD plus confirmed same-play or same-clock two-point conversion merged. PAT alone excluded. Blocked punt/kick needs a provider-reported block and known kicking side, no invented blocking player. Defense player only where unique credited roster identity/explicit role exists. Core confirmed scores use actual scoreboard verification.
- NBA: the complete valid scoring chain is required for point/run milestones or clutch detection. Missing/malformed score increments suppress the computed milestones rather than invent points. 40 through 100 by tens, 101+ only when a trusted record value is passed; 15–0, 20–0, 25–0, 30–0 run thresholds crossing on actual reported scores; tie or go-ahead made basket in last 10 seconds regulation/OT; quarter/half buzzer-beater at actual reported 0 plus confirmed end-of-period; confirmed final game-winner is a last decisive go-ahead basket in the last 10 seconds of regulation/OT, not the earlier decisive score of a blowout. Simultaneous signals merge into the highest priority.
- Quarter boundaries require explicit end state or End Period play plus 0, period-start banner requires fresh Q2/Q3/Q4 full clock and no first play. If source has already moved on, skip old animations. A tied confirmed regulation/OT end may announce overtime; a completed tied final is TIE GAME.
- Four screens contain branding only. Opposing wing also celebrates the event team. Only analytics can show a credited visible player. Missing verified actor means logo and actual description instead. Team run has no player. Header and detail typography is responsive, mirrored wing angles follow approved concept.

## Tests
    node --test tests/five-board-fx.test.mjs

Pure tests cover eligible NFL shared realtime subscription, local release clock, cross-source baseline, listener cleanup, NBA journal-only path, trigger thresholds, record conditional, run reset, correct clutch priority and confirmed finals, delayed start and no duplicate recovery baseline, NFL score and turnover verification, PAT exclusion, score correction, shared release and late-window cleanup with fake timers, actor-free branding walls and scoped local image routing. Actual Christmas Denver/Buffalo summary (401873142) extracted all nine scoring events (Pat Bryant touchdown with two-point conversion merged) and three opponent fumble recoveries (Pat Surtain II, Amani Hooker, Mitchell Fraboni) without synthetic locations or players. Browser layout and real physical TV sync require parent integration QA before publication.
