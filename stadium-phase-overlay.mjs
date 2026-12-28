// Cinematic top-left overlay for the existing NFL/NBA stadium receiver.
// The venue asset, provenance label, sizing and caller are left intact.
const create=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined&&text!==null)n.textContent=text;return n;};
const set=(root,sel,val)=>{const n=root.querySelector(sel);const t=String(val??'');if(n&&n.textContent!==t)n.textContent=t;};
const safeLogo=u=>typeof u==='string'&&(/^https:\/\/(?:a\.espncdn\.com|assets\.nhle\.com)\//i.test(u)||/^fixtures\/logos\/[A-Z0-9-]+\.png$/.test(u))?u:'';
const upper=s=>String(s??'').toUpperCase();
const states=new WeakMap();
const rgb=x=>/^#[0-9a-f]{6}$/i.test(x||'')?[1,3,5].map(i=>parseInt(x.slice(i,i+2),16)):[130,152,175];
const saturation=a=>Math.max(...a)-Math.min(...a);
const lockedAccent={NFL:{JAX:'#40d3c5',JAC:'#40d3c5',DAL:'#98b6e7',DEN:'#ff9355',NE:'#acc8ff',BUF:'#f98686'},NBA:{MIA:'#ff9d89',BOS:'#70e6a5',CLE:'#efb979'}};
function edgeColor(t,league){if(lockedAccent[league]?.[t.abbr])return lockedAccent[league][t.abbr];
 const a=rgb(t.accent),c=rgb(t.color),v=saturation(a)>30?a:c;
 const mixed=v.map(n=>Math.round(n*.55+255*.45));return '#'+mixed.map(n=>n.toString(16).padStart(2,'0')).join('');
}
function mark(t,url){
 const el=create('div','phase-icon'),img=create('img','phase-logo'),fallback=create('b','phase-abbr',t.abbr||'—');
 img.alt=t.name;img.hidden=true;img.onload=()=>{img.hidden=false;fallback.hidden=true};img.onerror=()=>{img.hidden=true;fallback.hidden=false};
 el.append(img,fallback);if(safeLogo(url))img.src=url;return el;
}
function teamBlock(t,side,url,league){
 const b=create('section','phase-team '+side);b.style.setProperty('--team',t.color);b.style.setProperty('--accent',edgeColor(t,league));
 const role=create('span','phase-role'),flank=create('div','phase-flank'),outline=document.createElementNS('http://www.w3.org/2000/svg','svg');
 outline.setAttribute('viewBox','0 0 490 600');outline.setAttribute('preserveAspectRatio','none');outline.setAttribute('aria-hidden','true');outline.classList.add('phase-outline');
 const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d','M 0 2 H 372 L 483 399 L 381 598');outline.append(path);
 const details=create('div','phase-team-details');
 details.append(create('span','phase-location',upper(t.location)),create('b','phase-name',upper(t.nickname||t.name)),create('span','phase-record'));
 b.append(flank,outline,role,mark(t,url),create('b','phase-team-score'),details);return b;
}
function stat(side,t,league){
 const b=create('div','phase-stat '+side);
 b.style.setProperty('--team',t.color);b.style.setProperty('--accent',edgeColor(t,league));
 b.append(create('strong','phase-code',upper(t.abbr)),create('b','phase-value'),create('small','phase-stat-label'));return b;
}
function networkBar(network,market){
 const b=create('div','phase-broadcast'),logos=create('div','phase-net-logos'),label=create('div','phase-net-label');
 // Use existing controller's transparent logos, never introduce a white tile.
 const names=[...new Set(String(network||'').split(/\s+\/\s+|,\s*/).map(x=>x.trim()).filter(x=>x&&x!=='NETWORK TBD'))];
 for(const name of names.slice(0,3)){
  const item=globalThis.ManCaveNetworkLogos?.resolved(name);
  if(item){const img=create('img','phase-network-logo');img.alt=item.name;img.onerror=()=>{img.hidden=true};img.src=item.src;logos.append(img);}
 }
 if(names.length){label.append(create('strong','',upper(names.join(' / '))),create('small','',market||'BROADCAST'));b.append(logos,label)}else b.hidden=true;
 return b;
}
function createLayer(stage,model,phase,league,logos){
 const e=create('div','phase-overlay');e.id='phaseOverlay';e.dataset.league=league;
 const head=create('header','phase-header');
 const brand=create('div','phase-brand');brand.append(create('b','','MAN CAVE SPORTS BOOK'),create('small','',league+' / STADIUM EXPERIENCE'));
 const schedule=create('div','phase-schedule');schedule.append(create('b','phase-season'),create('small','phase-date'));head.append(brand,schedule);
 const venue=create('div','phase-venue');venue.append(create('h2','',upper(model.venue)),create('div','',upper(model.city)));
 const center=create('div','phase-center');center.append(venue,networkBar(model.network,model.networkMarket));
 const scorebar=create('div','phase-scorebar'),mid=create('div','phase-middle');mid.append(create('strong','phase-state'),create('b','phase-clock'),create('small','phase-detail'));
 scorebar.append(stat('away',phase.teams[0],league),mid,stat('home',phase.teams[1],league));
 const winner=create('div','phase-winner'),final=create('div','phase-final-message');final.append(create('b','','FINAL'),create('small','phase-final-season'));
 e.append(head,teamBlock(phase.teams[0],'away',logos[model.away.logo]||model.away.logo,league),teamBlock(phase.teams[1],'home',logos[model.home.logo]||model.home.logo,league),center,scorebar,final,winner,create('div','phase-review-label'),create('div','phase-retry','LAST REPORTED GAME STATE · FEED RETRYING'));
 stage.append(e);return e;
}
function fitText(node,size,min=17){
 if(!node)return;node.style.fontSize=size+'px';while((node.scrollWidth>node.clientWidth||node.scrollHeight>node.clientHeight)&&size>min)node.style.fontSize=(--size)+'px';
}
function periodLabel(p){return p>4?(p===5?'OVERTIME':(p-4)+'OT'):p?['','1ST QUARTER','2ND QUARTER','3RD QUARTER','4TH QUARTER'][p]:'GAME IN PROGRESS';}
export function drawStadiumPhase(stage,model,phase,league,{fixture=false,logos={}}={}){
 const active=['pregame','live','postgame'].includes(phase.phase);
 for(const name of ['phase-active','phase-pre','phase-live','phase-final'])stage.classList.toggle(name,name==='phase-active'?active:name==='phase-pre'?phase.phase==='pregame':name==='phase-live'?phase.phase==='live':phase.phase==='postgame');
 let e=stage.querySelector('#phaseOverlay');if(!active){e?.remove();states.delete(stage);return;}
 const identity=JSON.stringify([league,model.venue,model.city,model.network,model.networkMarket,model.away.logo,model.home.logo,phase.teams.map(t=>[t.id,t.name,t.color,t.accent])]);
 const previous=states.get(stage);if(!e||previous?.identity!==identity){e?.remove();e=createLayer(stage,model,phase,league,logos);states.set(stage,{identity});}
 e.hidden=false;
 const final=phase.phase==='postgame',live=phase.phase==='live',pre=phase.phase==='pregame';
 set(e,'.phase-season',final?upper(model.dateText).replace(/,?\s+\d{4}$/,''):model.weekText||model.seasonText||league);set(e,'.phase-brand small',final&&league==='NFL'&&model.weekText?'NFL · '+model.weekText:league+' / STADIUM EXPERIENCE');
 set(e,'.phase-date',final?(model.seasonYear||model.seasonText||league):upper(model.dateText));
 for(const [idx,side] of ['away','home'].entries()){
  const t=phase.teams[idx],team=e.querySelector('.phase-team.'+side),statBox=e.querySelector('.phase-stat.'+side);
  team.classList.toggle('winning',final&&phase.winner===idx);
  set(team,'.phase-role',upper(side)+(final&&phase.winner===idx?' · WINNER':''));
  set(team,'.phase-record',t.record?'RECORD '+t.record:'');
  set(team,'.phase-team-score',final?(t.score??'—'):'');
  set(statBox,'.phase-value',pre?t.record||'—':t.score??'—');
  set(statBox,'.phase-stat-label',pre?'RECORD':upper(side));
  fitText(team.querySelector('.phase-name'),league==='NBA'&&final?50:40,17);
  fitText(statBox.querySelector('.phase-value'),pre?76:91,30);
 }
 const delayed=pre&&(phase.delayed||(!fixture&&Number.isFinite(model.startAt)&&Date.now()>=model.startAt));
 set(e,'.phase-state',pre?(delayed?'AWAITING '+(league==='NFL'?'KICKOFF':'TIP-OFF'):'PREGAME / '+(league==='NFL'?'KICKOFF':'TIP-OFF')):live?(phase.breakStatus||'LIVE  ·  '+periodLabel(phase.period)):'FINAL');
 set(e,'.phase-clock',pre?model.timeText:live?(phase.breakStatus?'—':phase.clock||'—'):'');
 set(e,'.phase-detail',pre?'SCHEDULED START':live?(phase.possession?upper(phase.possession)+' POSSESSION':periodLabel(phase.period)):'');
 set(e,'.phase-final-season',model.seasonText||'');set(e,'.phase-venue div',upper(final?model.cityFull||model.city:model.city));
 const banner=e.querySelector('.phase-winner');const win=phase.winner===null?null:phase.teams[phase.winner];banner.textContent=win?(upper(win.nickname||win.name)+' WIN'):phase.result||'FINAL';
 banner.style.setProperty('--winner',win?.color||'#26384a');banner.style.setProperty('--winner-accent',win?edgeColor(win,league):'#aac1d5');
 e.querySelector('.phase-retry').hidden=true;
 set(e,'.phase-review-label',fixture?'RECORDED / SCHEDULED SNAPSHOT':'');
 fitText(e.querySelector('.phase-venue h2'),final?(league==='NBA'?50:40):70,24);
 fitText(e.querySelector('.phase-clock'),pre?61:76,25);
 fitText(banner,league==='NBA'?53:43,20);return e;
}
export function markStadiumRetry(stage){const e=stage.querySelector('.phase-retry');if(e)e.hidden=false;}
