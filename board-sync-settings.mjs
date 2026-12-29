// Master pause + independent signed trim. Effective delays always 0–120 seconds.
export const ROLES=Object.freeze(['left','right','top-left','top-right','analytics']);
export const clampDelay=v=>Math.max(0,Math.min(120,Math.round(Number(v)||0)));
export const clampOffset=v=>Math.max(-120,Math.min(120,Math.round(Number(v)||0)));
export const offsets=v=>Object.fromEntries(ROLES.map(k=>[k,clampOffset(v?.[k])]));
export const delay=(master,by,role)=>clampDelay(clampDelay(master)+clampOffset(by?.[role]));
export const isGame=v=>v?.type==='team'||v?.type==='analytics';
export function syncFields(role,master,by){
 const base={liveSync:delay(master,by,role),masterLiveSync:clampDelay(master)};
 return role==='analytics'?{...base,liveSyncOffset:clampOffset(by?.analytics),boardSyncOffsets:offsets(by),topLeftLiveSync:delay(master,by,'top-left'),topRightLiveSync:delay(master,by,'top-right')}:{...base,liveSyncOffset:clampOffset(by?.[role])};
}
export function syncPatch(state,master,by,role='master'){
 const p={},put=(side,fields)=>Object.entries(fields).forEach(([k,v])=>p[side+'/'+k]=v);
 if(role==='master'){
  for(const s of ['left','right','analytics'])if(isGame(state?.[s]))put(s,syncFields(s,master,by));
 }else if(ROLES.includes(role)){
  if(['left','right'].includes(role)&&isGame(state?.[role]))put(role,syncFields(role,master,by));
  if(isGame(state?.analytics)){
   // Metadata is separate from the other screen's actual effective delay.
   p['analytics/boardSyncOffsets']=offsets(by);
   p['analytics/masterLiveSync']=clampDelay(master);
   if(role==='analytics'){p['analytics/liveSync']=delay(master,by,role);p['analytics/liveSyncOffset']=clampOffset(by?.[role]);if(!Number.isFinite(state.analytics.topLeftLiveSync))p['analytics/topLeftLiveSync']=delay(master,by,'top-left');if(!Number.isFinite(state.analytics.topRightLiveSync))p['analytics/topRightLiveSync']=delay(master,by,'top-right')}
   if(role==='top-left')p['analytics/topLeftLiveSync']=delay(master,by,role);
   if(role==='top-right')p['analytics/topRightLiveSync']=delay(master,by,role);
  }
 }
 return p;
}
