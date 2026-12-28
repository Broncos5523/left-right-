const create=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined&&text!==null)n.textContent=text;return n;};
const text=(root,sel,val)=>{const el=root.querySelector(sel);if(el&&el.textContent!==String(val??''))el.textContent=String(val??'');};
function icon(url,name){const n=create('img','phase-logo');n.alt=name;n.hidden=true;const fallback=create('span','phase-abbr');fallback.textContent=name?.slice(0,3)||'—';const wrap=create('div','phase-icon');wrap.append(n,fallback);n.onload=()=>{n.hidden=false;fallback.hidden=true};n.onerror=()=>{n.hidden=true;fallback.hidden=false};if(url)n.src=url;return wrap;}
const safeLogo=u=>typeof u==='string'&&(/^https:\/\/(?:a\.espncdn\.com|assets\.nhle\.com)\//i.test(u)||/^fixtures\/logos\/[A-Z0-9-]+\.png$/.test(u))?u:'';
function teamBlock(t,side,phase,logo){
 const box=create('section','phase-team '+side);box.style.setProperty('--team',t.color);box.style.setProperty('--accent',t.accent);
 const role=create('span','phase-role',side==='away'?'AWAY TEAM':'HOME TEAM');const mark=icon(safeLogo(logo),t.abbr||t.name);
 const name=create('strong','phase-name',t.name.toUpperCase()),record=create('span','phase-record',t.record?'RECORD '+t.record:'RECORD UNAVAILABLE');
 box.append(role,mark,name);if(phase==='postgame')box.append(create('b','phase-score',String(t.score)));box.append(record);return box;
}
let lastSignature='';
export function drawStadiumPhase(stage,model,phase,league,{fixture=false,logos={}}={}){
 let layer=stage.querySelector('#phaseOverlay');if(!layer){layer=create('div','phase-overlay');layer.id='phaseOverlay';stage.append(layer);}
 stage.classList.toggle('phase-active',phase.phase==='pregame'||phase.phase==='postgame');
 stage.classList.toggle('phase-final',phase.phase==='postgame');
 stage.classList.toggle('phase-pre',phase.phase==='pregame');
 layer.hidden=phase.phase==='matchup';
 if(layer.hidden){layer.replaceChildren();lastSignature='';return;}
 const sig=JSON.stringify([league,model.venue,model.city,model.dateText,model.timeText,model.network,phase,fixture]);if(sig===lastSignature){const retry=layer.querySelector('.phase-retry');if(retry)retry.hidden=true;return;}
 lastSignature=sig;layer.replaceChildren();
 const hdr=create('div','phase-header');hdr.append(create('div','phase-brand','MAN CAVE SPORTS BOOK'),create('div','phase-league',league==='NBA'?'NBA BASKETBALL':'NFL FOOTBALL'));layer.append(hdr);
 const venue=create('div','phase-venue');venue.append(create('h2','',model.venue.toUpperCase()),create('div','',model.city.toUpperCase()));layer.append(venue);
 const panel=create('div','phase-panel');const a=teamBlock(phase.teams[0],'away',phase.phase,logos[model.away.logo]||model.away.logo),h=teamBlock(phase.teams[1],'home',phase.phase,logos[model.home.logo]||model.home.logo);
 if(phase.winner===0)a.classList.add('winning');if(phase.winner===1)h.classList.add('winning');
 const mid=create('section','phase-middle');
 if(phase.phase==='postgame')mid.append(create('strong','','FINAL'),create('small','',model.dateText.toUpperCase()));
 else mid.append(create('strong','',(league==='NBA'?'TIPOFF':'KICKOFF')),create('b','',model.timeText),create('small','',model.dateText.toUpperCase()),create('small','phase-network',model.network.toUpperCase()));
 panel.append(a,mid,h);layer.append(panel);
 if(phase.phase==='postgame'){const band=create('div','phase-winner',phase.result||'FINAL');const t=phase.winner===null?null:phase.teams[phase.winner];band.style.setProperty('--winner',t?.color||'#23354a');band.style.setProperty('--winner-accent',t?.accent||'#b7c6d2');layer.append(band);}
 const caption=create('div','phase-review-label',fixture?'RECORDED / SCHEDULED SNAPSHOT · REVIEW BUILD':'READ-ONLY DESIGN REVIEW');layer.append(caption);
 const retry=create('div','phase-retry','LAST REPORTED MATCHUP · FEED RETRYING');retry.hidden=true;layer.append(retry);
 // Avoid obscured long venue names: preserve complete name, shrink if necessary.
 const title=venue.querySelector('h2');let size=phase.phase==='postgame'?44:58;title.style.fontSize=size+'px';while((title.scrollWidth>title.clientWidth||title.scrollHeight>70)&&size>22)title.style.fontSize=(--size)+'px';
 for(const b of [a,h]){let n=b.querySelector('.phase-name'),size=phase.phase==='postgame'?34:26;n.style.fontSize=size+'px';while((n.scrollWidth>n.clientWidth||n.scrollHeight>74)&&size>17)n.style.fontSize=(--size)+'px';}
 return layer;
}
export function markStadiumRetry(stage){const e=stage.querySelector('.phase-retry');if(e)e.hidden=false;}
