'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{execFileSync}=require('node:child_process');
const PROJECT='man-cave-left-right',INSTANCE='man-cave-left-right-default-rtdb',PIN='firebase-tools@15.38.0';
const OLD="newData.isString() && newData.val().matches(/^(playstation-5|game-time|nfl-game-day|xbox-and-chill|nba-2k27|play-madden|gta6|watch-wwe|first-amendment-audits)$/)";
const NEW=OLD.replace('|play-madden|gta6','|play-madden|madden-franchise|madden-franchise-restore|gta6');
function migrate(rules){
 const updated=JSON.parse(JSON.stringify(rules)),matches=[];
 for(const [uid,scope] of Object.entries(updated.rules?.hardwareScenes||{})){if(!/^[A-Za-z0-9_-]{1,128}$/.test(uid))continue;const request=scope?.request,scene=request?.scene;if([OLD,NEW].includes(scene?.['.validate']))matches.push({uid,scope,request,scene});}
 if(matches.length!==1)throw Error('Expected one explicit owner scene scope. No rules changed.');
 const {uid,scope,request,scene}=matches[0];
 const read=scope['.read'];const pair=typeof read==='string'&&read.match(/^auth != null && \(auth\.uid === '([A-Za-z0-9_-]{1,128})' \|\| auth\.uid === '([A-Za-z0-9_-]{1,128})'\)$/);
 if(!pair||pair[1]!==uid||pair[2]===uid)throw Error('Unexpected owner and companion read scope. No rules changed.');
 const bridge=pair[2];
 const expectedWrite="auth != null && ((auth.uid === '"+uid+"' && newData.exists() && (!data.exists() || data.child('expiresAt').val() <= now)) || (auth.uid === '"+bridge+"' && data.exists() && !newData.exists()))";
 const expectedValidate="newData.hasChildren(['version','id','scene','uid','issuedAt','expiresAt']) && newData.child('version').val() === 1 && newData.child('uid').val() === '"+uid+"' && newData.child('id').isString() && newData.child('id').val().matches(/^[-a-zA-Z0-9]{16,80}$/) && newData.child('issuedAt').isNumber() && newData.child('issuedAt').val() <= now + 2000 && newData.child('expiresAt').val() === newData.child('issuedAt').val() + 30000 && newData.child('expiresAt').val() > now";
 if(request['.write']!==expectedWrite||request['.validate']!==expectedValidate)throw Error('Unexpected owner/companion request restrictions. No rules changed.');
 scene['.validate']=NEW;return updated;
}
function equal(a,b){const norm=x=>Array.isArray(x)?x.map(norm):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,norm(x[k])])):x;return JSON.stringify(norm(a))===JSON.stringify(norm(b));}
function firebase(args,cwd){return execFileSync('npx',['--yes',PIN,...args],{cwd,encoding:'utf8',timeout:180000,maxBuffer:4*1024*1024,env:{...process.env,CI:'true'},stdio:['ignore','pipe','pipe']});}
function readRules(cwd){const f=path.join(cwd,'live-readback.json');if(fs.existsSync(f))fs.unlinkSync(f);firebase(['database:get','/.settings/rules','--project',PROJECT,'--instance',INSTANCE,'-o',f,'--non-interactive'],cwd);let d=JSON.parse(fs.readFileSync(f,'utf8'));if(typeof d==='string')d=JSON.parse(d);if(!d.rules||typeof d.rules!=='object')throw Error('Unable to read exact live rules; no rules changed.');return d;}
function main(){
 process.umask(0o077);delete process.env.FIREBASE_DATABASE_EMULATOR_HOST;
 const dir=fs.mkdtempSync(path.join(os.homedir(),'.madden-firebase-rules-'));fs.chmodSync(dir,0o700);
 const original=readRules(dir),updated=migrate(original);
 if(equal(original,updated)){console.log('MADDEN FRANCHISE SCENE RULES ALREADY PRESENT — verified live.');return;}
 fs.writeFileSync(path.join(dir,'original.rules.json'),JSON.stringify(original,null,2),{mode:0o600});
 fs.writeFileSync(path.join(dir,'database.rules.json'),JSON.stringify(updated,null,2),{mode:0o600});
 
 if(!equal(readRules(dir),original))throw Error('Live rules changed during preparation; no rules published.');
 firebase(['database:set','/.settings/rules',path.join(dir,'database.rules.json'),'--force','--project',PROJECT,'--instance',INSTANCE,'--non-interactive'],dir);
 if(!equal(readRules(dir),updated))throw Error('Readback mismatch; inspect private backup before retrying.');
 console.log('MADDEN FRANCHISE SCENE RULES PUBLISHED AND VERIFIED — all other rules preserved.');console.log('Private backup retained in',dir);
}
if(require.main===module){try{main()}catch(e){console.error('Rule update stopped:',e.message?.startsWith('Command failed')?'Firebase CLI operation failed; verify Google sign-in and project permissions. No unrestricted rules were applied.':e.message);process.exitCode=1}}
module.exports={migrate,equal};
