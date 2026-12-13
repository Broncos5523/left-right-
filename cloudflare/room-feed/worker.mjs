/* Public sports data only. No Firebase, Xfinity, microphone or account tokens. */
import {bundleForEspn, readJson} from '../specialist-preview/nhl-bundle.mjs';
import {CoreRoomShadow} from '../specialist-preview/core-room-shadow.mjs';
import {NhlGoalShadow} from '../specialist-preview/nhl-goal-shadow.mjs';
import {ScoreboardLatencyShadow} from '../specialist-preview/scoreboard-latency-shadow.mjs';
import {MlbScoreShadow} from '../specialist-preview/mlb-score-shadow.mjs';
import {NbaScoreShadow} from '../specialist-preview/nba-score-shadow.mjs';
const nbaShadowRoute=url=>/^\/nba-score-shadow\/(\d{5,15})$/.exec(url.pathname);
const mlbShadowRoute=url=>/^\/mlb-score-shadow\/(\d{5,15})$/.exec(url.pathname);
const scoreShadowRoute=url=>/^\/score-shadow\/(nfl|cfb|nba|cbb|wnba|nhl|mlb)\/(\d{5,15})$/.exec(url.pathname);
const nhlShadowRoute=url=>/^\/nhl-goal-shadow\/(\d{5,15})$/.exec(url.pathname);
const scoreFailure=(error,route)=>{const raw=String(error?.shadowCode||'unknown');const reason=/^(?:(?:summary|alternative)_(?:http_\d{3}|size_limit|identity|timeout|request_failed)|game_missing|identity|invalid_source|unknown)$/.test(raw)?raw:'unknown';return json({ok:false,error:route,reason,fastEvents:false},503);};
const shadowRoute = url => /^\/core-shadow\/(nba|nfl)\/(\d{5,15})$/.exec(url.pathname);
const officialRoute = url => /^\/nhl-official\/(\d{5,15})$/.exec(url.pathname);
export const SPORTS = Object.freeze({
  nfl: 'football/nfl', cfb: 'football/college-football',
  nba: 'basketball/nba', cbb: 'basketball/mens-college-basketball',
  wnba: 'basketball/wnba', nhl: 'hockey/nhl', mlb: 'baseball/mlb'
});
const ORIGIN = 'https://broncos5523.github.io';
const LIVE_POLL = 4000, IDLE_POLL = 60000, RELEASE_LEAD = 6500;
const MAX_SOURCE_BYTES = 1500000, MAX_JOURNAL_BYTES = 6000000;
const enc = new TextEncoder();
const validGame = (league, event) => Object.hasOwn(SPORTS, league) && /^\d{5,15}$/.test(event);

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {status, headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': ORIGIN,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Accept', 'Vary': 'Origin',
    'X-Content-Type-Options': 'nosniff'
  }});
}

function parseRoute(url) {
  const match = /^\/(feed|sync|fx)\/([a-z]+)\/(\d{5,15})$/.exec(url.pathname);
  if (!match || !validGame(match[2], match[3])) return null;
  const cursor = url.searchParams.get('since') || '0';
  if (!/^\d{1,16}$/.test(cursor) || !Number.isSafeInteger(Number(cursor))) return null;
  return {kind: match[1], league: match[2], event: match[3], since: Number(cursor)};
}

async function readSource(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const response = await fetch(url, {signal: controller.signal, redirect: 'manual',
      headers: {Accept: 'application/json'}});
    if (!response.ok || !response.headers.get('content-type')?.includes('json')) throw Error('source_response');
    if (Number(response.headers.get('content-length')) > MAX_SOURCE_BYTES) throw Error('source_size');
    const reader = response.body.getReader();
    const chunks = []; let size = 0;
    try {
      for (;;) {
        const {done, value} = await reader.read(); if (done) break;
        size += value.byteLength;
        if (size > MAX_SOURCE_BYTES) { await reader.cancel(); throw Error('source_size'); }
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }
    const bytes = new Uint8Array(size); let at = 0;
    for (const chunk of chunks) { bytes.set(chunk, at); at += chunk.byteLength; }
    return JSON.parse(new TextDecoder().decode(bytes));
  } finally { clearTimeout(timer); }
}

function verified(raw, event, source, league) {
  const summary = source === 'espn-cdn' ? (raw?.gamepackageJSON || raw?.gamePackage || raw) : raw;
  const competition = summary?.header?.competitions?.[0];
  const teams = competition?.competitors;
  if (league && summary?.header?.league?.slug && summary.header.league.slug !== SPORTS[league].split('/').at(-1)) throw Error('source_league');
  if (String(summary?.header?.id) !== event ||
      !['pre', 'in', 'post'].includes(competition?.status?.type?.state) ||
      !Array.isArray(teams) || teams.length !== 2 ||
      teams.some(t => !/^\d+$/.test(String(t?.team?.id))) ||
      String(teams[0].team.id) === String(teams[1].team.id)) throw Error('source_identity');
  if (competition.status.type.state !== 'pre' &&
      !Array.isArray(summary.plays) && !Array.isArray(summary.scoringPlays) &&
      (!summary.drives || typeof summary.drives !== 'object')) throw Error('source_plays');
  return summary;
}

// Use the same validated public Summary/CDN alternatives as the normal feed.
// This is game identity only; never substitute ESPN plays for official NHL stats.
async function specialistSummary(league,event){
 const sport=SPORTS[league];
 const sources=[
  ['espn-summary','https://site.api.espn.com/apis/site/v2/sports/'+sport+'/summary?event='+event],
  ['espn-cdn','https://cdn.espn.com/core/'+sport.split('/').at(-1)+'/playbyplay?gameId='+event+'&xhr=1']
 ];
 for(const [source,url] of sources){
  try{return verified(await readSource(url),event,source,league);}catch{}
 }
 throw Error('NHL identity source unavailable');
}
// Stable ordering avoids publishing a new event just because object keys moved.
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  }
  return value;
}
async function fingerprint(value) {
  const bytes = await crypto.subtle.digest('SHA-256', enc.encode(JSON.stringify(canonical(value))));
  return Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('');
}

function journalBound(records) {
  const result = records.slice(-6);
  while (result.length > 1 && enc.encode(JSON.stringify(result)).byteLength > MAX_JOURNAL_BYTES) result.shift();
  return result;
}

/** Globally one instance per league:event, with SQLite-backed persistent state. */
export class GameFeed {
  constructor(ctx) {
    this.ctx = ctx;
    this.saved = null;
    this.attemptAt = -Infinity;
    this.validatedAt = 0;
    this.failures = 0;
    this.source = null;
    this.inflight = null;
    this.official = {event: null, until: 0, packet: null, inflight: null};
    this.shadow = new CoreRoomShadow({read:readJson});
    this.scoreShadow=new ScoreboardLatencyShadow({read:readJson});
    this.mlbShadow=new MlbScoreShadow({read:readJson});
    this.nbaShadow=new NbaScoreShadow({read:readJson});
    this.nhlShadow=new NhlGoalShadow({read:url=>url.startsWith('https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/summary?event=')?specialistSummary('nhl',new URL(url).searchParams.get('event')):readJson(url)});
    this.ready = ctx.blockConcurrencyWhile(async () => {
      this.saved = await ctx.storage.get('journal') || null;
      // A restored journal must be revalidated before it can be called current.
    });
  }

  async refresh(league, event) {
    await this.ready;
    if (this.saved && (this.saved.league !== league || this.saved.event !== event)) throw Error('object_identity');
    if (this.inflight) return this.inflight;
    const state = this.saved?.history.at(-1)?.summary?.header?.competitions?.[0]?.status?.type?.state;
    const interval = this.failures ? Math.min(30000, LIVE_POLL * 2 ** (this.failures - 1)) :
      (state === 'pre' || state === 'post' ? IDLE_POLL : LIVE_POLL);
    if (Date.now() - this.attemptAt < interval) return;
    this.attemptAt = Date.now();
    this.inflight = this.poll(league, event);
    try { await this.inflight; } finally { this.inflight = null; }
  }

  async poll(league, event) {
    const sport = SPORTS[league];
    const sources = [
      ['espn-summary', 'https://site.api.espn.com/apis/site/v2/sports/' + sport + '/summary?event=' + event],
      ['espn-cdn', 'https://cdn.espn.com/core/' + sport.split('/').at(-1) + '/playbyplay?gameId=' + event + '&xhr=1']
    ];
    for (const [source, url] of sources) {
      let summary;
      try { summary = verified(await readSource(url), event, source, league); }
      catch { continue; }
      // Storage errors must fail the whole request, never publish an uncommitted
      // sequence or switch providers to hide a persistence failure.
      const digest = await fingerprint(summary);
      const now = Date.now();
      if (digest !== this.saved?.digest || source !== this.saved?.source) {
        const previous = this.saved?.history || [];
        const seq = Math.max(now, (previous.at(-1)?.seq || 0) + 1);
        const snapshot = {seq, releaseAt: seq + RELEASE_LEAD, source, summary};
        const saved = {league, event, digest, source, history: journalBound([...previous, snapshot])};
        await this.ctx.storage.put('journal', saved);
        this.saved = saved;
      }
      this.source = source;
      this.validatedAt = now;
      this.failures = 0;
      return;
    }
    this.failures++;
  }

  // Separate object namespace and cache; never modifies the coordinated journal.
  async officialNhl(event) {
    await this.ready;
    const cache = this.official;
    if (cache.event && cache.event !== event) return json({ok:false,error:'object_identity'},503);
    cache.event = event;
    if (!cache.inflight && Date.now() >= cache.until) {
      cache.inflight = (async () => {
        try {
          const summaryUrl='https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/summary?event='+event;
          const bundle = await bundleForEspn(event, url=>url===summaryUrl?specialistSummary('nhl',event):readJson(url));
          const observedAt = Date.now();
          cache.packet = {...bundle,observedAt};
          cache.until = observedAt + (['OFF','FINAL'].includes(bundle.play.gameState) ? 60000 : 15000);
        } catch (error) {
          console.warn('Official NHL upstream failed:', String(error?.message || error).slice(0,200));
          cache.packet = null;
          const message=String(error?.message||'');
          const http=/^Upstream HTTP (\d{3})$/.exec(message);
          cache.reason=http?'official_http_'+http[1]:message==='NHL identity source unavailable'?'identity_source_unavailable':message==='Source too large'?'size_limit':message==='Upstream non-JSON response'?'non_json':'official_source_unavailable';
          cache.until = Date.now() + (http&&['403','429'].includes(http[1])?300000:30000);
        }
      })().finally(() => {cache.inflight = null;});
    }
    if (cache.inflight) await cache.inflight;
    return cache.packet ? json(cache.packet) : json({ok:false,error:'official_nhl_unavailable',reason:cache.reason||'unknown'},503);
  }

  async fetch(request) {
    const url = new URL(request.url);
    const official = officialRoute(url);
    if (official && request.method === 'GET') return this.officialNhl(official[1]);
    const nbaShadow=nbaShadowRoute(url);
    if(nbaShadow&&request.method==='GET'){try{return json(await this.nbaShadow.get(nbaShadow[1]));}catch(e){return scoreFailure(e,'nba_score_shadow_unavailable');}}
    const mlbShadow=mlbShadowRoute(url);
    if(mlbShadow&&request.method==='GET'){try{return json(await this.mlbShadow.get(mlbShadow[1]));}catch(e){return scoreFailure(e,'mlb_score_shadow_unavailable');}}
    const scoreShadow=scoreShadowRoute(url);
    if(scoreShadow&&request.method==='GET'){try{return json(await this.scoreShadow.get(scoreShadow[1],scoreShadow[2]));}catch(e){return scoreFailure(e,'score_shadow_unavailable');}}
    const nhlShadow=nhlShadowRoute(url);
    if(nhlShadow&&request.method==='GET'){try{return json(await this.nhlShadow.get(nhlShadow[1]));}catch{return json({ok:false,error:'nhl_goal_shadow_unavailable',fastEvents:false},503);}}
    const shadow=shadowRoute(url);
    if(shadow && request.method==='GET'){
      try{return json(await this.shadow.get(shadow[1],shadow[2]));}
      catch(e){const code=String(e?.shadowCode||'invalid_source');const reason=/^(?:(?:core|summary|scoreboard)_(?:http_\d{3}|non_json|size_limit|timeout|no_plays|identity|request_failed)|invalid_source|unknown)$/.test(code)?code:'unknown';return json({ok:false,error:'core_shadow_unavailable',reason,fastEvents:false},503);}
    }
    const route = parseRoute(url);
    if (!route || request.method !== 'GET') return json({ok: false, error: 'invalid_request'}, 400);
    try {
      await this.refresh(route.league, route.event);
      const now = Date.now();
      const history = this.saved?.history || [];
      const latest = history.at(-1);
      const live = latest?.summary?.header?.competitions?.[0]?.status?.type?.state === 'in';
      const fresh = this.validatedAt > 0 && now - this.validatedAt <= (live ? 15000 : 90000);
      if (!latest || !fresh || this.failures) return json({ok: false, league: route.league,
        event: route.event, serverNow: now, error: 'sports_source_unavailable', retryAfterMs: 15000}, 503);
      const previous = history.find(s => s.seq === route.since);
      const reset = route.since > 0 && (route.since < history[0].seq || route.since > latest.seq ||
        (previous && previous.source !== latest.source));
      const snapshots = route.since && !reset ? history.filter(s => s.seq > route.since) : [latest];
      const common = {ok: true, league: route.league, event: route.event, serverNow: now,
        latestSeq: latest.seq, snapshotValidatedAt: this.validatedAt, baseline: !route.since || reset,
        reset, pollAfterMs: live ? LIVE_POLL : IDLE_POLL,
        provider: {source: this.source, mode: this.source === 'espn-cdn' ? 'fallback' : 'primary',
          lastSuccessAt: this.validatedAt, fastEvents: false}};
      return route.kind === 'sync' ? json({...common, ...latest}) : json({...common, snapshots});
    } catch {
      return json({ok: false, league: route.league, event: route.event,
        serverNow: Date.now(), error: 'sports_feed_unavailable', retryAfterMs: 15000}, 503);
    }
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('origin');
    if (origin && origin !== ORIGIN) return json({ok: false, error: 'origin_not_allowed'}, 403);
    if (!['GET', 'OPTIONS'].includes(request.method)) return json({ok: false, error: 'method_not_allowed'}, 405);
    if (url.pathname === '/clock' && request.method === 'GET') return json({serverNow: Date.now()});
    if (url.pathname === '/health' && request.method === 'GET') return json({ok: true,
      service: 'man-cave-room-feed', runtime: 'cloudflare-workers',
      configured: !!env.GAME_FEEDS, transport: 'shared-json', leagues: Object.keys(SPORTS),
      releaseLeadMs: RELEASE_LEAD, fastEvents: false});
    const official = officialRoute(url);
    if (official && request.method === 'GET') {
      if (!env.GAME_FEEDS) return json({ok:false,error:'feed_not_configured'},503);
      return env.GAME_FEEDS.get(env.GAME_FEEDS.idFromName('official-nhl:' + official[1])).fetch(request);
    }
    const nbaShadow=nbaShadowRoute(url);
    if(nbaShadow&&request.method==='GET'){if(!env.GAME_FEEDS)return json({ok:false,error:'feed_not_configured'},503);return env.GAME_FEEDS.get(env.GAME_FEEDS.idFromName('nba-score-shadow:'+nbaShadow[1])).fetch(request);}
    const mlbShadow=mlbShadowRoute(url);
    if(mlbShadow&&request.method==='GET'){if(!env.GAME_FEEDS)return json({ok:false,error:'feed_not_configured'},503);return env.GAME_FEEDS.get(env.GAME_FEEDS.idFromName('mlb-score-shadow:'+mlbShadow[1])).fetch(request);}
    const scoreShadow=scoreShadowRoute(url);
    if(scoreShadow&&request.method==='GET'){if(!env.GAME_FEEDS)return json({ok:false,error:'feed_not_configured'},503);return env.GAME_FEEDS.get(env.GAME_FEEDS.idFromName('score-shadow:'+scoreShadow[1]+':'+scoreShadow[2])).fetch(request);}
    const nhlShadow=nhlShadowRoute(url);
    if(nhlShadow&&request.method==='GET'){if(!env.GAME_FEEDS)return json({ok:false,error:'feed_not_configured'},503);return env.GAME_FEEDS.get(env.GAME_FEEDS.idFromName('nhl-goal-shadow:'+nhlShadow[1])).fetch(request);}
    const shadow=shadowRoute(url);
    if(shadow && request.method==='GET'){
      if(!env.GAME_FEEDS)return json({ok:false,error:'feed_not_configured'},503);
      return env.GAME_FEEDS.get(env.GAME_FEEDS.idFromName('core-shadow:'+shadow[1]+':'+shadow[2])).fetch(request);
    }
    const route = parseRoute(url);
    if (!route) return json({ok: false, error: 'not_found'}, 404);
    if (request.method === 'OPTIONS') return new Response(null, {status: 204, headers: {
      'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Accept', 'Access-Control-Max-Age': '86400', 'Vary': 'Origin'
    }});
    if (!env.GAME_FEEDS) return json({ok: false, error: 'feed_not_configured'}, 503);
    return env.GAME_FEEDS.get(env.GAME_FEEDS.idFromName(route.league + ':' + route.event)).fetch(request);
  }
};

export const __test = {parseRoute, verified, fingerprint, journalBound};
