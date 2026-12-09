// Shared by the portrait receivers and the player. Artwork paths come only from the manifest.
export function legendsSeconds(value) {
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds > 0 ? Math.max(10, Math.min(300, seconds)) : 30;
}

export function legendsPlayerURL(assignment, side) {
  const mode = ['static', 'custom'].includes(assignment.view) ? assignment.view : 'random';
  const params = new URLSearchParams({mode, seconds: String(legendsSeconds(assignment.seconds)), side, v: '20261208-1'});
  if (mode === 'static') params.set('legend', String(assignment.legend || ''));
  if (mode === 'custom') {
    const ids = Array.isArray(assignment.legends) ? assignment.legends : [];
    params.set('legends', [...new Set(ids.filter(id => typeof id === 'string' && /^[a-z0-9-]+$/.test(id)))].slice(0, 50).join(','));
  }
  if (assignment.updatedAt != null) params.set('assignment', String(assignment.updatedAt));
  return './broncos-legends-tv.html?' + params;
}

export function shuffleLegends(entries, previousId, random = Math.random) {
  const result = [...entries];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  if (result.length > 1 && result[0].id === previousId) {
    const j = 1 + Math.floor(random() * (result.length - 1));
    [result[0], result[j]] = [result[j], result[0]];
  }
  return result;
}
