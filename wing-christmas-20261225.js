/* Christmas wing presentation: December 25, 2026, America/New_York only. */
(() => {
  'use strict';
  const params = new URLSearchParams(location.search);
  if (!['left', 'right'].includes(params.get('side'))) return;
  const start = Date.parse('2026-12-25T00:00:00-05:00');
  const end = Date.parse('2026-12-26T00:00:00-05:00');
  const active = () => Date.now() >= start && Date.now() < end;
  if (!active() || document.getElementById('wing-christmas-snow')) return;
  const app = document.getElementById('app');
  if (!app) return;
  const style = document.createElement('style');
  style.textContent = `
    #wing-christmas-snow{position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:40}
    #wing-christmas-snow i{position:absolute;top:-8px;left:var(--x);width:var(--size);height:var(--size);border-radius:50%;background:#fff;opacity:var(--alpha);animation:wingChristmasFall var(--duration) linear var(--delay) infinite;will-change:transform}
    @keyframes wingChristmasFall{from{transform:translate3d(0,-10px,0)}to{transform:translate3d(var(--drift),105vh,0)}}
    #app .band.wing-christmas-band{position:relative;color:transparent!important;text-shadow:none!important}
    #app .band.wing-christmas-band::after{content:"MERRY CHRISTMAS";position:absolute;inset:0;display:grid;place-items:center;color:#fff;font-size:clamp(23px,3.8vh,45px);font-style:italic;font-weight:900;letter-spacing:.035em;text-shadow:0 0 8px #97dfff66;pointer-events:none}
    #wing-christmas-snow.is-paused i{animation-play-state:paused}
    @media(prefers-reduced-motion:reduce){#wing-christmas-snow{display:none}}
  `;
  document.head.appendChild(style);
  const snow = document.createElement('div');
  snow.id = 'wing-christmas-snow';
  snow.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 34; i++) {
    const flake = document.createElement('i');
    flake.style.cssText = '--x:' + ((i * 37.7) % 100) + '%;--size:' +
      (1.5 + (i % 4) * .7) + 'px;--alpha:' + (.18 + (i % 4) * .07) +
      ';--duration:' + (12 + (i % 7) * 2) + 's;--delay:-' +
      ((i * 3.13) % 24) + 's;--drift:' + ((i % 2 ? 1 : -1) * (10 + i % 23)) + 'px';
    snow.appendChild(flake);
  }
  document.body.appendChild(snow);
  const sport = params.get('sport') || '';
  const football = ['nfl', 'cfb'].includes(sport);
  const normal = /^(ON COURT|ON ICE|ON FIELD|AT THE PLATE|TEAM BOARD)$/i;
  const urgent = /4TH DOWN|RED ZONE|OVERTIME|2 MIN DRILL|FINAL|KEY PLAYERS|BONUS|FOUL|TIMEOUT|POWER PLAY|PENALTY/i;
  const update = () => {
    app.querySelectorAll('.band').forEach(band => {
      const text = band.textContent.trim();
      const greeting = !urgent.test(text) && !band.dataset.footballSituation &&
        (normal.test(text) || football);
      if (band.classList.contains('wing-christmas-band') !== greeting)
        band.classList.toggle('wing-christmas-band', greeting);
    });
  };
  const observer = new MutationObserver(update);
  observer.observe(app, {childList:true, subtree:true, characterData:true,
    attributes:true, attributeFilter:['data-football-situation']});
  const visibility = () => snow.classList.toggle('is-paused', document.hidden);
  document.addEventListener('visibilitychange', visibility);
  update();
  visibility();
  const timer = setInterval(() => {
    if (active()) return;
    observer.disconnect();
    document.removeEventListener('visibilitychange', visibility);
    app.querySelectorAll('.wing-christmas-band').forEach(band =>
      band.classList.remove('wing-christmas-band'));
    snow.remove();
    style.remove();
    clearInterval(timer);
  }, 1000);
})();
