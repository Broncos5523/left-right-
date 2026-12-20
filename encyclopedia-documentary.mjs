/** Read-only documentary source adapter. No controller state or official totals. */
const SOURCE_PLAYER_ID = /^[a-z]{5}\d{3}$/;
const hash = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('');

export function createDocumentaryArchive({baseURL = new URL('./historical-data/documentary-release/', import.meta.url), fetcher = fetch} = {}) {
  const root = new URL(baseURL);
  const cache = new Map();
  async function request(path) {
    const response = await fetcher(new URL(path, root));
    if (!response.ok) throw new Error(`Historical source unavailable (${response.status})`);
    return response;
  }
  async function manifest() {
    if (!cache.has('manifest')) cache.set('manifest', request('manifest.json').then(r => r.json()).then(m => {
      if (m.schema !== 1 || m.classification !== 'source_documentary_layer' || m.officialRecordEligible !== false) throw new Error('Unsupported documentary release');
      return m;
    }));
    return cache.get('manifest');
  }
  async function member(path) {
    if (!cache.has(path)) cache.set(path, (async () => {
      const m = await manifest(), expected = m.members[path];
      if (!expected || path.includes('..') || !/^[a-z0-9/.-]+\.json\.gz$/.test(path)) throw new Error('Unlisted historical source member');
      if (expected.uncompressedBytes > 25_000_000 || expected.bytes > 5_000_000) throw new Error('Unexpected historical member size');
      const bytes = await (await request(path)).arrayBuffer();
      if (bytes.byteLength !== expected.bytes || await hash(bytes) !== expected.sha256) throw new Error('Historical archive integrity mismatch');
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      // Bound inflated data while streaming; never trust only a manifest length.
      const reader = stream.getReader(), chunks = []; let length = 0;
      while (true) {
        const {done, value} = await reader.read(); if (done) break;
        length += value.length;
        if (length > expected.uncompressedBytes) { await reader.cancel(); throw new Error('Unexpected inflated historical size'); }
        chunks.push(value);
      }
      const plain = new Uint8Array(length); let offset = 0;
      for (const chunk of chunks) { plain.set(chunk, offset); offset += chunk.length; }
      if (length !== expected.uncompressedBytes || await hash(plain) !== expected.sourceSha256) throw new Error('Historical document integrity mismatch');
      return JSON.parse(new TextDecoder().decode(plain));
    })());
    try { return await cache.get(path); } catch (error) { cache.delete(path); throw error; }
  }
  async function games({season, team} = {}) {
    const index = await member('national-association/game-index.json.gz');
    return index.filter(g => (season == null || g.date.startsWith(`${season}-`)) && (team == null || g.away === team || g.home === team));
  }
  async function game(sourceGameId) {
    const match = (await games()).find(g => g.id === sourceGameId);
    if (!match) return null;
    const payload = await member(match.member);
    const record = payload.games.find(g => g.id === sourceGameId);
    if (!record) throw new Error('Historical index does not match gamebook');
    const m = await manifest();
    return {record, sourceNamespace:'retrosheet', league:'NA', classification:'source_observed',
      officialRecordEligible:false, attribution:m.nationalAssociation.sourceManifest.attribution,
      limitations:m.nationalAssociation.sourceManifest.limitations};
  }
  async function transactions(sourcePlayerId) {
    if (!SOURCE_PLAYER_ID.test(sourcePlayerId)) throw new Error('Stable Retrosheet player ID required');
    const index = await member('transactions/player-index.json.gz');
    const years = index[sourcePlayerId] ?? [], m = await manifest(), result = [];
    for (const year of years) {
      const payload = await member(`transactions/${year}.json.gz`), pi = payload.columns.indexOf('player');
      for (const row of payload.records) if (row[pi] === sourcePlayerId) {
        const record = Object.fromEntries(payload.columns.map((c,i) => [c,row[i]]));
        result.push({...record, sourceRowId:`${payload.sourceSha256}:tran.txt:${record.sourceLine}`,
          sourceNamespace:'retrosheet', source:m.transactions.sourceManifest.sourceUrl,
          datePolicy:'Raw and approximate source dates retained; no exact event date inferred.'});
      }
    }
    return {records:result, sourceNamespace:'retrosheet', officialRecordEligible:false,
      attribution:m.transactions.sourceManifest.attribution, limitations:m.transactions.sourceManifest.limitations};
  }
  async function player(sourcePlayerId) {
    if (!SOURCE_PLAYER_ID.test(sourcePlayerId)) throw new Error('Stable Retrosheet player ID required');
    const naIndex = await member('national-association/player-index.json.gz');
    const tx = await transactions(sourcePlayerId);
    const na = naIndex[sourcePlayerId] ?? null;
    if (!na && !tx.records.length) return null;
    return {sourcePlayerId, sourceNamespace:'retrosheet', names:na?.names ?? [],
      documentaryYears:na?.years ?? [], documentaryGameIds:na?.games ?? [], transactions:tx,
      classification:'source_observed', officialRecordEligible:false,
      identityPolicy:'Source identities retained; no cross-provider or franchise merge.'};
  }
  return {manifest, member, games, game, transactions, player};
}
