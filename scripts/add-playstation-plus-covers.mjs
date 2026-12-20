import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { setTimeout as pause } from 'node:timers/promises';
import { parsePlayStationPlusCatalog, PS_PLUS_MAX_BYTES } from '../playstation-plus-catalog.mjs';

const platformIds = { PS1: 7, PS2: 8, PS3: 9, PSP: 38, PS4: 48, PS5: 167 };
const normalize = name => name.normalize('NFKC').toLowerCase().replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const safeId = id => Number.isSafeInteger(id) && id > 0;
const credit = { name: 'IGDB', url: 'https://www.igdb.com/' };

// An explicit mapping resolves ambiguities and regional editions. A mapping
// value can supply the verified provider title if punctuation or edition naming
// differs. Catalog inclusion, date and platform are always from the input.
export async function addPlayStationPlusCovers(snapshot, mappings, { lookup, now = Date.now() } = {}) {
 const base = parsePlayStationPlusCatalog(snapshot, { now });
 if (base.source.artworkAllowed && base.games.some(game => game.coverUrl) &&
     (base.source.artwork?.url !== credit.url || base.games.some(game => game.coverUrl && !/^https:\/\/images\.igdb\.com\/igdb\/image\/upload\/t_cover_big\/[a-z0-9_]+\.jpg$/i.test(game.coverUrl)))) {
  throw Error('Use a metadata-only catalog or an existing IGDB-only catalog to preserve cover attribution.');
 }
 if (!mappings || typeof mappings !== 'object' || Array.isArray(mappings)) throw Error('Expected a mapping keyed by catalog game ID.');
 const selections = base.games.map(game => {
  const key = Object.hasOwn(mappings, game.id) ? mappings[game.id] : null;
  const id = key && typeof key === 'object' ? key.id : key;
  const name = key && typeof key === 'object' ? key.name : game.name;
  if (key != null && (!safeId(id) || typeof name !== 'string' || !name.trim())) throw Error('Invalid IGDB map entry.');
  return { game, id, name };
 });
 const ids = [...new Set(selections.map(row => row.id).filter(safeId))].sort((a, b) => a - b);
 const results = new Map();
 const ambiguous = new Set();
 for (let i = 0; i < ids.length; i += 100) {
  const batch = ids.slice(i, i + 100);
  for (const game of await lookup(batch)) {
   if (!batch.includes(game?.id)) continue;
   if (results.has(game.id)) ambiguous.add(game.id);
   results.set(game.id, game);
  }
 }
 const missing = [];
 let added = 0;
 const games = selections.map(({ game, id, name }) => {
  if (game.coverUrl) return game;
  const match = safeId(id) && !ambiguous.has(id) ? results.get(id) : null;
  const image = match?.cover?.image_id;
  if (!match || typeof match.name !== 'string' || normalize(match.name) !== normalize(name) ||
      !Array.isArray(match.platforms) || !game.platforms.some(p => match.platforms.includes(platformIds[p])) ||
      typeof image !== 'string' || !/^[a-z0-9_]{1,128}$/i.test(image)) {
   missing.push({ id: game.id, name: game.name, tier: game.tier });
   return game;
  }
  added++;
  return { ...game, coverUrl: 'https://images.igdb.com/igdb/image/upload/t_cover_big/' + image + '.jpg' };
 });
 const catalog = parsePlayStationPlusCatalog({
  ...base, games, source: added ? { ...base.source, artworkAllowed: true, artwork: credit } : base.source,
 }, { now });
 return { catalog, added, missing };
}

export async function igdbCoverLookup({ clientId, clientSecret, fetchImpl = fetch, delay = pause } = {}) {
 if (!clientId || !clientSecret) throw Error('Set IGDB_CLIENT_ID and IGDB_CLIENT_SECRET privately before running.');
 const request = (url, options) => fetchImpl(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(12000) });
 const auth = await request('https://id.twitch.tv/oauth2/token', {
  method: 'POST', body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, grant_type: 'client_credentials' }),
 });
 if (!auth.ok) throw Error('IGDB authentication failed (HTTP ' + auth.status + ').');
 const { access_token: token } = await auth.json();
 if (typeof token !== 'string' || !/^[a-zA-Z0-9]+$/.test(token)) throw Error('IGDB authentication did not return a valid token.');
 let previous = false;
 return async ids => {
  if (!ids.length || ids.length > 100 || !ids.every(safeId)) throw Error('Invalid IGDB ID batch.');
  if (previous) await delay(275);
  previous = true;
  const response = await request('https://api.igdb.com/v4/games', {
   method: 'POST', headers: { 'Client-ID': clientId, Authorization: 'Bearer ' + token, Accept: 'application/json' },
   body: 'fields name,platforms,cover.image_id; where id = (' + ids.join(',') + '); limit ' + ids.length + ';',
  });
  if (!response.ok) throw Error('IGDB cover lookup failed (HTTP ' + response.status + ').');
  const games = await response.json();
  if (!Array.isArray(games)) throw Error('IGDB did not return a game list.');
  return games;
 };
}

async function main() {
 const [snapshotPath, mapPath, outputPath] = process.argv.slice(2);
 if (!outputPath || process.argv.length !== 5) {
  throw Error('Usage: node scripts/add-playstation-plus-covers.mjs approved-catalog.json igdb-game-map.json output.json');
 }
 const readJson = async path => {
  const input = await readFile(path);
  if (input.length > PS_PLUS_MAX_BYTES) throw Error('Input file exceeds the catalog size limit.');
  return JSON.parse(input);
 };
 const [snapshot, mappings] = await Promise.all([readJson(snapshotPath), readJson(mapPath)]);
 const lookup = await igdbCoverLookup({ clientId: process.env.IGDB_CLIENT_ID, clientSecret: process.env.IGDB_CLIENT_SECRET });
 const { catalog, added, missing } = await addPlayStationPlusCovers(snapshot, mappings, { lookup });
 if (!added) throw Error('No new covers verified; no output written.');
 const body = JSON.stringify(catalog);
 if (Buffer.byteLength(body) > PS_PLUS_MAX_BYTES) throw Error('The enriched catalog exceeds the import size limit.');
 await writeFile(outputPath, body + '\n', { flag: 'wx', mode: 0o600 });
 console.log('Verified new covers:', added, '· listings without covers:', missing.length);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
 main().catch(error => { console.error(error instanceof SyntaxError ? 'Invalid JSON input or provider response.' : error.message); process.exitCode = 1; });
}
