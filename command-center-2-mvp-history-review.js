/* Review-only historical award winners explorer. */
'use strict';
(function(){
 const norm=s=>String(s??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
 const match=(rows,q)=>{const terms=norm(q).split(' ').filter(Boolean);return rows.filter(r=>terms.every(t=>norm([r.year,r.player,r.team].join(' ')).includes(t)))};
 const counts=rows=>{const m=new Map();for(const r of rows)m.set(r.player,(m.get(r.player)||0)+1);return [...m].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))};
 let archive=null,league='NFL',q='',mode='seasons',busy=false,error='',seq=0;
 function show(){
 const keys=Object.keys(archive?.series||{}),entry=archive?.series?.[league],rows=match(entry?.rows||[],q);
 const tabs=keys.map(k=>'<button type="button" data-mvp-league="'+E(k)+'" aria-pressed="'+(k===league)+'">'+E(k)+'</button>').join('');
 const table=busy?'<p role="status">Loading awards…</p>':error?'<p role="alert">'+E(error)+'</p>':mode==='seasons'?ccDataTable(['Season','Award recipient','Team / school'],rows.slice().reverse().map(r=>[r.year,r.player,r.team||'Not supplied'])):ccDataTable(['Recipient as reported','Awards'],counts(rows));
 modal('<h2>Historical award winners</h2><div class="grid">'+tabs+'</div><h3>'+E(entry?.award||'Most valuable players')+'</h3><p class="sub">'+(entry?entry.first+'–'+entry.last+' · '+E(league):'Historical awards archive')+'</p><form id="mvpHistoryForm"><label for="mvpHistoryQ">Search player, team or season</label><input id="mvpHistoryQ" class="cc-select" value="'+E(q)+'" placeholder="Elway, Boston, 1987"><button type="submit">Search</button></form><div class="grid"><button type="button" data-mvp-mode="seasons" aria-pressed="'+(mode==='seasons')+'">Season winners</button><button type="button" data-mvp-mode="counts" aria-pressed="'+(mode==='counts')+'">Awards by recipient</button></div><p class="sub">'+rows.length+' matching awards. Shared selections count once per recipient. Counts reflect the active filter; names are source labels, not linked identities.</p>'+table+(entry?'<p class="sub"><a href="'+E(entry.sourceUrl)+'" target="_blank" rel="noopener">Attributed source and references</a> · Wikipedia contributors · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>. Season-ending year used for NBA, ABA and NHL. NFL and NCAA use season start year. No award was given in the canceled 2004–05 NHL season.</p>':''));
 }
 async function open(){const ticket=++seq;q='';mode='seasons';error='';busy=true;show();try{if(!archive){const r=await fetch('./historical-data/awards/mvp.json',{cache:'no-cache'});if(!r.ok)throw Error('Unavailable');const d=await r.json();if(!d.series||Object.keys(d.series).length<6)throw Error('Coverage mismatch');archive=d}}catch{if(ticket===seq)error='Verified awards archive unavailable; no winners inferred.'}finally{if(ticket===seq){busy=false;show()}}}
 const prior=home;home=function(){return prior()+'<section class="panel"><h3>Historical awards</h3><p class="sub">MVPs, Hart Trophy and Heisman winners by season.</p><button type="button" data-mvp-open>Explore award history ›</button></section>'};
 document.addEventListener('click',e=>{if(e.target.closest('[data-mvp-open]')){open();return}const b=e.target.closest('[data-mvp-league]');if(b&&archive?.series[b.dataset.mvpLeague]){league=b.dataset.mvpLeague;q='';mode='seasons';show()}const m=e.target.closest('[data-mvp-mode]');if(m){mode=m.dataset.mvpMode;show()}});
 document.addEventListener('submit',e=>{if(e.target.id==='mvpHistoryForm'){e.preventDefault();q=document.getElementById('mvpHistoryQ')?.value||'';show()}});
 window.MCSBAwardsHistory={match,counts,open};
 if(typeof view!=='undefined'&&view==='home'&&typeof render==='function')render();
})();
