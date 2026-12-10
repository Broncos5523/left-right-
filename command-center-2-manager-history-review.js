/* Review-only baseball managerial career archive. */
'use strict';
(function(){
 const norm=s=>String(s??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 const match=(rows,q)=>rows.filter(r=>norm(q).split(/\s+/).filter(Boolean).every(t=>norm([r.name,r.first,r.last,...r.seasons.map(s=>s.team+' '+s.year)].join(' ')).includes(t)));
 const pct=r=>r.wins+r.losses?(r.wins/(r.wins+r.losses)).toFixed(3):'—';
 let data=null,q='',selected=null,page=0,busy=false,error='';
 function show(){
 const rows=match(data?.managers||[],q),size=50;
 page=Math.min(page,Math.max(0,Math.ceil(rows.length/size)-1));
 const list=selected?'<button data-manager-back>‹ All managers</button><h3>'+E(selected.name)+'</h3>'+ccDataTable(['Games','Wins','Losses','Win %'],[[selected.career.games,selected.career.wins,selected.career.losses,pct(selected.career)]])+ccDataTable(['Year','Team','G','W','L','Win %'],selected.seasons.map(s=>[s.year,s.team,s.games,s.wins,s.losses,pct(s)]))+ccDataTable(['Year','Award','League'],selected.awards.map(a=>[a.year,a.award,a.league])):'<p class="sub">'+rows.length+' matching managers · '+(rows.length?page*size+1:0)+'–'+Math.min((page+1)*size,rows.length)+' · ordered by career wins</p><div class="grid">'+rows.slice(page*size,(page+1)*size).map(r=>'<button class="tile" data-manager-id="'+E(r.id)+'"><span class="tile-copy"><b>'+E(r.name)+'</b><small>'+r.first+'–'+r.last+' · '+r.career.wins+' W · '+r.career.losses+' L · '+pct(r.career)+'</small></span><span>›</span></button>').join('')+'</div><div class="grid"><button data-manager-page="-1" '+(page===0?'disabled':'')+'>Previous</button><button data-manager-page="1" '+((page+1)*size>=rows.length?'disabled':'')+'>Next</button></div>';
 modal('<h2>Baseball managerial careers</h2><p class="sub">Search managerial records by name, season or team. Career wins and losses use regular-season stints; no postseason championships inferred.</p><form id="managerHistoryForm"><label for="managerHistoryQ">Search name, team or year</label><input id="managerHistoryQ" class="cc-select" value="'+E(q)+'" placeholder="Connie Mack, Red Sox, 2004"><button type="submit">Search</button></form>'+(busy?'<p role="status">Loading careers…</p>':error?'<p role="alert">'+E(error)+'</p>':list)+'<p class="sub">'+E(data?.copyright||'SABR Lahman Database')+' · <a href="https://sabr.org/lahman-database/" target="_blank" rel="noopener">Source</a> · <a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noopener">CC BY-SA 3.0</a>.</p>');
 }
 async function open(){q='';selected=null;page=0;busy=true;error='';show();try{if(!data){const r=await fetch('./historical-data/coaches/mlb-managers.json',{cache:'no-cache'});if(!r.ok)throw Error('Unavailable');const d=await r.json();if(d.managers?.length<600||!d.managers)throw Error('Coverage mismatch');data=d}}catch{error='Verified managerial archive unavailable.'}finally{busy=false;show()}}
 const prior=home;home=function(){return prior()+'<section class="panel"><h3>Baseball managerial careers</h3><p class="sub">Career records, season stints and awards.</p><button type="button" data-manager-history-open>Explore manager history ›</button></section>'};
 document.addEventListener('click',e=>{if(e.target.closest('[data-manager-history-open]')){open();return}const b=e.target.closest('[data-manager-id]');if(b){selected=data?.managers.find(r=>r.id===b.dataset.managerId);show()}if(e.target.closest('[data-manager-back]')){selected=null;show()}const p=e.target.closest('[data-manager-page]');if(p&&!p.disabled){page=Math.max(0,page+Number(p.dataset.managerPage));show()}});
 document.addEventListener('submit',e=>{if(e.target.id==='managerHistoryForm'){e.preventDefault();q=document.getElementById('managerHistoryQ')?.value||'';selected=null;page=0;show()}});
 window.MCSBManagerHistory={match,open,pct};
 if(typeof view!=='undefined'&&view==='home'&&typeof render==='function')render();
})();
