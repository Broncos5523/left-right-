/* User-approved analytics venue art. Does not modify panel or game data. */
(function(){
'use strict';
const script=document.currentScript;
const league=script.dataset.league==='FOOTBALL'?(new URLSearchParams(location.search).get('league')==='cfb'?'NCAAF':'NFL'):script.dataset.league;
const artUrl=new URL('./analytics-header-art-20261211.js',script.src).href;
let cup=false, ready=false, originalLogo=null;
function target(){return document.querySelector('#board .header, #board .head')}
function isCup(d){
 if(league!=='NBA')return false;
 const c=d?.header?.competitions?.[0], teams=(c?.competitors||[]).map(x=>String(x?.team?.abbreviation||'').toUpperCase()).sort().join(',');
 const stamp=c?.date||d?.header?.date; if(!stamp||teams!=='BOS,SAS')return false;
 const date=new Date(stamp);if(!Number.isFinite(date.getTime()))return false;
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
 const day=Object.fromEntries(parts.map(p=>[p.type,p.value]));
 return day.year+'-'+day.month+'-'+day.day==='2026-12-11';
}
function safeImage(src){return typeof src==='string'&&/^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(src)}
function apply(){
 if(!ready||!window.ManCaveAnalyticsArt)return;
 const a=window.ManCaveAnalyticsArt,h=target();if(!h)return;
 const logo=h.querySelector('img.analytics-brand, img.brand');
 const src=cup&&safeImage(a.NBA_CUP_20261211)?a.NBA_CUP_20261211:a[league];
 if(safeImage(src)){
  h.classList.add('mc-venue-art');h.classList.toggle('mc-cup-art',cup&&safeImage(a.NBA_CUP_20261211));
  h.style.setProperty('background-image','url("'+src+'")','important');
  h.style.setProperty('background-size','100% 100%','important');
  h.style.setProperty('background-repeat','no-repeat','important');
  h.style.setProperty('background-position','center','important');
 }
 if(logo&&safeImage(a.logo)){
  if(originalLogo===null)originalLogo=logo.getAttribute('src');
  if(logo.getAttribute('src')!==a.logo)logo.src=a.logo;
  logo.style.height=Math.max(38,Math.min(82,h.clientHeight-6))+'px';
  logo.style.width='auto';logo.style.objectFit='contain';logo.style.maxWidth='100%';
 }
}
window.ManCaveAnalyticsHeader={onGame(d){cup=isCup(d);apply()},isCup};
const style=document.createElement('style');style.textContent='.mc-venue-art .match,.mc-venue-art .right,.mc-venue-art .wp,.mc-venue-art #wp2,.mc-venue-art .sample,.mc-venue-art .meta{text-shadow:0 1px 3px #000,0 0 5px #000,0 0 10px #000}.mc-venue-art .match img,.mc-venue-art .league-logo,.mc-venue-art .league,.mc-venue-art .right img{filter:drop-shadow(0 1px 3px #000)}.mc-cup-art{border-bottom:1px solid #d4af37!important}';document.head.appendChild(style);
function boot(){ready=true;const asset=document.createElement('script');asset.src=artUrl;asset.onload=apply;asset.onerror=()=>{};document.head.appendChild(asset);document.querySelector('#games')?.addEventListener('change',()=>{cup=false;apply()});window.addEventListener('resize',apply);}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();