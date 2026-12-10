/* Review-only historical annual leader explorer. */
'use strict';
(function(){
 const norm=s=>String(s??'').normalize('NFKD').toLowerCase().trim();
 let archive=null,league='NFL',metric='passing_yards',q='',error='',busy=false;
 const matching=(rows,q)=>{const terms=norm(q).split(/\s+/).filter(Boolean);return rows.filter(r=>terms.every(t=>norm([r.year,r.player,r.team,r.value].join(' ')).includes(t)))};
 function show(){
 const series=archive?.series||{},keys=Object.keys(series).filter(k=>k.startsWith(league+'|'));
 if(keys.length&&!keys.includes(league+'|'+metric))metric=keys[0].split('|')[1];
 const entry=series[league+'|'+metric],rows=matching(entry?.rows||[],q).sort((a,b)=>b.year-a.year);
 const choices=['NFL','AFL','AAFC'].map(l=>'<option '+(l===league?'selected':'')+'>'+l+'</option>').join('');
 const metrics=keys.map(k=>'<option value="'+E(k.split('|')[1])+'" '+(k===league+'|'+metric?'selected':'')+'>'+E(series[k].metric)+'</option>').join('');
 modal('<h2>Historical football league leaders</h2><p class="sub">Year-by-year leaders from the NFL, AFL and AAFC. These are league-leading seasons, not complete player statistics or combined career totals.</p><form id="annualLeaderForm"><label for="annualLeaderLeague">League</label><select id="annualLeaderLeague" class="cc-select">'+choices+'</select><label for="annualLeaderMetric">Category</label><select id="annualLeaderMetric" class="cc-select">'+metrics+'</select><label for="annualLeaderQ">Search year, player or team</label><input id="annualLeaderQ" class="cc-select" value="'+E(q)+'" placeholder="Denver, 2013, Manning"><button type="submit">Search</button></form>'+(busy?'<p role="status">Loading archive…</p>':error?'<p role="alert">'+E(error)+'</p>':'<p class="sub">'+rows.length+' matching leader records</p>'+ccDataTable(['Season','Player(s)','Value','Team','Games'],rows.map(r=>[r.year,r.player,r.value,r.team,r.games])))+(entry?'<p class="sub"><a href="'+E(entry.sourceUrl)+'" target="_blank" rel="noopener">Original attributed source and references</a> · Wikipedia contributors, <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>. Historical team names and source tie records retained.</p>':''));
 }
 async function open(){q='';error='';busy=true;show();try{if(!archive){const r=await fetch('./historical-data/annual-leaders/football.json',{cache:'no-cache'});if(!r.ok)throw Error('Unavailable');const d=await r.json();if(!d.series||Object.keys(d.series).length<12)throw Error('Coverage mismatch');archive=d}}catch{error='Verified leader archive unavailable; no statistics inferred.'}finally{busy=false;show()}}
 const prior=home;home=function(){return prior()+'<section class="panel"><h3>Historical league leaders</h3><p class="sub">NFL, AFL and AAFC season-by-season statistical leaders.</p><button type="button" data-annual-leaders>Browse football record book ›</button></section>'};
 document.addEventListener('click',e=>{if(e.target.closest('[data-annual-leaders]'))open()});
 document.addEventListener('change',e=>{if(e.target.id==='annualLeaderLeague'){league=e.target.value;q='';show()}if(e.target.id==='annualLeaderMetric'){metric=e.target.value;show()}});
 document.addEventListener('submit',e=>{if(e.target.id==='annualLeaderForm'){e.preventDefault();q=document.getElementById('annualLeaderQ')?.value||'';show()}});
 window.MCSBAnnualLeaders={matching,open};
 if(typeof view!=='undefined'&&view==='home'&&typeof render==='function')render();
})();
