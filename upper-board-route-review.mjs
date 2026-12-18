// Read-only upper TV routing. Existing Analytics assignment is authoritative.
export const scenes=['broncos-history','gta6','play-madden','nba-2k27','xbox-and-chill','first-amendment-audits','watch-wwe'];
export const sides=['top-left','top-right'];
const normalizeLeague=v=>({NCAAF:'CFB',NCAAB:'CBB',NCAAM:'CBB'})[String(v||'').toUpperCase()]||String(v||'').toUpperCase();
export function route(analytics,left,right,side){
 if(!sides.includes(side))return {mode:'wait'};
 const pick=analytics?.upperLibrary?.[side];
 if(scenes.includes(pick?.scene)&&Number.isFinite(pick.at))return {mode:'scene',scene:pick.scene,key:'library-'+pick.scene+pick.at,at:pick.at};
 if(analytics?.libraryBase)analytics=analytics.libraryBase;
 if(analytics?.type==='scene-artwork'&&scenes.includes(analytics.scene)&&analytics.scene!=='gta6'&&analytics.screen==='landscape-32'&&typeof analytics.transitionId==='string'&&/^scene-[a-z0-9-]{8,90}$/i.test(analytics.transitionId)&&Number.isFinite(analytics.transitionAt))return {mode:'scene',scene:analytics.scene,key:analytics.transitionId,at:analytics.transitionAt};
 const gtaWing=v=>v?.type==='gta6'||v?.type==='gta-gallery'&&v.view==='random';
 if(analytics?.type==='gta-map'&&analytics.map==='leonida'&&Number.isFinite(analytics.updatedAt)&&[left,right].every(v=>gtaWing(v)&&v.updatedAt===analytics.updatedAt))return {mode:'scene',scene:'gta6',key:'gta-'+analytics.updatedAt,at:analytics.updatedAt};
 const league=normalizeLeague(analytics?.league),event=String(analytics?.eventId||'');
 if(analytics?.type==='analytics'&&['NFL','CFB','NHL','NBA','WNBA','CBB','MLB'].includes(league)&&/^\d{5,15}$/.test(event))return {mode:'sports',league,event,key:league+':'+event,url:side==='top-left'?'stadium-seven-league-no-crop-review.html':'top-right-surface-router-review-v2.html'};
 return {mode:'wait'};
}
export function approvedAsset(catalog,scene,side){
 const a=catalog?.scenes?.[scene]?.[side];
 if(!scenes.includes(scene)||!sides.includes(side)||a?.status!=='approved'||!/^assets\/scenes\/[a-z0-9-]+\/upper-(left|right)\.(png|jpe?g|webp)$/.test(a.path||'')||!a.path.startsWith('assets/scenes/'+scene+'/upper-'+side.slice(4)+'.')||!/^[a-f0-9]{64}$/.test(a.sha256||'')||!Number.isInteger(a.width)||!Number.isInteger(a.height)||a.height<=0||Math.abs(a.width/a.height-16/9)>.015)return null;
 return a;
}
export const labels={touchdown:'TOUCHDOWN',fieldgoal:'FIELD GOAL',pick6:'PICK SIX',safety:'SAFETY',int:'INTERCEPTION',fum:'FUMBLE RECOVERY',downs:'TURNOVER ON DOWNS',goal:'GOAL',pp:'POWER-PLAY GOAL',hat:'HAT TRICK'};
export const effectKind={touchdown:'td',fieldgoal:'fg',pick6:'pick6',safety:'safety',int:'int',fum:'fum',downs:'downs',goal:'goal',pp:'pp',hat:'hat'};
