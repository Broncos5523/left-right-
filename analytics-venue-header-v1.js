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
const valid=x=>typeof x==='string'&&x.startsWith(base)&&x.endsWith('.webp');
const ready=new Map();
function load(key){if(ready.has(key))return ready.get(key);const uri=art?.[key];const promise=new Promise(resolve=>{if(!valid(uri))return resolve(false);const im=new Image();im.onload=()=>resolve(true);im.onerror=()=>resolve(false);im.src=uri});ready.set(key,promise);return promise}
function localDay(value){try{const date=new Date(value);if(!Number.isFinite(date.getTime()))return '';const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day}catch{return ''}}
function isCup(g){return league==='NBA'&&localDay(g?.date)==='2026-12-11'&&[g?.away,g?.home].map(x=>String(x||'').toUpperCase()).map(x=>x==='SA'?'SAS':x).sort().join(',')==='BOS,SAS'}
let revision=0,lastKey='';
async function refresh(){
  let cup=isCup(game),key=cup?'NBA_CUP_20261211':league;if(lastKey===key)return;lastKey=key;const current=++revision;
  let [bgOK,logoOK]=await Promise.all([load(key),load('logo')]);if(cup&&!bgOK){key=league;cup=false;bgOK=await load(key)}if(current!==revision)return;
  if(bgOK){header.style.setProperty('background-image',(cup?'linear-gradient(90deg,rgba(0,0,0,.25),rgba(0,0,0,.2) 28%,rgba(0,0,0,.42) 50%,rgba(0,0,0,.04) 74%,transparent)':'linear-gradient(90deg,rgba(0,0,0,.25),rgba(0,0,0,.38) 50%,rgba(0,0,0,.25))')+',url("'+art[key]+'")','important');header.style.setProperty('background-size','100% 100%','important');header.style.setProperty('background-position','center','important');header.style.setProperty('background-repeat','no-repeat','important');header.classList.add('mc-venue-art');header.classList.toggle('mc-cup-art',cup);header.dataset.cinematicHeader=cup?'nba-cup-final':'regular'}
  else{for(const p of ['background-image','background-size','background-position','background-repeat'])header.style.removeProperty(p);header.classList.remove('mc-venue-art','mc-cup-art')}
  if(logo&&logoOK){logo.src=art.logo;header.classList.add('mc-new-brand')}else if(logo&&original){logo.src=original;header.classList.remove('mc-new-brand')}
}
const css=document.createElement('style');css.textContent='.mc-venue-art .match,.mc-venue-art #wp2,.mc-venue-art .wp,.mc-venue-art .right,.mc-venue-art .sample{color:#fff;text-shadow:0 2px 5px #000,0 0 7px #000}.mc-new-brand img.analytics-brand,.mc-new-brand img.brand{object-fit:contain;object-position:left center;max-width:100%;height:auto;max-height:100%;align-self:center}.mc-new-brand .brand-slot{height:100%;min-height:0}.mc-new-brand .brand-slot img.analytics-brand{height:100%;max-height:86px;width:auto}.mc-new-brand.head>img.analytics-brand{height:86px;width:auto;max-width:100%}.mc-new-brand.header>img.brand{height:58px;width:auto;max-width:100%}.mc-cup-art{box-shadow:inset 0 -2px 0 #d4af37}.mc-cup-art .ncaa-custom-slot{background:rgba(0,0,0,.25);border-radius:4px}';document.head.append(css);
window.ManCaveAnalyticsHeader={game(g){game=g;refresh()},refresh(){lastKey='';refresh()},isCup};
if(league==='NBA')for(const id of ['games','gameDate'])document.getElementById(id)?.addEventListener('change',()=>{game=null;window.ManCaveAnalyticsHeaderGame=null;refresh()},true);
refresh();
})();