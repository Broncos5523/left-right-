'use strict';
(function(){
 const key='mcsb2-saved-board-presets-v1';let message='',busy=false;
 const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function read(){try{const x=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(x)?x.slice(0,20):[]}catch{return []}}
 function render(){const node=document.getElementById('content');if(!node||!document.querySelector('[data-nav="presets"].active'))return;
  const presets=read(),bridge=window.ManCaveBridge,signed=bridge?.wingStatus?.().connected;
  node.innerHTML='<div class="sectionTitle"><div><h2>Saved screen presets</h2><p>Capture and restore your current board layout.</p></div></div><section class="liveBridge"><h3>Save current assignments</h3><p>Includes the Left and Right wings, portrait display and Analytics Center when assigned. Cable tuning stays in the existing game/network controls.</p><form id="ccPresetForm"><label for="ccPresetName">Preset name</label><input id="ccPresetName" required maxlength="50" placeholder="Broncos game day" style="display:block;width:100%;padding:12px;margin:10px 0;background:#0b1825;border:1px solid #48677d;color:white;border-radius:8px"><button type="submit" class="btn primary" '+(!signed?'disabled':'')+'>Save current layout</button></form><p role="status" id="ccPresetStatus">'+escape(message||(!signed?'Connect Firebase in Settings to load and save current assignments.':'Saving a preset stores this layout on your controller. Apply sends its listed board assignments.'))+'</p></section><div class="presetGrid">'+presets.map(p=>'<section class="liveBridge"><h3>'+escape(p.name)+'</h3><p>'+Object.entries(p.assignments||{}).map(([side,a])=>escape(side+': '+(a.team||a.board||a.type))).join('<br>')+'</p><button class="btn primary" data-cc-preset="'+escape(p.id)+'" '+(busy||!signed?'disabled':'')+'>Apply preset</button><button class="btn subtle" data-cc-preset-remove="'+escape(p.id)+'" '+(busy?'disabled':'')+'>Remove saved preset</button></section>').join('')+'</div>';
 }
 document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;
  if(b.dataset.nav==='presets'){render();return}
  if(b.dataset.ccPresetRemove){const p=read().filter(p=>p.id!==b.dataset.ccPresetRemove);localStorage.setItem(key,JSON.stringify(p));message='Saved preset removed.';render();return}
  if(!b.dataset.ccPreset||busy)return;const preset=read().find(p=>p.id===b.dataset.ccPreset);if(!preset)return;
  busy=true;message='Sending saved board assignments…';render();
  try{const r=await window.ManCaveBridge.sendPresetAssignments(preset.assignments);message='Firebase accepted '+r.targets.length+' board assignments. TV playback is not independently confirmed.'}catch(err){message='Preset not applied: '+err.message}finally{busy=false;render()}
 });
 document.addEventListener('submit',e=>{if(e.target.id!=='ccPresetForm')return;e.preventDefault();const name=document.getElementById('ccPresetName').value.trim();if(!name)return;const assignments=window.ManCaveBridge?.presetSnapshot?.();if(!assignments||!Object.keys(assignments).length){message='No saved Firebase board assignments are available to capture.';render();return}
  const p=read();p.unshift({id:Date.now().toString(36),name,assignments,createdAt:new Date().toISOString()});localStorage.setItem(key,JSON.stringify(p.slice(0,20)));message='Preset saved on this controller. No TV command sent.';render();
 });
 window.addEventListener('man-cave-board-update',render);render();
})();
