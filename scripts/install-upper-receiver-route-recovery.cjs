#!/usr/bin/env node
'use strict';
// Repair the shared 8794 startup router only. Existing scene, FX, artwork,
// release, private assets and assignment functions remain intact.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),vm=require('node:vm');
const MARK='upper-receiver-verified-route-v1';
const ANCHOR="if(!followScene)return send(res,200,'text/html; charset=utf-8',allowLocalFX?fxPage():followPage);";
const PATCHED="if(!followScene){let page=allowLocalFX?fxPage():followPage;if(allowFootballPreview&&nflNbaRoot&&u.searchParams.get('boardRelease')!=='legacy'){try{let a=await readAssignment();if(a?.mode==='integrated'&&Object.hasOwn(additionalRenderers,a.league))a={...a,mode:'sports'};if(verifiedSport(a)){let d=null;try{const sport=a.league==='NBA'?'basketball/nba':'football/nfl';const v=await receiverDeadline(request('https://site.api.espn.com/apis/site/v2/sports/'+sport+'/summary?event='+a.event),4500);d=JSON.parse(v.body.toString())}catch{}page=verifiedInitialPage(page,a,d)}}catch{}}return send(res,200,'text/html; charset=utf-8',page);}";
function verifiedSport(a){return !!a&&a.mode==='sports'&&['NFL','NBA'].includes(a.league)&&/^\d{5,15}$/.test(String(a.event))}
function verifiedTarget(a,d){
 if(!verifiedSport(a)||String(d?.header?.id)!==String(a.event))return '';
 const c=d?.header?.competitions;if(!Array.isArray(c)||c.length!==1)return '';
 const t=c[0]?.status?.type;if(!t)return '';const name=String(t.name||'');
 if(/CANCEL|POSTPON|SUSPEND|FORFEIT/i.test(name))return '';
 const phase=t.state==='pre'?'pre':t.state==='in'?'live':t.state==='post'&&t.completed===true&&/FINAL|COMPLETE/i.test(name)?'post':'';
 if(!phase)return '';const e=encodeURIComponent(a.event);
 if(a.league==='NFL')return phase==='live'?'/nfl-field-art-review.html?league=NFL&eventId='+e+'&screen=tv':'/nfl-phase-review.html?league=NFL&eventId='+e+'&phase='+phase+'&view=top-right&tv=1';
 return phase==='live'?'/nba-review/court-preview.html?event='+e+'&tv=1':'/nba-review/basketball-phase-preview.html?event='+e+'&phase='+phase+'&tv=1';
}
function verifiedInitialPage(page,a,d){
 if(!verifiedSport(a))return page;
 const target=verifiedTarget(a,d),key=a.league+':'+a.event;
 const mark='var frame=document.getElementById("board"),statusEl=document.getElementById("status"),key=""';
 if(!page.includes(mark))throw Error('Receiver startup anchor absent');
 page=page.replace(mark,mark.slice(0,-2)+JSON.stringify(key));
 if(!target)return page.replace('Connecting to controller…','Loading approved game board…');
 const safe=target.replace(/&/g,'&amp;');
 const frame='<iframe id="board" hidden title="Approved playing surface">';
 if(!page.includes(frame))throw Error('Receiver frame anchor absent');
 return page.replace(frame,'<iframe id="board" src="'+safe+'" title="Approved playing surface">')
 .replace('<div id="status">','<div id="status" hidden>');
}
function receiverDeadline(p,ms){let t;return Promise.race([p,new Promise((_,reject)=>{t=setTimeout(()=>reject(Error('Receiver startup deadline')),ms)})]).finally(()=>clearTimeout(t))}
function exact(s,a,b){if(s.split(a).length!==2)throw Error('Receiver version not recognized: '+a.slice(0,80));return s.replace(a,b)}
function patch(s){
 if(!s.includes("const HOST='192.168.4.27',PORT=8794")||!s.includes('MAN_CAVE_CINEMATIC_UPGRADE_V2')||!s.includes('standalone-scene-follow-v5'))throw Error('Expected installed cinematic V5 gateway');
 if(s.includes(MARK))return s;
 const start=s.indexOf('const followPage='),end=s.indexOf('\n',start);
 if(start<0||end<0)throw Error('Missing receiver document');
 let h=JSON.parse(s.slice(start+'const followPage='.length,end).trim().slice(0,-1));
 if(!h.includes('window.ManCaveGatewayRouteSnapshot')||!h.includes('releasePhase(a);connected()'))throw Error('Expected live phase router');
 // A new NFL/NBA assignment waits for the approved renderer; do not flash
 // the old unbound review page. Explicit legacy mode still works unchanged.
 h=exact(h,'if(next!==key){key=next;var file=','if(next!==key){key=next;if(["NFL","NBA"].indexOf(a.league)>=0&&new URLSearchParams(location.search).get("boardRelease")!=="legacy"){frame.hidden=true;frame.removeAttribute("src");statusEl.hidden=false;statusEl.textContent="Loading approved game board…";releasePhase(a);return}var file=');
 // Keep a visible black loading state until the approved frame is mounted.
 h=exact(h,'function connected(){','function connected(){if(frame.hidden){statusEl.hidden=false;return}');
 h=exact(h,'if(frame.getAttribute("src")!==u){frame.src=u;frame.hidden=false}','if(frame.getAttribute("src")!==u){frame.src=u;frame.hidden=false;statusEl.classList.remove("reconnecting");statusEl.hidden=true}');
 // A new non-sports assignment can trigger the existing standalone recovery;
 // no new scene renderer, no reload timer, no control or FX changes.
 s=s.slice(0,start)+'const followPage='+JSON.stringify(h)+';'+s.slice(end);
 s=exact(s,ANCHOR,PATCHED);
 const helper='// '+MARK+'\n'+[verifiedSport,verifiedTarget,verifiedInitialPage,receiverDeadline].map(f=>f.toString()).join('\n')+'\n';
 s=s.slice(0,start)+helper+s.slice(start);
 new vm.Script(s);return s;
}
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function apply(){
 const home=process.env.HOME,prefix=process.env.PREFIX;if(!prefix?.includes('/com.termux/files/usr'))throw Error('Run on the existing Man Cave Termux server');
 const dir=path.join(home,'.man-cave-upper-tv'),f=path.join(dir,'gateway-corrected.cjs'),service=path.join(prefix,'var/service/upper-board-gateway');
 const run=fs.readFileSync(path.join(service,'run'),'utf8');
 if(!run.includes('MAN_CAVE_UPPER_GATEWAY_SUPERVISOR_V1')||!run.includes(f))throw Error('Dedicated gateway supervisor not recognized');
 const st=fs.lstatSync(f);if(!st.isFile()||st.isSymbolicLink())throw Error('Not a regular gateway file');
 const original=fs.readFileSync(f,'utf8'),next=patch(original);const sv=(cmd)=>cp.execFileSync(path.join(prefix,'bin/sv'),[cmd,service],{encoding:'utf8',timeout:20000}).trim();
 const B='http://192.168.4.27:8794';
 const get=async p=>{const r=await fetch(B+p,{signal:AbortSignal.timeout(18000)});if(!r.ok)throw Error(p+' HTTP '+r.status);return r};
 const release=await (await get('/nfl-nba-release-status')).json();if(!release.enabled||!release.revision)throw Error('Active release unavailable');
 if(!sv('status').startsWith('run:'))throw Error('Gateway not running');
 const before=await (await get('/assignment')).json();
 if(next===original){console.log('Already installed');return}
 const backup=f+'.before-verified-route-'+Date.now(),tmp=f+'.verified-route-'+process.pid+'.cjs';
 fs.copyFileSync(f,backup,fs.constants.COPYFILE_EXCL);
 fs.writeFileSync(tmp,next,{flag:'wx',mode:st.mode&0o777});
 try{cp.execFileSync(process.execPath,['--check',tmp]);if(fs.readFileSync(f,'utf8')!==original)throw Error('Gateway changed before install');sv('down');for(let i=0;i<40&&!sv('status').startsWith('down:');i++)await pause(250);if(!sv('status').startsWith('down:'))throw Error('Gateway did not stop');fs.renameSync(tmp,f);sv('up');
  let last;for(let i=0;i<15;i++){try{const a=await (await get('/assignment')).json(),r=await (await get('/nfl-nba-release-status')).json(),page=await (await get('/follow.html')).text();if(!r.enabled||r.revision!==release.revision||!a.mode||!page.includes('<!doctype html>'))throw Error('Receiver verification failed');
    if(verifiedSport(a)&&a.mode===before.mode&&a.event===before.event){if(!page.includes('key='+JSON.stringify(a.league+':'+a.event)))throw Error('Initial assignment not initialized');if(!page.includes('src="/nba-review/')&&!page.includes('src="/nfl-')&&!page.includes('Loading approved game board'))throw Error('Unrecognized initial route')}
    console.log('SUCCESS: verified startup router installed; original URL and release preserved.');console.log('Backup:',path.basename(backup));return
  }catch(e){last=e;await pause(700)}}throw last
 }catch(e){console.error('Installation stopped:',e.message);if(fs.readFileSync(f,'utf8')===next){sv('down');for(let i=0;i<40&&!sv('status').startsWith('down:');i++)await pause(250);if(!sv('status').startsWith('down:'))throw Error('Rollback needs attention: gateway still running');const restore=f+'.verified-rollback-'+process.pid;fs.writeFileSync(restore,original,{flag:'wx',mode:st.mode&0o777});fs.renameSync(restore,f)}if(sv('status').startsWith('down:'))sv('up');console.log('Original gateway retained/restored.');throw e
 }finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp)}
}
module.exports={patch,verifiedSport,verifiedTarget,verifiedInitialPage};
if(require.main===module){if(process.argv[2]!=='--apply'){console.error('Use --apply only after review');process.exitCode=2}else apply().catch(e=>{console.error(e.message);process.exitCode=1})}
