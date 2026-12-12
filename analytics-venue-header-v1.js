/* Existing analytics layout, receiver, data engine and stats unchanged. */
(function(){
'use strict';
const node=document.currentScript,kind=node.dataset.league;
const league=kind==='FOOTBALL'?(/^(cfb|ncaaf)$/i.test(new URLSearchParams(location.search).get('league')||'')?'NCAAF':'NFL'):kind;
const header=document.querySelector(kind==='FOOTBALL'?'.board > .head':'.board > .header');
if(!header)return;
const logo=header.querySelector('img.analytics-brand,img.brand');
const original=logo?.getAttribute('src');
const base='./assets/analytics-header/';
const names={logo:'advanced-analytics-logo.webp',NFL:'cinematic-nfl-1872x92.webp',NCAAF:'cinematic-ncaa-football-1872x92.webp',NBA:'cinematic-nba-1872x92.webp',NCAAB:'cinematic-ncaa-basketball-1872x92.webp',NHL:'cinematic-nhl-1892x64.webp',MLB:'cinematic-mlb-1868x82.webp',WNBA:'cinematic-wnba-1884x54.webp',NBA_CUP_20261211:'nba-cup-final-20261211-1872x92.webp'};
const art=Object.fromEntries(Object.entries(names).map(([k,v])=>[k,base+v]));
let game=window.ManCaveAnalyticsHeaderGame||null;
const board=header.parentElement,match=header.querySelector('.match'),params=new URLSearchParams(location.search);
header.classList.add('mc-broadcast');header.dataset.league=league;
header.classList.toggle('mc-has-win-probability',!!header.querySelector('#wp2,.wp'));
let venue=null,venueId='',requestRev=0,failedAt=0;
const sports={NFL:'football/nfl',NCAAF:'football/college-football',NBA:'basketball/nba',NCAAB:'basketball/mens-college-basketball',WNBA:'basketball/wnba',NHL:'hockey/nhl',MLB:'baseball/mlb'};
function selectedId(){const s=document.getElementById('games')?.value;return /^\d{5,15}$/.test(s||'')?s:(params.get('event')|| (league==='NHL'?'401892893':''))}
function showVenue(){if(!match||match.children.length!==5)return;const center=match.children[2];if(center.tagName!=='SPAN')return;if(!center.classList.contains('mc-venue-card')){center.classList.add('mc-venue-card');center.replaceChildren(...['small','b','small'].map((tag,i)=>{const el=document.createElement(tag);el.className=['mc-venue-kicker','mc-venue-name','mc-venue-city'][i];return el}));}const [k,n,c]=center.children;const title=venue?.name||'GAME VENUE',city=venue?.city||'LOCATION UNAVAILABLE';k.textContent=isCup(game)?'EMIRATES NBA CUP CHAMPIONSHIP':league+' · '+(venue?.network||'GAME VENUE');n.textContent=title;c.textContent=city;n.style.fontSize='';let size=parseFloat(getComputedStyle(n).fontSize)||28;while(n.scrollWidth>n.clientWidth&&size>16)n.style.fontSize=(--size)+'px';}
function accept(d,id){const competition=d?.header?.competitions?.[0],v=d?.gameInfo?.venue||competition?.venue;if(String(d?.header?.id||competition?.id||'')!==id)return false;const address=v?.address||{},names=(competition?.broadcasts||[]).flatMap(b=>b.names||[]);if(v?.fullName||v?.name){venue={name:v.fullName||v.name,city:[address.city,address.state||address.country].filter(Boolean).join(', '),network:[...new Set(names)].slice(0,2).join(' / ')};showVenue();return true}return false}
async function getVenue(){const id=selectedId();if(!/^\d{5,15}$/.test(id))return;if(id===venueId&&(venue||Date.now()-failedAt<60000))return;venueId=id;venue=null;failedAt=Date.now();showVenue();const seq=++requestRev,url='https://site.api.espn.com/apis/site/v2/sports/'+sports[league]+'/summary?event='+encodeURIComponent(id);for(const address of [url,'https://man-cave-28-page.broncos5523.workers.dev/proxy?url='+encodeURIComponent(url)]){try{const res=await fetch(address,{signal:typeof AbortSignal.timeout==='function'?AbortSignal.timeout(6000):undefined});if(!res.ok)continue;const d=await res.json();if(seq!==requestRev||id!==selectedId())return;if(accept(d,id))return;}catch{}}}
if(match)new MutationObserver(()=>{showVenue();getVenue()}).observe(match,{childList:true});

const valid=x=>typeof x==='string'&&x.startsWith(base)&&x.endsWith('.webp');
const ready=new Map();
function load(key){if(ready.has(key))return ready.get(key);const uri=art?.[key];const promise=new Promise(resolve=>{if(!valid(uri))return resolve(false);const im=new Image();im.onload=()=>resolve(true);im.onerror=()=>resolve(false);im.src=uri});ready.set(key,promise);return promise}
function localDay(value){try{const date=new Date(value);if(!Number.isFinite(date.getTime()))return '';const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day}catch{return ''}}
function isCup(g){return league==='NBA'&&(selectedId()==='401909456'||(localDay(g?.date)==='2026-12-11'&&[g?.away,g?.home].map(x=>String(x||'').toUpperCase()).map(x=>x==='SA'?'SAS':x).sort().join(',')==='BOS,SAS'))}
let revision=0,lastKey='';
async function refresh(){
  showVenue();
  let cup=isCup(game),key=cup?'NBA_CUP_20261211':league;if(lastKey===key)return;lastKey=key;const current=++revision;
  let [bgOK,logoOK]=await Promise.all([load(key),load('logo')]);if(cup&&!bgOK){key=league;cup=false;bgOK=await load(key)}if(current!==revision)return;
  if(bgOK){header.style.setProperty('background-image',(cup?'linear-gradient(90deg,rgba(0,0,0,.25),rgba(0,0,0,.28) 23%,rgba(0,0,0,.48) 43%,rgba(0,0,0,.48) 57%,rgba(0,0,0,.18) 74%,transparent 82%)':'linear-gradient(90deg,rgba(0,0,0,.25),rgba(0,0,0,.38) 50%,rgba(0,0,0,.25))')+',url("'+art[key]+'")','important');header.style.setProperty('background-size',league==='NHL'?'cover':'100% 100%','important');header.style.setProperty('background-position','center','important');header.style.setProperty('background-repeat','no-repeat','important');header.classList.add('mc-venue-art');header.classList.toggle('mc-cup-art',cup);header.dataset.cinematicHeader=cup?'nba-cup-final':'regular'}
  else{for(const p of ['background-image','background-size','background-position','background-repeat'])header.style.removeProperty(p);header.classList.remove('mc-venue-art','mc-cup-art')}
  if(logo&&logoOK){logo.src=art.logo;header.classList.add('mc-new-brand')}else if(logo&&original){logo.src=original;header.classList.remove('mc-new-brand')}
}
const css=document.createElement('style');css.textContent='.mc-venue-art .match,.mc-venue-art #wp2,.mc-venue-art .wp,.mc-venue-art .right,.mc-venue-art .sample{color:#fff;text-shadow:0 2px 5px #000,0 0 7px #000}.mc-new-brand img.analytics-brand,.mc-new-brand img.brand{object-fit:contain;object-position:left center;max-width:100%;height:auto;max-height:100%;align-self:center}.mc-new-brand .brand-slot{height:100%;min-height:0}.mc-new-brand .brand-slot img.analytics-brand{height:100%;max-height:86px;width:auto}.mc-new-brand.head>img.analytics-brand{height:86px;width:auto;max-width:100%}.mc-new-brand.header>img.brand{height:58px;width:auto;max-width:100%}.mc-cup-art{box-shadow:inset 0 -2px 0 #d4af37}.mc-cup-art .ncaa-custom-slot{background:rgba(0,0,0,.25);border-radius:4px}';document.head.append(css);
const layout=document.createElement('style');layout.textContent=`
#board>.mc-broadcast{position:relative!important;isolation:isolate;overflow:hidden;border:0!important;border-radius:4px;box-shadow:inset 0 -2px 0 #83c8eb99;padding:0!important;--logo-size:76px;--match-height:88px;--title-size:32px;--center-width:940px}
#board>.mc-broadcast[data-league="NHL"]{--logo-size:82px;--match-height:90px}
#board:has(>.mc-broadcast[data-league="NHL"]){grid-template-rows:90px repeat(2,minmax(0,1fr))!important}
#board>.mc-broadcast[data-league="WNBA"]{--logo-size:46px;--match-height:54px;--title-size:23px;--center-width:900px}
#board>.mc-broadcast[data-league="MLB"]{--logo-size:72px;--match-height:82px;--title-size:30px}
#board>.mc-broadcast:has(#wp2),#board>.mc-broadcast:has(>.wp){--logo-size:66px;--match-height:70px;--title-size:28px}
#board>.mc-broadcast>.brand-slot,#board>.mc-broadcast>img.brand,#board>.mc-broadcast>img.analytics-brand{position:absolute!important;left:12px;top:0;height:100%!important;width:310px!important;max-width:310px!important;display:flex;align-items:center;justify-content:flex-start;object-fit:contain;object-position:left center}
#board>.mc-broadcast .brand-slot>img.analytics-brand{height:auto!important;width:100%!important;max-height:calc(100% - 8px)!important;object-fit:contain;object-position:left center;filter:drop-shadow(0 2px 4px #000)}
#board>.mc-broadcast>img.brand,#board>.mc-broadcast>img.analytics-brand{height:calc(100% - 8px)!important;top:4px;filter:drop-shadow(0 2px 4px #000)}
#board>.mc-broadcast>.match{position:absolute!important;left:50%;top:0;transform:translateX(-50%);height:var(--match-height);width:var(--center-width);max-width:calc(100% - 660px);display:grid!important;grid-template-columns:var(--logo-size) 85px minmax(0,1fr) 85px var(--logo-size);gap:8px;align-items:center;justify-content:center;text-align:center;font-size:30px;white-space:nowrap;text-shadow:0 2px 5px #000,0 0 10px #000}
#board>.mc-broadcast>.match>img{width:var(--logo-size)!important;height:var(--logo-size)!important;object-fit:contain;padding:0}
#board>.mc-broadcast>.match>img:first-child{filter:drop-shadow(0 0 7px var(--away,var(--a,#7dd3fc))) drop-shadow(0 2px 3px #000)}
#board>.mc-broadcast>.match>img:last-child{filter:drop-shadow(0 0 7px var(--home,var(--h,#ddd))) drop-shadow(0 2px 3px #000)}
#board>.mc-broadcast .mc-venue-card{display:flex!important;min-width:0;flex-direction:column;align-items:center;justify-content:center;gap:2px;line-height:1.05;font-weight:900;text-shadow:0 2px 5px #000,0 0 9px #000}
#board>.mc-broadcast .mc-venue-card>*{display:block;max-width:100%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
#board>.mc-broadcast .mc-venue-kicker{font-size:12px;letter-spacing:1.5px;color:#ffc875}
#board>.mc-broadcast .mc-venue-name{font-size:var(--title-size);color:white;text-transform:uppercase;letter-spacing:.3px}
#board>.mc-broadcast .mc-venue-city{font-size:15px;color:#f1f5fc}
#board>.mc-broadcast[data-league="WNBA"] .mc-venue-kicker{font-size:10px;letter-spacing:.8px}#board>.mc-broadcast[data-league="WNBA"] .mc-venue-city{font-size:12px}
#board>.mc-broadcast>.right{position:absolute;right:12px;top:0;height:100%;width:310px;display:flex;align-items:center;justify-content:flex-end;gap:10px;text-align:right;font-size:15px;line-height:1.25;color:#fff;text-shadow:0 2px 4px #000}
#board>.mc-broadcast>.right img{width:52px;height:52px;flex-shrink:0;object-fit:contain}
#board>.mc-broadcast>.league-slot,#board>.mc-broadcast>img.league{position:absolute!important;right:12px;top:50%!important;transform:translateY(-50%);width:58px!important;height:58px!important;max-height:90%!important;display:flex;align-items:center;justify-content:center;object-fit:contain}
#board>.mc-broadcast>.league-slot>img{width:100%!important;height:100%!important;object-fit:contain}
#board>.mc-broadcast>#meta[hidden],#board>.mc-broadcast>.sample{display:block!important;position:absolute!important;right:82px;top:50%;bottom:auto;transform:translateY(-50%);width:230px;max-width:230px;text-align:right;font-size:16px;line-height:1.2;color:white;text-shadow:0 2px 4px #000}
#board>.mc-broadcast>#meta small{display:block;font-size:12px}
#board>.mc-broadcast>#wp2,#board>.mc-broadcast>.wp{position:absolute!important;left:50%!important;right:auto!important;transform:translateX(-50%);width:390px;bottom:2px!important;font-size:17px;gap:7px}
/* Shared, symmetrical broadcast center. Keep the event graphic isolated on the right. */
#board>.mc-broadcast>.match{left:50%!important;grid-template-columns:var(--logo-size) 65px minmax(0,1fr) 65px var(--logo-size);gap:8px;font-size:27px}
#board>.mc-broadcast{--center-width:860px}
#board>.mc-broadcast .mc-venue-card{box-sizing:border-box;width:100%;min-width:0;padding:4px 12px;gap:2px;background:linear-gradient(135deg,rgba(3,8,18,.88),rgba(8,15,28,.76));border:1px solid rgba(135,180,218,.20);border-radius:4px;box-shadow:0 2px 10px #0008;text-shadow:0 2px 4px #000}
#board>.mc-broadcast[data-league="WNBA"] .mc-venue-card{padding:2px 8px;gap:0}
#board>.mc-broadcast>.match>img:first-child,#board>.mc-broadcast>.match>img:last-child{background:radial-gradient(ellipse,rgba(5,12,24,.68),transparent 75%);border-radius:50%}
#board>.mc-broadcast>.match>span:not(.mc-venue-card){text-shadow:0 2px 4px #000,0 0 8px #000,0 0 13px #000}
#board>.mc-broadcast>#wp2,#board>.mc-broadcast>.wp{left:50%!important;background:linear-gradient(90deg,transparent,#050a13b8 12%,#050a13b8 88%,transparent);border-radius:3px;padding:0 6px}
#board>.mc-broadcast.mc-cup-art{box-shadow:inset 0 -2px 0 #d4af37;--center-width:840px}
#board>.mc-broadcast.mc-cup-art>.match,#board>.mc-broadcast.mc-cup-art>#wp2{left:50%!important}
#board>.mc-broadcast.mc-cup-art>.league-slot,#board>.mc-broadcast.mc-cup-art>#meta[hidden]{display:none!important;visibility:hidden!important}

/* One continuous venue shadow box including existing win probability. */
#board>.mc-broadcast.mc-has-win-probability::before{content:"";position:absolute;left:50%;transform:translateX(-50%);top:3px;bottom:3px;width:calc(var(--center-width) - var(--logo-size) - var(--logo-size) - 162px);box-sizing:border-box;background:linear-gradient(135deg,rgba(3,8,18,.88),rgba(8,15,28,.76));border:1px solid rgba(135,180,218,.20);border-radius:4px;box-shadow:0 2px 10px #0008;pointer-events:none;z-index:0}
#board>.mc-broadcast.mc-has-win-probability>.match{z-index:1}
#board>.mc-broadcast.mc-has-win-probability .mc-venue-card{background:none;border:0;box-shadow:none;padding:0 12px;gap:1px}
#board>.mc-broadcast.mc-has-win-probability>#wp2,#board>.mc-broadcast.mc-has-win-probability>.wp{z-index:2;background:none;bottom:5px!important;line-height:1.1;text-shadow:0 2px 4px #000,0 0 7px #000}
`;document.head.append(layout);
showVenue();getVenue();
for(const id of ['games','gameDate'])document.getElementById(id)?.addEventListener('change',()=>{venueId='';venue=null;++requestRev;showVenue();getVenue()});
window.ManCaveAnalyticsHeader={game(g){game=g;refresh();getVenue()},refresh(){lastKey='';refresh()},isCup};
if(league==='NBA')for(const id of ['games','gameDate'])document.getElementById(id)?.addEventListener('change',()=>{game=null;window.ManCaveAnalyticsHeaderGame=null;refresh()},true);
refresh();
})();