/* NBA-only presentation model. No polling, assignments, controller writes or new feed. */
(function(g){
'use strict';
const norm=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const id=x=>String(x?.a?.athlete?.id||'');
const stat=(x,key)=>{const keys=(x?.keys||[]).map(norm),labels=(x?.labels||[]).map(norm);const j=keys.indexOf(norm(key));const k=j<0?labels.indexOf(norm(key)):j;const v=x?.a?.stats?.[k];return k<0||v==null||v===''?'—':String(v)};
const fields=['PTS','REB','AST','FG','3PT','FT','PF','TO'];
const keys=['points','rebounds','assists','fieldgoalsmadefieldgoalsattempted','threepointfieldgoalsmadethreepointfieldgoalsattempted','freethrowsmadefreethrowsattempted','fouls','turnovers'];
const val=(x,i)=>{const a=stat(x,fields[i]);return (a==='—'?stat(x,keys[i]):a).replace(/^(\d+)-(\d+)$/,'$1/$2')};
const number=v=>v==='—'||v===''||v==null?null:Number.isFinite(Number(v))?Number(v):null;
const period=p=>Number(p?.period?.number||0);
const playList=d=>Array.isArray(d?.plays)?d.plays:[];
const halfStatus=d=>{const s=d?.header?.competitions?.[0]?.status?.type||{};return s.state==='in'&&/HALFTIME/i.test([s.name,s.description,s.detail,s.shortDetail].join(' '))};
function phase(d){const c=d?.header?.competitions?.[0]||{},s=c.status||{};return {state:s.type?.state||'',period:Math.max(Number(s.period)||0,...playList(d).map(period)),half:halfStatus(d)}}
function unique(players){return [...new Map(players.filter(x=>id(x)).map(x=>[id(x),x])).values()]}
function position(x){return String(x?.a?.athlete?.position?.abbreviation||'').toUpperCase()}
function initial(items){const p=[...items];const center=p.find(x=>position(x)==='C');const guards=p.filter(x=>position(x)==='G');if(center&&guards.length>=2)return [...guards.slice(0,2),...p.filter(x=>x!==center&&!guards.slice(0,2).includes(x)),center];return p}
function keepSlots(items,previous){const by=new Map(items.map(x=>[id(x),x]));const slots=previous.slice(0,5).map(k=>by.get(k)||null);const seen=new Set(slots.filter(Boolean).map(id));const rest=initial(items.filter(x=>!seen.has(id(x))));while(slots.length<5)slots.push(null);return slots.map(x=>x||rest.shift()||null)}
function halfVerified(d,match,items){
 if(!halfStatus(d)||phase(d).period>2)return false;
 const lines=match?.linescores;if(!Array.isArray(lines)||lines.length<2||lines.slice(2).some(x=>{const n=number(x.displayValue??x.value);return n!==null&&n!==0}))return false;
 const points=lines.slice(0,2).map(x=>number(x.displayValue??x.value));const score=number(match.score);
 if(points.some(x=>x===null)||score===null||points[0]+points[1]!==score)return false;
 const totals=items.map(x=>number(val(x,0)));if(totals.some(x=>x===null)||totals.reduce((a,b)=>a+b,0)!==score)return false;
 // Each player's shooting totals must independently reconcile to his reported points.
 // Reject mixed-period box rows even when the team scoreboard happens to match.
 for(const item of items){const pair=i=>{const m=val(item,i).match(/^(\d+)\/(\d+)$/);return m?[Number(m[1]),Number(m[2])]:null};const fg=pair(3),three=pair(4),ft=pair(5);if(!fg||!three||!ft||[fg,three,ft].some(x=>x[0]>x[1])||three[0]>fg[0]||three[1]>fg[1]||2*fg[0]+three[0]+ft[0]!==number(val(item,0)))return false}
 const end=playList(d).slice().reverse().find(p=>period(p)===2&&/end of (?:the )?2nd quarter|halftime/i.test([p.text,p.shortDescription].join(' ')));
 if(end){const v=number(match.homeAway==='home'?end.homeScore:match.homeAway==='away'?end.awayScore:null);if(v!==null&&v!==score)return false}
 // Check that the total playing time is consistent with 24 minutes of team play.
 // ESPN often rounds individual minute totals; allow one minute per participant.
 const mins=items.map(x=>{const v=stat(x,'MIN')==='—'?stat(x,'minutes'):stat(x,'MIN');const m=v.match(/^(\d+):(\d{2})$/);return m?Number(m[1])+Number(m[2])/60:number(v)});
 if(mins.some(x=>x===null)||Math.abs(mins.reduce((a,b)=>a+b,0)-120)>Math.min(8,items.length*.6))return false;
 // A post-break play in a stale Q2 payload must never be treated as first-half data.
 return true;
}
function makePlan(){let prior=[],maxPeriod=0,lastState='',wasHalf=false;return {
 accept(d){const p=phase(d);if(p.half&&(maxPeriod>=3||p.period>2))return false;if(p.period&&p.period<maxPeriod)return false;if(lastState==='post'&&p.state!=='post')return false;if(p.period)maxPeriod=Math.max(maxPeriod,p.period);lastState=p.state||lastState;return true},
 select(d,match,players){const p=phase(d),all=unique(players);const active=all.filter(x=>x.a.active===true||x.a.athlete?.active===true);let result,verified=false,pending=false;
 if(p.half){verified=halfVerified(d,match,all);pending=!verified;result=verified?[...all].sort((a,b)=>Number(val(b,0))-Number(val(a,0))||Number(val(b,1))-Number(val(a,1))||Number(val(b,2))-Number(val(a,2))||id(a).localeCompare(id(b))).slice(0,5):[];wasHalf=true}
 else if(p.state==='in'&&active.length===5){result=keepSlots(active,wasHalf?[]:prior);verified=true;wasHalf=false}
 else{const by=new Map(all.map(x=>[id(x),x]));const held=prior.map(x=>by.get(x)).filter(Boolean);result=keepSlots(held.length===5?held:all.slice(0,5),wasHalf?[]:prior);wasHalf=false}
 result=result.filter(Boolean);if(!p.half&&result.length===5)prior=result.map(id);
 return {ranked:result,active,verified,half:p.half,pending,period:p.period,state:p.state};
 }}}
function shots(d,player,stopAt){const seen=new Set(),out=[];if(!player)return out;for(const p of playList(d)){if(stopAt&&period(p)>stopAt)continue;const k=String(p.id||p.sequenceNumber||'');if(!k||seen.has(k))continue;seen.add(k);const aid=String(p.participants?.[0]?.athlete?.id||p.athlete?.id||'');if(aid!==player)continue;const text=[p.text,p.type?.text].join(' ');if(/free[\s-]?throw/i.test(text)||p.shootingPlay!==true||typeof p.scoringPlay!=='boolean')continue;if(p.scoringPlay&&![2,3].includes(Number(p.scoreValue)))continue;out.push({seq:Number(p.sequenceNumber)||out.length,make:p.scoringPlay})}return out.sort((a,b)=>a.seq-b.seq).slice(-3).map(x=>x.make)}
function renderRow(row,item,d,plan){
 // The existing row and portrait remain mounted; only new player identity changes image.
 const portrait=row.querySelector('.portrait'),name=row.querySelector('.player'),stats=row.querySelector('.stats');
 let details=row.querySelector('.arena-card-meta');
 if(!details){details=document.createElement('div');details.className='arena-card-meta';details.innerHTML='<span class="arena-jersey"></span><span class="arena-pos"></span><span class="arena-shotstrip"><span>LAST 3 FG</span><i></i><i></i><i></i><b></b></span>';row.append(details)}
 if(stats.children.length!==8){stats.replaceChildren(...fields.map(f=>{const el=document.createElement('div');const a=document.createElement('small'),b=document.createElement('b');a.textContent=f;b.textContent='—';el.append(a,b);return el}))}
 const a=item?.a?.athlete||{},key=id(item)+'|'+String(a.headshot?.href||'');row.dataset.arenaPosition=position(item);row.dataset.arenaPlayer=id(item);
 if(portrait.dataset.arenaPlayerKey!==key){portrait.dataset.arenaPlayerKey=key;portrait.textContent='';if(item&&/^https:\/\//.test(a.headshot?.href||'')){const img=document.createElement('img');img.alt='';img.src=a.headshot.href;img.onerror=()=>{if(portrait.dataset.arenaPlayerKey===key)portrait.textContent='HEADSHOT UNAVAILABLE'};portrait.append(img)}else portrait.textContent=item?'HEADSHOT UNAVAILABLE':'—'}
 name.textContent=item?a.displayName||a.fullName||'PLAYER':plan.pending?'FIRST-HALF STATS PENDING':'PLAYER DATA PENDING';name.style.fontSize='';
 details.querySelector('.arena-jersey').textContent=a.jersey?'#'+a.jersey:'';details.querySelector('.arena-pos').textContent=position(item);
 const dots=shots(d,id(item),plan.half?2:0);details.querySelectorAll('i').forEach((el,i)=>{el.dataset.result=dots[i]===undefined?'unknown':dots[i]?'make':'miss'});
 const mins=stat(item,'MIN')==='—'?stat(item,'minutes'):stat(item,'MIN');details.querySelector('b').textContent='MIN '+mins;
 stats.querySelectorAll('b').forEach((el,i)=>{el.textContent=item?val(item,i):'—'});
}
const api={phase,makePlan,halfVerified,shots,renderRow,fields,val};g.ManCaveNBAFormation=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window==='undefined'?globalThis:window);
