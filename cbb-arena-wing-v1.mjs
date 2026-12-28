// Opt-in CBB wing presentation. Existing live score, player and substitution engines own the data.
import {artwork} from './cbb-review/cbb-artwork.mjs';
const q=new URLSearchParams(location.search),app=document.getElementById('app');
if(app&&q.get('sport')==='cbb'&&q.get('wingArt')==='cbb-arena-v1'){
 const id=String(q.get('eventId')||''),assigned=q.get('teamId'),norm=v=>String(v||'').normalize('NFKD').replace(/[^a-z0-9]/gi,'').toLowerCase(),bg=document.createElement('img');bg.className='cbb-arena-backdrop';bg.alt='';document.body.prepend(bg);
 const info=document.createElement('div');info.className='arena-game-state';app.querySelector('.header')?.after(info);
 const role=document.createElement('div');role.className='arena-lineup-state';app.querySelector('.band')?.after(role);
 const review=document.createElement('div');review.className='arena-review-label';document.body.append(review);
 let latest=null,selected='',disposed=false;
 function refresh(){
  if(disposed||!latest)return;
  const c=latest.header?.competitions?.[0],teams=c?.competitors||[];
  const match=teams.find(t=>assigned?String(t.team?.id)===assigned:[t.team?.displayName,t.team?.abbreviation,t.team?.name].some(n=>norm(n)===norm(q.get('team'))));
  if(!match)return;const tid=String(match.team.id);
  if(tid!==selected){selected=tid;const a=artwork[tid];if(a?.wing){bg.onload=()=>bg.hidden=false;bg.onerror=()=>bg.hidden=true;bg.src='./'+a.wing;}else{bg.removeAttribute('src');bg.hidden=true}}
  const state=c.status?.type?.state,preview=q.get('arenaPreview')==='1';
  document.documentElement.classList.toggle('cbb-arena-wing',state==='in'||preview);globalThis.CbbNeon?.apply(document.documentElement,{id:tid});
  const rows=(latest.boxscore?.players||[]).find(t=>String(t.team?.id)===tid)?.statistics||[];
  const active=rows.flatMap(g=>g.athletes||[]).filter(p=>!p.didNotPlay&&(p.active===true||p.athlete?.active===true));
  role.textContent=state==='post'?'GAME PARTICIPANTS':c.status?.type?.name==='STATUS_HALFTIME'?'HALFTIME':active.length===5?'ON COURT':'GAME PARTICIPANTS';
  const period=Number(c.status?.period),clock=c.status?.displayClock||'',label=period===1?'FIRST HALF':period===2?'SECOND HALF':period>2?'OVERTIME '+(period-2):'';
  info.textContent=[label,clock].filter(Boolean).join(' · ');info.hidden=!info.textContent;
  review.textContent=(preview?'RECORDED REVIEW · ':'')+(artwork[tid]?.wing?'TEAM ARENA ARTWORK':'TEAM ARTWORK UNAVAILABLE · NEUTRAL BACKGROUND');
 }
 const on=e=>{const x=e.detail;if(x?.sport!=='cbb'||String(x.eventId)!==id||String(x.summary?.header?.league?.id)!=='41'||String(x.summary?.header?.id)!==id)return;latest=x.summary;refresh()};
 addEventListener('mancave-basketball-snapshot',on);addEventListener('pagehide',()=>{disposed=true;removeEventListener('mancave-basketball-snapshot',on)},{once:true});
}
