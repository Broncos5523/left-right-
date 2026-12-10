/* Review-only expanded Hall of Fame index. */
'use strict';
(function(){
 const norm=s=>String(s??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
 const match=(rows,q)=>rows.filter(r=>norm(q).split(' ').filter(Boolean).every(t=>norm([r.name,r.year,r.role,...r.affiliations].join(' ')).includes(t)));
 let archive=null,hall='Pro football',query='',page=0,busy=false,error='';
 function show(){
 const keys=Object.keys(archive?.series||{});if(keys.length&&!keys.includes(hall))hall=keys[0];
 const entry=archive?.series?.[hall],rows=match(entry?.rows||[],query).sort((a,b)=>b.year-a.year||a.name.localeCompare(b.name)),size=60;
 page=Math.min(page,Math.max(0,Math.ceil(rows.length/size)-1));
 const options=keys.map(k=>'<option '+(k===hall?'selected':'')+'>'+E(k)+'</option>').join('');
 modal('<h2>Expanded Hall of Fame</h2><p class="sub">Induction classes, roles and historical affiliations. Basketball and hockey halls include international and non-league inductees; they are not NBA- or NHL-only.</p><form id="expandedHallForm"><label for="expandedHallSelect">Hall / category</label><select id="expandedHallSelect" class="cc-select">'+options+'</select><label for="expandedHallQuery">Search name, year, role or school/team</label><input id="expandedHallQuery" class="cc-select" value="'+E(query)+'" placeholder="Elway, Denver, 2004"><button type="submit">Search</button></form>'+(busy?'<p role="status">Loading induction records…</p>':error?'<p role="alert">'+E(error)+'</p>':'<p class="sub">'+rows.length+' matching induction records · '+(rows.length?page*size+1:0)+'–'+Math.min((page+1)*size,rows.length)+'</p>'+ccDataTable(['Inducted','Name','Role / position','Source affiliations'],rows.slice(page*size,(page+1)*size).map(r=>[r.year,r.name,r.role,r.affiliations.join(' · ')||'Not supplied']))+'<div class="grid"><button data-expanded-hall-page="-1" '+(page===0?'disabled':'')+'>Previous</button><button data-expanded-hall-page="1" '+((page+1)*size>=rows.length?'disabled':'')+'>Next</button></div>')+(entry?'<p class="sub"><a href="'+E(entry.sourceUrl)+'" target="_blank" rel="noopener">Original induction list and references</a> · Wikipedia contributors · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>. Source names and roles retained. Multiple inductions can overlap; absence is not proof of non-induction.</p>':'')+(archive?.gaps?.length?'<details><summary>Unverified categories ('+archive.gaps.length+')</summary>'+archive.gaps.map(g=>'<p class="sub">'+E(g.hall+' · '+g.reason)+'</p>').join('')+'</details>':''));
 }
 async function open(){query='';page=0;busy=true;error='';show();try{if(!archive){const r=await fetch('./historical-data/honors/expanded-halls.json',{cache:'no-cache'});if(!r.ok)throw Error('Unavailable');const d=await r.json();if(!d.series||Object.keys(d.series).length<2)throw Error('Coverage mismatch');archive=d}}catch{error='Verified expanded Hall of Fame archive unavailable.'}finally{busy=false;show()}}
 const prior=home;home=function(){return prior()+'<section class="panel"><h3>Expanded Hall of Fame</h3><p class="sub">Football, basketball, hockey and college induction history.</p><button type="button" data-expanded-hall-open>Explore induction classes ›</button></section>'};
 document.addEventListener('click',e=>{if(e.target.closest('[data-expanded-hall-open]')){open();return}const p=e.target.closest('[data-expanded-hall-page]');if(p&&!p.disabled){page=Math.max(0,page+Number(p.dataset.expandedHallPage));show()}});
 document.addEventListener('change',e=>{if(e.target.id==='expandedHallSelect'){hall=e.target.value;page=0;show()}});
 document.addEventListener('submit',e=>{if(e.target.id==='expandedHallForm'){e.preventDefault();query=document.getElementById('expandedHallQuery')?.value||'';page=0;show()}});
 window.MCSBExpandedHall={match,open};
 if(typeof view!=='undefined'&&view==='home'&&typeof render==='function')render();
})();
