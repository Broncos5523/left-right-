'use strict';
// Narrow, read-only-source transformation for the existing 8794 gateway.
// Does not install, change assignments, or run any process.
const marker='MAN_CAVE_NFL_NBA_RELEASE_V1';
const nfl='ari atl bal buf car chi cin cle dal den det gb hou ind ind-alternate jax kc lac lar lv mia min ne no nyg nyj phi pit sea sf tb ten was'.split(' ');
const nba='atl bos bkn cha chi cle dal den det gsw hou ind lac lal mem mia mil min nop nyk okc orl phi phx por sac sas tor uta was'.split(' ');
const allowed=[
 'nfl-field-art-review.html','nfl-field-art.mjs','nfl-field-catalog.mjs','nfl-field-model-r3.mjs','nfl-phase-review.html','nfl-phase-data.mjs',
 'nba-review/court-preview.html','nba-review/basketball-phase-preview.html','nba-review/nba-model.mjs','nba-review/sample.json','nba-review/phase-data.json',
 ...nfl.map(n=>'nfl-field-assets/'+n+'.jpg'),...nba.map(n=>'nba-review/asset/courts/'+n+'.jpg'),
 ...['bos','mia','tatum'].map(n=>'nba-review/asset/'+n+'.png')
];
function phaseScript(){
 return `var releaseKey="",releaseAt=0,releaseSerial=0;
 function releasePhase(a){
 if(new URLSearchParams(location.search).get("boardRelease")==="legacy")return;
 if(a.mode!=="sports"||["NFL","NBA"].indexOf(a.league)<0||!/^\\d{5,15}$/.test(String(a.event)))return;
 var k=a.league+":"+a.event;if(k!==releaseKey){releaseKey=k;releaseAt=0;releaseSerial++}
 if(Date.now()-releaseAt<12000)return;releaseAt=Date.now();var n=++releaseSerial;
 fetch("/nfl-nba-release-status",{cache:"no-store"}).then(function(r){if(!r.ok)throw Error("Release unavailable");return r.json()}).then(function(v){if(!v.enabled)throw Error("Release disabled");return fetch("/summary?league="+encodeURIComponent(a.league)+"&event="+encodeURIComponent(a.event),{cache:"no-store"})}).then(function(r){if(!r.ok)throw Error("Summary unavailable");return r.json()}).then(function(d){
 if(key!==k||n!==releaseSerial||String(d.header&&d.header.id)!==String(a.event))return;
 var c=d.header.competitions;if(!Array.isArray(c)||c.length!==1||!c[0].status||!c[0].status.type)return;
 var s=c[0].status.type,name=String(s.name||""),phase="";
 if(s.state==="pre"&&!/CANCEL|POSTPON|SUSPEND|DELAY/i.test(name))phase="pre";
 else if(s.state==="in")phase="live";
 else if(s.state==="post"&&s.completed===true&&/FINAL|COMPLETE/i.test(name)&&!/CANCEL|POSTPON|SUSPEND|FORFEIT/i.test(name))phase="post";
 if(!phase)return;var e=encodeURIComponent(a.event),p=phase==="pre"||phase==="post",u;
 if(a.league==="NFL")u=p?"/nfl-phase-review.html?league=NFL&eventId="+e+"&phase="+phase+"&view=top-right&tv=1":"/nfl-field-art-review.html?league=NFL&eventId="+e+"&screen=tv";
 else u=p?"/nba-review/basketball-phase-preview.html?event="+e+"&phase="+phase+"&tv=1":"/nba-review/court-preview.html?event="+e+"&tv=1";
 if(frame.getAttribute("src")!==u){frame.src=u;frame.hidden=false}
 }).catch(function(){});
 }`;
}
function exact(src,from,to,label){if(src.split(from).length!==2)throw Error('Unsupported gateway structure: '+label);return src.replace(from,to)}
function patch(source){
 if(typeof source!=='string'||!source.includes("const HOST='192.168.4.27',PORT=8794")||!source.includes('UPPER_TV_REVISION')||!source.includes("if(!accept(req)||req.method!=='GET')"))throw Error('Unknown gateway identity; no modification');
 if(source.includes(marker))throw Error('Gateway already patched; restore the saved original before upgrading');
 // Operate only on the literal follow page, not the FX string replacements.
 const begin=source.indexOf("const followPage='");
 const actualEnd=source.indexOf(";</script></body></html>';",begin);
 if(begin<0||actualEnd<0)throw Error('Unknown follow page boundary');
 const stop=source.indexOf('\n',actualEnd);
 const old=source.slice(begin,stop);
 const script=phaseScript(); // JSON escaping not suitable for a single-quoted outer literal
 const escaped=script.replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/\n/g,' ');
 let page=exact(old,'function poll(){',escaped+'function poll(){','follow poll');
 page=exact(page,'frame.hidden=false}connected()}).catch','frame.hidden=false}releasePhase(a);connected()}).catch','direct frame update');
 let out=source.slice(0,begin)+page+source.slice(stop);
 const helpers=`
 // ${marker}
 let nflNbaRevision=process.env.UPPER_TV_NFL_NBA_REVISION||"";
 try{if(!nflNbaRevision)nflNbaRevision=require("node:fs").readFileSync(require("node:path").join(__dirname,"nfl-nba-release-revision.txt"),"utf8").trim()}catch{}
 const nflNbaRoot=/^[a-f0-9]{40}$/.test(nflNbaRevision)?"https://raw.githubusercontent.com/Broncos5523/left-right-/"+nflNbaRevision+"/":null;
 const nflNbaAllowed = new Set(${JSON.stringify(allowed)});
 const nflNbaCache = new Map();let nflNbaBytes=0;
 function nflNbaTransform(name,src){
   if(name==='nba-review/nba-model.mjs'){
      src=src.replace('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=','/summary?league=NBA&event=');
      src=src.replace('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/','/nba-release-schedule?team=').replace("+'/schedule?season='+y","+'&season='+y");
   }
   if(name==='nba-review/nba-model.mjs'||name==='nba-review/court-preview.html')src=src.replace("?u:''","?u.replace('https://a.espncdn.com','/espn-image'):''");
   if(name==='nba-review/court-preview.html'){
      src=src.replace('const img=(id,src)=>{','const gatewayPhoto=u=>typeof u==="string"&&u.indexOf("https://a.espncdn.com/i/")===0?u.replace("https://a.espncdn.com","/espn-image"):u;const img=(id,src)=>{src=gatewayPhoto(src);');
      src=src.replace('im.src=team.logo||cdn(logo(team))','im.src=gatewayPhoto(team.logo||cdn(logo(team)))');
   }
   if(name==='nfl-field-art-review.html'){
      src=src.replace('function image(id,url){','function localImage(u){return typeof u==="string"&&u.indexOf("https://a.espncdn.com/i/")===0?u.replace("https://a.espncdn.com","/espn-image"):u;}\\nfunction image(id,url){').replace('el.src=url','el.src=localImage(url)').split('img.src=photo').join('img.src=localImage(photo)');
   }
   if(name==='nfl-phase-review.html')src=src.replace('i.src=url;','i.src=url.replace("https://a.espncdn.com","/espn-image");');
   return src;
 }
 async function nflNbaAsset(name,request){
   if(nflNbaCache.has(name)){const v=nflNbaCache.get(name);nflNbaCache.delete(name);nflNbaCache.set(name,v);return v}
   const {body}=await request(nflNbaRoot+name);
   const ext=name.split('.').pop(),type=({html:'text/html; charset=utf-8',mjs:'application/javascript; charset=utf-8',json:'application/json; charset=utf-8',jpg:'image/jpeg',png:'image/png'})[ext];
   if(!type||!Buffer.isBuffer(body)||body.length<1||body.length>12000000)throw Error("Invalid release asset");
   if(ext==='jpg'&&(body[0]!==255||body[1]!==216)||ext==='png'&&body.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw Error("Invalid image bytes");
   const payload=['html','mjs','json'].includes(ext)?Buffer.from(nflNbaTransform(name,body.toString('utf8'))):body;
   const v={type,body:payload};while(nflNbaCache.size&&(nflNbaCache.size>=16||nflNbaBytes+payload.length>24000000)){const k=nflNbaCache.keys().next().value;nflNbaBytes-=nflNbaCache.get(k).body.length;nflNbaCache.delete(k)}
   nflNbaCache.set(name,v);nflNbaBytes+=payload.length;return v;
 }
 `;
 // Same gateway root, exact allowlist; existing LAN/method/host guard precedes these routes.
 out=exact(out,'function createServer({readAssignment=assignment,',helpers+'\nfunction createServer({readAssignment=assignment,','server factory');
 const routes=`
 if(p==='/nfl-nba-release-status')return send(res,200,'application/json',JSON.stringify({enabled:!!nflNbaRoot&&allowFootballPreview}));
 if(p==='/nba-release-schedule'){
  if(!allowFootballPreview||!nflNbaRoot)return send(res,404,'text/plain','Local sports disabled');
  const team=u.searchParams.get('team'),season=u.searchParams.get('season');
  if(!/^\\d{1,3}$/.test(team||'')||!/^20\\d{2}$/.test(season||''))return send(res,400,'text/plain','Invalid schedule');
  const {body}=await request('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/'+team+'/schedule?season='+season);
  const d=JSON.parse(body.toString());if(!Array.isArray(d.events))throw Error('Invalid schedule');return send(res,200,'application/json',body);
 }
 if(allowFootballPreview&&nflNbaRoot&&nflNbaAllowed.has(p.slice(1))){const a=await nflNbaAsset(p.slice(1),request);return send(res,200,a.type,a.body)}
 `;
 out=exact(out,'const name=p.slice(1);',routes+'\n const name=p.slice(1);','static route');
 return out;
}
module.exports={patch,allowed,phaseScript,marker};
