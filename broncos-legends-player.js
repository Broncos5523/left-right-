import {legendsSeconds, shuffleLegends} from './broncos-legends-shared.js';

const params = new URLSearchParams(location.search);
const mode = ['static', 'custom'].includes(params.get('mode')) ? params.get('mode') : 'random';
const duration = legendsSeconds(params.get('seconds')) * 1000;
const status = document.getElementById('status');
const gallery = document.getElementById('gallery');
let visible = document.getElementById('slideA');
let hidden = document.getElementById('slideB');
let entries = [], bag = [], previous = '', timer, changing = false, stopped = false;
const preloads = new Map();

function schedule(fn, delay = duration) {
  clearTimeout(timer);
  if (!stopped) timer = setTimeout(fn, delay);
}

// A stalled network request must time out as well as an explicit HTTP failure.
function load(entry) {
  if (preloads.has(entry.id)) return preloads.get(entry.id);
  const promise = new Promise(resolve => {
    const image = new Image();
    let finished = false;
    const finish = ok => {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      image.onload = image.onerror = null;
      if (!ok) image.removeAttribute('src');
      resolve(ok ? image : null);
    };
    const timeout = setTimeout(() => finish(false), 12000);
    image.onload = () => {
      if (typeof image.decode === 'function') image.decode().then(() => finish(true), () => finish(true));
      else finish(true);
    };
    image.onerror = () => finish(false);
    image.src = './' + entry.path;
  });
  preloads.set(entry.id, promise);
  promise.then(image => { if (!image) preloads.delete(entry.id); });
  return promise;
}

function refill() {
  if (!bag.length) bag = shuffleLegends(entries, previous);
}

function preloadNext() {
  if (mode === 'static') return;
  refill();
  const keep = new Set([previous, ...bag.slice(0, 2).map(entry => entry.id)]);
  for (const id of preloads.keys()) if (!keep.has(id)) preloads.delete(id);
  bag.slice(0, 2).forEach(load);
}

async function present(entry) {
  const image = await load(entry);
  if (!image || stopped) return false;
  const next = previous ? hidden : visible;
  next.querySelector('.poster').src = image.src;
  next.querySelector('.poster').alt = entry.name;
  next.querySelector('.edge').src = image.src;
  next.dataset.legend = entry.id;
  next.classList.add('visible');
  if (previous) {
    visible.classList.remove('visible');
    [visible, hidden] = [hidden, visible];
  }
  previous = entry.id;
  gallery.dataset.legend = entry.id;
  status.hidden = true;
  return true;
}

async function advance() {
  if (changing || stopped) return;
  changing = true;
  try {
    for (let attempt = 0; attempt < entries.length; attempt++) {
      refill();
      const entry = bag.shift();
      // On the last item, prepare the next shuffled cycle before it is needed.
      const displayed = await present(entry);
      if (displayed) {
        preloadNext();
        schedule(advance);
        return;
      }
    }
    if (!previous) {
      status.hidden = false;
      status.textContent = 'Posters temporarily unavailable. Retrying…';
    }
    // Keep the last good poster visible throughout an outage.
    schedule(advance, 10000);
  } finally {
    changing = false;
  }
}

async function showStatic() {
  if (await present(entries[0])) return;
  status.textContent = 'Selected poster temporarily unavailable. Retrying…';
  status.hidden = false;
  schedule(showStatic, 10000);
}

async function start() {
  try {
    const response = await fetch('./broncos-legends-manifest.json', {cache: 'no-store'});
    if (!response.ok) throw Error('Catalog unavailable');
    const roster = await response.json();
    if (!Array.isArray(roster)) throw Error('Invalid catalog');
    const seen = new Set();
    const available = roster.filter(entry => {
      if (entry.published !== true || typeof entry.id !== 'string' || seen.has(entry.id) ||
          !/^assets\/broncos-legends\/[a-z0-9-]+\.(?:jpe?g|png|webp)$/.test(entry.path)) return false;
      seen.add(entry.id);
      return true;
    });
    if (!available.length) {
      status.textContent = 'Broncos Legends artwork is awaiting publication.';
      return;
    }
    if (mode === 'static') entries = available.filter(entry => entry.id === params.get('legend'));
    else if (mode === 'custom') {
      const selected = new Set((params.get('legends') || '').split(','));
      entries = available.filter(entry => selected.has(entry.id));
    } else entries = available;
    if (!entries.length) {
      status.textContent = 'The selected legend collection is unavailable.';
      return;
    }
    gallery.dataset.mode = mode;
    gallery.dataset.count = String(entries.length);
    if (mode === 'static') await showStatic();
    else await advance();
  } catch {
    status.textContent = 'Poster catalog temporarily unavailable. Retrying…';
    schedule(start, 10000);
  }
}

window.addEventListener('pagehide', () => { stopped = true; clearTimeout(timer); });
window.addEventListener('pageshow', event => {
  if (!event.persisted) return;
  stopped = false;
  if (!entries.length) start();
  else if (mode !== 'static') schedule(advance);
  else if (!previous) showStatic();
});
start();
