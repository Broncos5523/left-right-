'use strict';
(function(){
  const isEmbedded=window.parent!==window;
  const states=new Map();let connected=null;
  function post(value){if(isEmbedded)window.parent.postMessage(value,location.origin)}
  function connection(){const status=window.ManCaveBridge?.wingStatus?.();if(!status)return;const next=status.connected===true;if(next!==connected){connected=next;if(!next)states.clear();post({type:'mcsb2:connection',connected:next})}}
  window.addEventListener('man-cave-board-update',e=>{
    const d=e.detail;if(!d||!['left','right','third','analytics'].includes(d.side))return;connection();
    if(connected===false)return;
    const value={type:'mcsb2:board-state',side:d.side,label:String(d.label||'Unassigned').slice(0,180),at:Date.now()};
    states.set(d.side,value);post(value);
  });
  window.addEventListener('man-cave-board-read-error',e=>{const side=e.detail?.side;if(!['left','right','third','analytics'].includes(side))return;states.delete(side);post({type:'mcsb2:board-read-error',side});});
  window.addEventListener('mancave-game-command-accepted',e=>{
    const d=e.detail;if(!d||!Array.isArray(d.cable))return;
    const cable=d.cable.filter(x=>['Center','Top Left','Top Right','Side'].includes(x));if(!cable.length)return;
    const team=t=>t?.abbr||t?.fullName||t?.name;
    post({type:'mcsb2:command-accepted',cable,label:[team(d.game?.away),team(d.game?.home)].filter(Boolean).join(' vs ')||'Tuning request accepted',at:Date.now()});
  });
  window.addEventListener('message',e=>{
    if(!isEmbedded||e.origin!==location.origin||e.source!==window.parent||e.data?.type!=='mcsb2:status-request')return;
    connection();if(connected!==null)post({type:'mcsb2:connection',connected});states.forEach(post);
  });
  if(isEmbedded){document.body.classList.add('cc-embedded');document.querySelector('.ccReturn')?.remove();setInterval(connection,1500)}
})();
