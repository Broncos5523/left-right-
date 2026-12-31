export const sceneIds=Object.freeze(['playstation-5','game-time','nfl-game-day','xbox-and-chill','nba-2k27','play-madden','madden-franchise','madden-franchise-restore','gta6','watch-wwe','first-amendment-audits']);
export function makeRequest(scene,uid,now,id){
 if(!sceneIds.includes(scene)||typeof uid!=='string'||!uid||!Number.isSafeInteger(now)||!/^[-a-zA-Z0-9]{16,80}$/.test(id))throw Error('Invalid scene request');
 return {version:1,id,scene,uid,issuedAt:now,expiresAt:now+30000};
}
export function validateRequest(value,uid,now){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join(',')!=='expiresAt,id,issuedAt,scene,uid,version'||value.version!==1||value.uid!==uid)return false;
 try{const expected=makeRequest(value.scene,uid,value.issuedAt,value.id);return value.expiresAt===expected.expiresAt&&value.issuedAt<=now+2000&&value.expiresAt>now;}catch{return false;}
}
