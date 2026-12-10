/* Review-only retired-number history. */
'use strict';
(function(){
 const norm=s=>String(s??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 const match=(rows,q,status)=>rows.filter(r=>(!status||r.status===status)&&norm(q).split(/\s+/).filter(Boolean).every(t=>norm([r.player,r.team,r.number,r.date].join(' ')).includes(t)));
 let archive=null,league='NFL',q='',status='',page=0,busy=false,error='';
 function show(){
 const keys=Object.keys(archive?.series||{});if(keys.length&&!keys.includes(league))league=keys[0];
 const entry=archive?.series?.[league],all=entry?.rows||[],rows=match(all,q,status),size=60;
 const options=(a,s)=>a.map(v=>'<option '+(v===s?'selected':'')+'>'+E(v)+'</option>').join('');
 page=Math.min(page,Math.max(0,Math.ceil(rows.length/size)-1));
 modal('<h2>Retired jersey numbers</h2><p class="sub">Source-listed numeric honors. Team retirements, league-wide retirements, symbolic honors and former or scheduled retirements are not interchangeable.</p><form id="retiredNumberForm"><label for="retiredNumberLeague">League</label><select id="retiredNumberLeague" class="cc-select">'+options(keys,league)+'</select><label for="retiredNumberStatus">Status</label><select id="retiredNumberStatus" class="cc-select"><option value="">All source statuses</option>'+options([...new Set(all.map(r=>r.status))],status)+'</select><label for="retiredNumberQ">Search player, team or number</label><input id="retiredNumberQ" class="cc-select" value="'+E(q)+'" placeholder="Elway, Broncos, 7"><button type="submit">Search</button></form>'+(busy?'<p role="status">Loading jersey history…</p>':error?'<p role="alert">'+E(error)+'</p>':'<p class="sub">'+rows.length+' matching honors · '+(rows.length?page*size+1:0)+'–'+Math.min((page+1)*size,rows.length)+'</p>'+ccDataTable(['No.','Honoree','Team / scope','Retirement date','Source status'],rows.slice(page*size,(page+1)*size).map(r=>[r.number,r.player,r.team,r.date||'Not supplied',r.status]))+'<div class="grid"><button data-retired-page="-1" '+(page===0?'disabled':'')+'>Previous</button><button data-retired-page="1" '+((page+1)*size>=rows.length?'disabled':'')+'>Next</button></div>')+(entry?'<p class="sub"><a href="'+E(entry.sourceUrl)+'" target="_blank" rel="noopener">Original source and notes</a> · Wikipedia contributors · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>. No eligibility or current jersey availability inferred. Non-numeric banners excluded.</p>':'')+(archive?.gaps?.length?'<details><summary>Unverified leagues</summary>'+archive.gaps.map(g=>'<p>'+E(g.league+' · '+g.reason)+'</p>').join('')+'</details>':''));
 }
 async function open(){q='';status='';page=0;busy=true;error='';show();try{if(!archive){const r=await fetch('./historical-data/honors/retired-numbers.json',{cache:'no-cache'});if(!r.ok)throw Error('Unavailable');const d=await r.json();if(!d.series||Object.keys(d.series).length<2)throw Error('Coverage mismatch');archive=d}}catch{error='Verified retired-number archive unavailable.'}finally{busy=false;show()}}
 const prior=home;home=function(){return prior()+'<section class="panel"><h3>Retired jersey numbers</h3><p class="sub">Historic jersey honors by player, number and franchise.</p><button type="button" data-retired-numbers-open>Explore jersey history ›</button></section>'};
 document.addEventListener('click',e=>{if(e.target.closest('[data-retired-numbers-open]')){open();return}const p=e.target.closest('[data-retired-page]');if(p&&!p.disabled){page=Math.max(0,page+Number(p.dataset.retiredPage));show()}});
 document.addEventListener('change',e=>{if(e.target.id==='retiredNumberLeague'){league=e.target.value;status='';page=0;show()}if(e.target.id==='retiredNumberStatus'){status=e.target.value;page=0;show()}});
 document.addEventListener('submit',e=>{if(e.target.id==='retiredNumberForm'){e.preventDefault();q=document.getElementById('retiredNumberQ')?.value||'';page=0;show()}});
 window.MCSBRetiredNumbers={match,open};
 if(typeof view!=='undefined'&&view==='home'&&typeof render==='function')render();
})();
