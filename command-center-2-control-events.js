'use strict';
(function(){
  const isEmbedded=window.parent!==window;
  const states=new Map();
  function post(value){if(isEmbedded)window.parent.postMessage(value,location.origin)}
  window.addEventListener('man-cave-board-update',e=>{
    const d=e.detail;if(!d||!['left','right','third','analytics'].includes(d.side))return;
    const value={type:'mcsb2:board-state',side:d.side,label:String(d.label||'Unassigned').slice(0,180)};
    states.set(d.side,value);post(value);
  });
  window.addEventListener('mancave-game-command-accepted',e=>{
    const d=e.detail;if(!d)return;
    post({type:'mcsb2:command-accepted',cable:(d.cable||[]).filter(x=>['Center','Top Left','Top Right','Side'].includes(x)),label:[d.game?.away?.fullName,d.game?.home?.fullName].filter(Boolean).join(' vs ')});
  });
  window.addEventListener('message',e=>{
    if(!isEmbedded||e.origin!==location.origin||e.source!==window.parent||e.data?.type!=='mcsb2:status-request')return;
    states.forEach(post);
  });
  if(isEmbedded){document.body.classList.add('cc-embedded');document.querySelector('.ccReturn')?.remove()}
})();
