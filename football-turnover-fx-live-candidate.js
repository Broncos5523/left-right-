(function(g){
'use strict';
const arr=x=>Array.isArray(x)?x:[],id=x=>String(x??''),esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const alias=x=>({JAC:'JAX',WAS:'WSH',OAK:'LV',SD:'LAC',STL:'LAR'}[String(x||'').toUpperCase()]||String(x||'').toUpperCase());
const labels={int:'INTERCEPTION',fum:'FUMBLE RECOVERY',downs:'TURNOVER ON DOWNS'};
function extract(d,league='nfl'){
 const comp=d?.header?.competitions?.[0],teams=new Map(arr(comp?.competitors).map(t=>[id(t.team?.id),{...arr(d?.boxscore?.teams).find(y=>id(y.team?.id)===id(t.team?.id))?.team,...t.team}]));
 if(teams.size!==2||!Array.isArray(d?.drives?.previous))return [];
 const prior=d.drives.previous,drives=[...prior,...(d.drives.current?[d.drives.current]:[])],out=[];
 const scoring=new Set(arr(d.scoringPlays).map(p=>id(p.id)));
 for(let i=0;i<prior.length;i++){
  const drive=prior[i],next=drives[i+1],off=id(drive.team?.id),def=id(next?.team?.id);
  if(!teams.has(off)||!teams.has(def)||off===def||!drive.id)continue;
  const result=[drive.result?.text,drive.result?.displayName,drive.result,drive.description].filter(x=>typeof x==='string').join(' ');
  const kind=/\binterception\b|\bINT\b/i.test(result)?'int':/\bfumble\b/i.test(result)?'fum':/turnover on downs|\bdowns\b/i.test(result)?'downs':'';
  if(!kind||/touchdown|end of (?:half|game)|missed field goal|punt/i.test(result))continue;
  const plays=arr(drive.plays).filter(p=>p.id&&!/end of (?:quarter|half|game)|timeout|two.minute warning/i.test(String(p.type?.text||'')));
  const p=plays[plays.length-1];if(!p||scoring.has(id(p.id))||p.scoringPlay===true)continue;
  const desc=[p.type?.text,p.text,p.shortText].filter(Boolean).join(' ');
  if(/no play|overturned|nullified|reversed|touchdown|penalty accepted/i.test(desc))continue;
  if(kind==='int'&&!/intercept/i.test(desc))continue;
  if(kind==='fum'&&!/fumble/i.test(desc))continue;
  if(kind==='downs'&&Number(p.start?.down??p.down)!==4&&!/turnover on downs/i.test(desc))continue;
  const t=teams.get(def),college=league==='cfb',a=college?String(t.abbreviation||'').toUpperCase():alias(t.abbreviation),ci=college?g.ManCaveTouchdownFX?.collegeIdentity(t):null;
  if(college?!ci:!g.ManCaveTouchdownFX?.teams[a])continue;
  const roster=arr(d.boxscore?.players).filter(x=>id(x.team?.id)===def).flatMap(x=>arr(x.statistics).flatMap(y=>arr(y.athletes).map(z=>z.athlete).filter(Boolean)));
  const parts=arr(p.participants),role=x=>String(x.type?.text||x.type?.name||x.type||x.role||'');
  const member=parts.find(x=>(kind==='int'?/intercept/i:kind==='fum'?/recover/i:/tackl|defend/i).test(role(x))&&roster.some(y=>id(y.id)===id(x.athlete?.id)));
  const norm=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]/g,'');
  const named=kind==='int'?desc.match(/intercepted\s+by\s+(?:#\d+\s+)?([A-Z][A-Za-z.'’-]+(?:\s+[A-Z][a-z.'’-]+){0,2})/i):kind==='fum'?desc.match(/recovered\s+by\s+(?:[A-Z]{2,4}[-\s]+)?(?:#\d+\s+)?([A-Z][A-Za-z.'’-]+(?:\s+[A-Z][a-z.'’-]+){0,2})/i):null;
  const wanted=norm(named?.[1]?.split(/\s+(?:at|to|for|in|return|qb|end|on)\b/i)[0]);
  const matches=wanted?roster.filter(x=>{const words=String(x.displayName||x.fullName||'').split(/\s+/);return [x.displayName,x.fullName,x.shortName,(words[0]||'').charAt(0)+words.slice(1).join(' ')].some(n=>norm(n)===wanted)}):[];
  const unique=[...new Map(matches.map(x=>[id(x.id),x])).values()];
  const athlete=(member&&roster.find(x=>id(x.id)===id(member.athlete?.id)))||(unique.length===1?unique[0]:null);
  const logo=ci?.logo||'https://a.espncdn.com/i/teamlogos/nfl/500/'+a.toLowerCase()+'.png',face=athlete?.id?'https://a.espncdn.com/i/headshots/'+(college?'college-football':'nfl')+'/players/full/'+id(athlete.id)+'.png':'';
  out.push({id:id(p.id),tid:def,abbr:a,team:ci?.name||t.displayName||a,logo,name:athlete?.displayName||athlete?.fullName||'TEAM DEFENSE',jersey:athlete?.jersey||'',face,kind,turnover:true,play:String(p.text||p.shortText||labels[kind]),period:p.period?.number,clock:p.clock?.displayValue,position:p.end?.yardLine??null,...(college?{league:'cfb',schoolId:def,identity:ci}:{})});
 }
 return out;
}
function detector(league='nfl'){
 let seen=null,lastState='';
 return {ingest(d){const state=d?.header?.competitions?.[0]?.status?.type?.state;if(!state||!Array.isArray(d?.drives?.previous))return [];const events=extract(d,league);if(!seen||state==='pre'||lastState==='post'){seen=new Set(events.map(e=>e.id));lastState=state;return []}const fresh=events.filter(e=>!seen.has(e.id));events.forEach(e=>seen.add(e.id));lastState=state;return fresh.slice(-1)}};
}
const nfl={ari:['97233f','ffffff'],atl:['a71930','a5acaf'],bal:['7049b8','d0b240'],buf:['2872cf','c60c30'],car:['0085ca','bfc0bf'],chi:['e64100','ffffff'],cin:['fb4f14','ffffff'],cle:['ff3c00','ffffff'],dal:['869397','2874c6'],den:['fb4f14','4287ff'],det:['0076b6','b0b7bc'],gb:['ffb612','54a77b'],hou:['a71930','77a5c5'],ind:['2874c6','ffffff'],jax:['00a5b5','d7a22a'],kc:['e31837','ffb81c'],lv:['a5acaf','ffffff'],lac:['0080c6','ffc20e'],lar:['0074ff','ffd100'],mia:['008e97','fc4c02'],min:['9564df','ffc62f'],ne:['c60c30','a5acaf'],no:['d3bc8d','ffffff'],nyg:['2874c6','e31837'],nyj:['35a877','ffffff'],phi:['169c9a','a5acaf'],pit:['ffb612','ffffff'],sea:['69be28','86a6c7'],sf:['aa0000','b3995d'],tb:['d50a0a','ff7900'],ten:['4b92db','c8102e'],wsh:['ffb612','b7324b']};

const headlines={"int":"<div class=\"downs-hype\"><svg viewBox=\"0 0 400 100\" role=\"img\" aria-label=\"PICKED OFF!\"><defs><linearGradient id=\"intHypeMetal\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop offset=\"0\" stop-color=\"#ffffff\"/><stop offset=\".48\" stop-color=\"#f8f8f8\"/><stop offset=\".52\" stop-color=\"#c6cbd2\"/><stop offset=\"1\" stop-color=\"#ffffff\"/></linearGradient></defs><text x=\"200\" y=\"71\" text-anchor=\"middle\" textLength=\"360\" lengthAdjust=\"spacingAndGlyphs\" font-family=\"Impact, Arial Black, Arial, sans-serif\" font-weight=\"900\" font-size=\"69\" fill=\"none\" stroke=\"#130804\" stroke-width=\"8\" stroke-linejoin=\"round\">PICKED OFF!</text><text x=\"200\" y=\"71\" text-anchor=\"middle\" textLength=\"360\" lengthAdjust=\"spacingAndGlyphs\" font-family=\"Impact, Arial Black, Arial, sans-serif\" font-weight=\"900\" font-size=\"69\" fill=\"url(#intHypeMetal)\" stroke=\"#fb4f14\" stroke-width=\"1.2\" paint-order=\"stroke fill\">PICKED OFF!</text></svg></div>","fum":"<div class=\"downs-hype\"><svg viewBox=\"0 0 400 100\" role=\"img\" aria-label=\"BALL OUT!\"><defs><linearGradient id=\"fumHypeMetal\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop offset=\"0\" stop-color=\"#ffffff\"/><stop offset=\".48\" stop-color=\"#f8f8f8\"/><stop offset=\".52\" stop-color=\"#c6cbd2\"/><stop offset=\"1\" stop-color=\"#ffffff\"/></linearGradient></defs><text x=\"200\" y=\"71\" text-anchor=\"middle\" textLength=\"360\" lengthAdjust=\"spacingAndGlyphs\" font-family=\"Impact, Arial Black, Arial, sans-serif\" font-weight=\"900\" font-size=\"69\" fill=\"none\" stroke=\"#130804\" stroke-width=\"8\" stroke-linejoin=\"round\">BALL OUT!</text><text x=\"200\" y=\"71\" text-anchor=\"middle\" textLength=\"360\" lengthAdjust=\"spacingAndGlyphs\" font-family=\"Impact, Arial Black, Arial, sans-serif\" font-weight=\"900\" font-size=\"69\" fill=\"url(#fumHypeMetal)\" stroke=\"#fb4f14\" stroke-width=\"1.2\" paint-order=\"stroke fill\">BALL OUT!</text></svg></div>","downs":"<div class=\"downs-hype\"><svg viewBox=\"0 0 400 100\" role=\"img\" aria-label=\"SHUT DOWN\"><defs><linearGradient id=\"hypeMetal\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop offset=\"0\" stop-color=\"#ffffff\"/><stop offset=\".48\" stop-color=\"#f8f8f8\"/><stop offset=\".52\" stop-color=\"#c6cbd2\"/><stop offset=\"1\" stop-color=\"#ffffff\"/></linearGradient></defs><text x=\"200\" y=\"71\" text-anchor=\"middle\" textLength=\"360\" lengthAdjust=\"spacingAndGlyphs\" font-family=\"Impact, Arial Black, Arial, sans-serif\" font-weight=\"900\" font-size=\"69\" fill=\"none\" stroke=\"#130804\" stroke-width=\"8\" stroke-linejoin=\"round\">SHUT DOWN</text><text x=\"200\" y=\"71\" text-anchor=\"middle\" textLength=\"360\" lengthAdjust=\"spacingAndGlyphs\" font-family=\"Impact, Arial Black, Arial, sans-serif\" font-weight=\"900\" font-size=\"69\" fill=\"url(#hypeMetal)\" stroke=\"#fb4f14\" stroke-width=\"1.2\" paint-order=\"stroke fill\">SHUT DOWN</text></svg></div>"};
function mount(host,kind,event,duration=8000){
 const doc=host.ownerDocument,team=event.abbr.toLowerCase(),preset=nfl[team],ci=event.identity,orange='#'+(ci?.primary||preset?.[0]||'B0B7BC'),blue='#'+(ci?.secondary||preset?.[1]||'FFFFFF'),defaultDenver=team==='den'&&event.league!=='cfb';
 const rgb=x=>[1,3,5].map(i=>parseInt(x.slice(i,i+2),16)),rgba=(x,a)=>'rgba('+rgb(x).join(',')+','+a+')',mix=(x,y,a)=>'#'+rgb(x).map((v,i)=>Math.round(v*(1-a)+rgb(y)[i]*a).toString(16).padStart(2,'0')).join('');
 const tint=(fallback,a)=>defaultDenver?fallback:rgba(orange,a),cool=(fallback,a)=>defaultDenver?fallback:rgba(blue,a),light=(fallback,a)=>defaultDenver?fallback:mix(orange,'#ffffff',a);
 if(!labels[event.kind])return ()=>{};
 const root=doc.createElement('div');root.className='tdfx tdfx-turnover';root.style.cssText='position:fixed;inset:0;z-index:99999;overflow:hidden;background:#020305;isolation:isolate;pointer-events:none;color:white;font-family:Arial,sans-serif;--team-accent:'+orange;
 const style=doc.createElement('style');style.textContent='.tdfx-turnover canvas{position:absolute;inset:0;width:100%;height:100%}.tdfx-turnover .logo{position:absolute;left:7%;top:32%;width:86%;aspect-ratio:1;display:grid;place-items:center;filter:drop-shadow(0 0 12px var(--team-accent))}.tdfx-turnover .logo img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:radial-gradient(ellipse,#08090d 15%,transparent 68%)}.tdfx-turnover .downs-hype{position:absolute;top:12%;left:3%;width:94%;z-index:2;filter:drop-shadow(0 0 5px var(--team-accent)) drop-shadow(0 3px 5px #000)}.tdfx-turnover .downs-hype svg{display:block;width:100%;height:auto}.tdfx-turnover .detail{position:absolute;left:47%;right:4%;top:12%;bottom:10%;display:flex;flex-direction:column;justify-content:center;gap:2vh;font-weight:900;text-shadow:0 2px 6px black}.tdfx-turnover .detail img{width:8vw;height:7vh;object-fit:contain;vertical-align:middle}.tdfx-turnover .detail h2{margin:0;color:var(--team-accent);font-size:5.5vw;line-height:1.05}.tdfx-turnover .detail h3{margin:0;font-size:5vw;line-height:1.05}.tdfx-turnover .detail p{font-size:2.7vw;line-height:1.2;margin:0}.tdfx-turnover .detail small{font-size:1.7vw;color:#ccc}.tdfx-turnover .portrait{position:absolute;left:1%;bottom:0;width:45%;height:90%;object-fit:contain;object-position:center bottom;filter:drop-shadow(0 0 18px var(--team-accent))}';
 root.appendChild(style);const body=doc.createElement('div');body.style.cssText='position:absolute;inset:0';
 body.innerHTML=kind==='analytics'?'<canvas></canvas><img class="portrait" src="'+esc(event.face||event.logo)+'" alt=""><div class="detail"><p><img src="'+esc(event.logo)+'" alt=""> '+esc(event.team.toUpperCase())+'</p><h2>'+labels[event.kind]+'</h2><h3>'+esc(event.name.toUpperCase())+'</h3><p>'+esc(event.play)+'</p><small>'+esc([event.period?'Q'+event.period:'',event.clock,'POSSESSION CHANGED'].filter(Boolean).join(' · '))+'</small></div>':'<canvas></canvas>'+headlines[event.kind].replaceAll('stroke="#fb4f14"','stroke="'+orange+'"')+'<div class="logo"><img src="'+esc(event.logo)+'" alt=""></div>';
 root.appendChild(body);host.appendChild(root);for(const im of root.querySelectorAll('img'))im.onerror=()=>{im.onerror=null;im.src=event.logo};
 const rand=n=>{const a=Math.sin(n*127.1+311.7)*43758.5453;return a-Math.floor(a)};
function line(g,points,color,width,glow){g.beginPath();points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.strokeStyle=color;g.lineWidth=width;g.shadowBlur=glow;g.shadowColor=color;g.stroke();g.shadowBlur=0}
function background(g,w,h,c){g.fillStyle='#030508';g.fillRect(0,0,w,h);let d=g.createRadialGradient(w*.5,h*.5,0,w*.5,h*.5,h*.64);d.addColorStop(0,c);d.addColorStop(1,'#020305');g.fillStyle=d;g.fillRect(0,0,w,h)}
function electric(g,w,h,t){background(g,w,h,'#111e38');g.globalCompositeOperation='lighter';
for(let i=0;i<12;i++){let phase=t*.8+i*.32,seed=i*73+Math.floor(phase)*997,a=i/12*Math.PI*2;let cx=w*.5,cy=h*.5;let r0=w*.30,r1=h*.56;let pts=[];for(let j=0;j<12;j++){let p=j/11,r=r0+(r1-r0)*p,angle=a+Math.sin(j*2.4+seed)*.13;pts.push([cx+Math.cos(angle)*r,cy+Math.sin(angle)*r])}g.globalAlpha=.25+.6*Math.pow(Math.sin(phase*Math.PI),2);let c=i%3?orange:blue;line(g,pts,c,Math.max(1,w*.009),w*.045);line(g,pts,'#fff5dd',Math.max(.5,w*.0025),0);for(let j=3;j<9;j+=3){let [x,y]=pts[j],b=a+(rand(seed+j)-.5)*2.1,branch=[[x,y]];for(let k=1;k<=4;k++){let d=w*.045*k;branch.push([x+Math.cos(b+k*.12)*d,y+Math.sin(b+k*.12)*d])}line(g,branch,c,w*.003,w*.014)}}g.globalAlpha=1;g.globalCompositeOperation='source-over'}
function dirt(g,w,h,t){background(g,w,h,'#302011');for(let i=0;i<18;i++){let p=(t*.16+rand(i+400))%1,x=w*(.5+(rand(i+13)-.5)*p*2),y=h*(.78-p*.57),r=w*(.07+p*.28),grad=g.createRadialGradient(x,y,0,x,y,r);grad.addColorStop(0,'rgba(137,88,48,'+(.16*Math.sin(Math.PI*p))+')');grad.addColorStop(1,'rgba(80,48,20,0)');g.fillStyle=grad;g.fillRect(x-r,y-r,r*2,r*2)}
for(let i=0;i<150;i++){let p=(t*.46+rand(i+21))%1,dx=(rand(i+501)-.5)*w*2.2,x=w*.5+dx*p,y=h*(.66-(.65+rand(i+7)*.48)*p+.72*p*p),s=w*(.003+rand(i+8)*.018)*(1-p*.65);g.globalAlpha=Math.sin(Math.PI*p)*.9;g.save();g.translate(x,y);g.rotate(i+t*(rand(i)-.5)*3);g.fillStyle=['#946139','#d3a46d','#485a2b','#8ba34d',orange,'#4d3524'][i%6];g.fillRect(-s,-s*.6,s*2,s*1.1);g.restore()}g.globalAlpha=1}
function concrete(g,w,h,t){g.fillStyle='#171313';g.fillRect(0,0,w,h);
const bw=w*.255,bh=w*.116,m=Math.max(1,w*.012);
for(let row=-1;row<Math.ceil(h/bh)+1;row++){for(let col=-1;col<6;col++){const i=(row+2)*19+col+2,x=col*bw-(row%2?bw*.5:0)+m*.5,y=row*bh+m*.5,b=rand(i*11+91),r=Math.round(69+b*51),gr=Math.round(27+b*26),bl=Math.round(19+b*19);
const grad=g.createLinearGradient(x,y,x,y+bh-m);grad.addColorStop(0,'rgb('+(r+15)+','+(gr+12)+','+(bl+8)+')');grad.addColorStop(.18,'rgb('+r+','+gr+','+bl+')');grad.addColorStop(1,'rgb('+Math.round(r*.59)+','+Math.round(gr*.56)+','+Math.round(bl*.56)+')');g.fillStyle=grad;g.fillRect(x,y,bw-m,bh-m);
g.fillStyle='rgba(235,178,142,.12)';g.fillRect(x,y,bw-m,Math.max(1,w*.003));g.fillStyle='rgba(0,0,0,.48)';g.fillRect(x,y+bh-m-w*.004,bw-m,w*.004);g.fillRect(x+bw-m-w*.004,y,w*.004,bh-m);
for(let j=0;j<16;j++){const n=i*173+j;g.fillStyle=j%2?'rgba(0,0,0,.18)':'rgba(235,180,128,.10)';g.fillRect(x+rand(n+21)*(bw-m-w*.014),y+rand(n+42)*(bh-m-w*.008),w*(.003+rand(n+13)*.011),w*.0025)}
}}
const shade=g.createRadialGradient(w*.5,h*.49,w*.16,w*.5,h*.5,h*.63);shade.addColorStop(0,tint('rgba(255,77,14,.05)',.05));shade.addColorStop(.5,'rgba(0,0,0,.16)');shade.addColorStop(1,'rgba(0,0,0,.66)');g.fillStyle=shade;g.fillRect(0,0,w,h);
for(let i=0;i<11;i++){let a=i/11*Math.PI*2,pts=[[w*.5,h*.5]];for(let j=1;j<=8;j++){let r=j*h*.075,b=a+(rand(i*90+j)-.5)*.19;pts.push([w*.5+Math.cos(b)*r,h*.5+Math.sin(b)*r])}line(g,pts,'#000000',w*.017,0);g.globalAlpha=.4+.18*Math.sin(t*1.5+i);line(g,pts,orange,w*.004,w*.023);g.globalAlpha=1}
for(let i=0;i<12;i++){let p=(t*.10+rand(i+600))%1,x=w*(rand(i+80)+(p-.5)*.3),y=h*(1.05-p*.9),r=w*(.1+p*.34),d=g.createRadialGradient(x,y,0,x,y,r);d.addColorStop(0,'rgba(150,155,165,'+(.15*Math.sin(Math.PI*p))+')');d.addColorStop(1,'rgba(100,100,100,0)');g.fillStyle=d;g.fillRect(x-r,y-r,2*r,2*r)}
for(let i=0;i<55;i++){let p=(t*.32+rand(i+7))%1,x=w*(rand(i+80)+(rand(i+9)-.5)*p*.45),y=h*(.95-p*.97);g.globalAlpha=Math.sin(Math.PI*p)*.8;line(g,[[x,y],[x-w*.012,y+h*.028]],i%3?orange:light('#ffddaa',.75),w*.004,w*.015)}g.globalAlpha=1}
function targetLock(g,w,h,t){
 background(g,w,h,(defaultDenver?'#142330':mix('#030508',blue,.18)));const cx=w*.5,cy=h*.32+w*.43,R=w*.46,period=t%8,acquire=Math.min(1,period/1.2),ease=1-Math.pow(1-acquire,3),accent=orange;
 g.save();g.strokeStyle=cool('rgba(90,133,161,.14)',.14);g.lineWidth=1;const grid=w*.085;for(let x=cx%grid;x<w;x+=grid){g.beginPath();g.moveTo(x,0);g.lineTo(x,h);g.stroke()}for(let y=cy%grid;y<h;y+=grid){g.beginPath();g.moveTo(0,y);g.lineTo(w,y);g.stroke()}
 const beam=(t*.2)%1;const sweep=g.createLinearGradient(0,beam*h-h*.19,0,beam*h+h*.05);sweep.addColorStop(0,'transparent');sweep.addColorStop(.8,tint('rgba(251,79,20,.08)',.08));sweep.addColorStop(1,'transparent');g.fillStyle=sweep;g.fillRect(0,beam*h-h*.19,w,h*.24);
 function arc(r,a,b,c,l,glow=0){g.beginPath();g.arc(cx,cy,r,a,b);g.strokeStyle=c;g.lineWidth=l;g.shadowColor=c;g.shadowBlur=glow;g.stroke();g.shadowBlur=0}
 const pulse=.65+.35*Math.sin(t*3.2);arc(R*.98,0,Math.PI*2,tint('rgba(255,115,50,.42)',.42),w*.005,w*.014);arc(R*.73,0,Math.PI*2,tint('rgba(255,115,50,.38)',.38),w*.003);arc(R*1.06,0,Math.PI*2,cool('rgba(170,196,218,.22)',.22),w*.002);
 for(let i=0;i<72;i++){let a=i*Math.PI/36+t*.15,r1=R*(i%6===0?.89:.94),r2=R*1.015;line(g,[[cx+Math.cos(a)*r1,cy+Math.sin(a)*r1],[cx+Math.cos(a)*r2,cy+Math.sin(a)*r2]],i%6===0?light('#ffe6d4',.8):tint('rgba(251,110,50,.56)',.56),w*(i%6===0?.006:.0025),i%6===0?w*.009:0)}
 for(let i=0;i<4;i++){let a=t*.43+i*Math.PI/2;arc(R*.91,a,a+.42,accent,w*.012,w*.025);arc(R*.80,-t*.28+i*Math.PI/2,-t*.28+i*Math.PI/2+.32,(defaultDenver?'#8daec6':mix(blue,'#ffffff',.35)),w*.004)}
 g.globalAlpha=.75;let a=-t*.55;const fan=g.createRadialGradient(cx,cy,0,cx,cy,R);fan.addColorStop(0,tint('rgba(251,79,20,0)',0));fan.addColorStop(1,tint('rgba(251,79,20,.2)',.2));g.beginPath();g.moveTo(cx,cy);g.arc(cx,cy,R,a-.42,a);g.closePath();g.fillStyle=fan;g.fill();g.globalAlpha=1;
 let k=w*(.44+.18*(1-ease)),len=w*.10;for(let sx of [-1,1])for(let sy of [-1,1]){let x=cx+sx*k,y=cy+sy*k;line(g,[[x-sx*len,y],[x,y],[x,y-sy*len]],accent,w*.012,w*.028);line(g,[[x-sx*len,y],[x,y],[x,y-sy*len]],light('#fff0e3',.85),w*.003,0)}
 for(let i=0;i<4;i++){let a=i*Math.PI/2;line(g,[[cx+Math.cos(a)*R*1.07,cy+Math.sin(a)*R*1.07],[cx+Math.cos(a)*R*1.42,cy+Math.sin(a)*R*1.42]],tint('rgba(251,110,50,.65)',.65),w*.004,w*.008)}
 g.globalAlpha=.78+.22*pulse;g.textAlign='center';g.fillStyle=light('#ff9a66',.4);g.font='800 '+Math.round(w*.052)+'px Arial';g.textBaseline='alphabetic';g.fillText(acquire<1?'ACQUIRING TARGET':'TARGET INTERCEPTED',cx,h*.975,w*.92);g.globalAlpha=1;
 g.restore();
}
function hammerStrike(g,w,h,t){
 const p=t%8,impact=1.15,age=p-impact,cx=w*.5,ground=h*.66,shake=age>=0?Math.sin(age*55)*Math.exp(-age*9)*w*.012:0;
 background(g,w,h,mix('#10100f',orange,.12));
 g.save();g.translate(shake,shake*.4);
 // Impact: bright but localized expanding pressure rings, no full screen flash.
 if(age>=0){for(let i=0;i<3;i++){const a=age-i*.12;if(a<0||a>1.7)continue;const rr=w*(.05+a*.72);g.globalAlpha=.76*Math.pow(1-a/1.7,2);g.strokeStyle=orange;g.shadowColor=orange;g.shadowBlur=w*.035;g.lineWidth=w*.008;g.beginPath();g.ellipse(cx,ground,rr,rr*.29,0,0,Math.PI*2);g.stroke();g.shadowBlur=0}g.globalAlpha=1;
 for(let i=0;i<180;i++){const dur=2.0+rand(i+11)*4.6;let a=age/dur;if(a<0||a>1)continue;const vx=(rand(i+199)-.5)*w*2.4,vy=h*(.22+rand(i+802)*.48),x=cx+vx*a,y=ground-vy*Math.sin(Math.PI*a)+h*.08*a;g.globalAlpha=Math.pow(1-a,.6);g.save();g.translate(x,y);g.rotate(i+age*4*(rand(i+17)-.5));const size=w*(.004+rand(i+7)*.022);g.fillStyle=['#616b72','#b5b7b9','#e9d9bf','#343b40',orange][i%5];g.fillRect(-size,-size*.6,size*2,size*1.2);g.restore()}g.globalAlpha=1;
 for(let i=0;i<24;i++){const a=age/6.85;if(a>1)break;const x=cx+(rand(i+81)-.5)*w*a*2,y=ground-a*h*.26,r=w*(.04+a*.22),d=g.createRadialGradient(x,y,0,x,y,r);d.addColorStop(0,'rgba(152,125,93,'+(.16*(1-a))+')');d.addColorStop(1,'transparent');g.fillStyle=d;g.fillRect(x-r,y-r,2*r,2*r)}
 }
 // Brushed steel sledge head and textured handle, shaded as solid beveled surfaces.
 if(p<8){const a=Math.min(1,p/impact),ease=a*a*a,ret=age>0?Math.min(1,age/.7):0,hy=ground-w*.085-(1-ease)*h*.37-ret*h*.045,hx=cx+w*.04+(1-ease)*w*.14+ret*w*.08,ang=-.78*(1-ease)-ret*.52;g.globalAlpha=1;g.save();g.translate(hx,hy);g.rotate(ang);
 const hw=w*.28,hh=w*.19,handleW=w*.055,handleL=h*.37;
 const handle=g.createLinearGradient(-handleW,0,handleW,0);handle.addColorStop(0,'#151b20');handle.addColorStop(.23,'#4a555c');handle.addColorStop(.48,'#8a969d');handle.addColorStop(.65,'#384148');handle.addColorStop(1,'#101419');g.fillStyle=handle;g.fillRect(-handleW/2,-handleL,handleW,handleL);
 for(let j=0;j<24;j++){g.fillStyle='rgba(0,0,0,.30)';g.fillRect(-handleW/2,-handleL+j*handleL/36,handleW,handleL*.009)}
 const steel=g.createLinearGradient(0,-hh/2,0,hh/2);steel.addColorStop(0,'#b2c2cb');steel.addColorStop(.12,'#f2f5f6');steel.addColorStop(.32,'#78878d');steel.addColorStop(.67,'#313c45');steel.addColorStop(.86,'#a7b4bc');steel.addColorStop(1,'#202a30');g.fillStyle=steel;g.shadowColor='#000';g.shadowBlur=w*.025;g.beginPath();g.moveTo(-hw,-hh*.30);g.lineTo(-hw+w*.025,-hh*.5);g.lineTo(hw-w*.025,-hh*.5);g.lineTo(hw,-hh*.30);g.lineTo(hw,hh*.30);g.lineTo(hw-w*.025,hh*.5);g.lineTo(-hw+w*.025,hh*.5);g.lineTo(-hw,hh*.30);g.closePath();g.fill();g.shadowBlur=0;g.strokeStyle='#c4cdd0';g.lineWidth=w*.003;g.stroke();
 for(let j=0;j<24;j++){g.strokeStyle='rgba(225,235,240,.12)';g.lineWidth=.6;g.beginPath();g.moveTo(-hw+w*.03,-hh*.36+j*hh*.027);g.lineTo(hw-w*.03,-hh*.36+j*hh*.027);g.stroke()}
 g.restore();g.globalAlpha=1}
 if(age>=0){const a=Math.max(0,age),r=w*(.40+.17*Math.min(a,1)),flame=g.createRadialGradient(cx,ground,0,cx,ground,r);flame.addColorStop(0,rgba(orange,.30*Math.exp(-a*.24)));flame.addColorStop(.35,rgba(orange,.18*Math.exp(-a*.17)));flame.addColorStop(1,'transparent');g.globalCompositeOperation='lighter';g.fillStyle=flame;g.fillRect(cx-r,ground-r,2*r,2*r);g.globalCompositeOperation='source-over'}
 // Subtle team-colored embers sustain the celebration after the strike.
 if(age>=0)for(let i=0;i<65;i++){const a=(age*.32+rand(i+72))%1,x=cx+(rand(i+76)-.5)*w*1.9*a,y=ground-h*.75*a;g.globalAlpha=.75*Math.sin(Math.PI*a);line(g,[[x,y],[x-w*.008,y+h*.015]],i%4?orange:mix(orange,'#ffffff',.7),w*.003,w*.015)}g.globalAlpha=1;g.restore();
}

 const modes={int:targetLock,fum:hammerStrike,downs:concrete},canvas=root.querySelector('canvas'),ctx=canvas.getContext('2d'),start=performance.now();let raf=0,timer=0,ended=false;
 function frame(now){if(ended)return;const w=canvas.clientWidth,h=canvas.clientHeight,d=Math.min(g.devicePixelRatio||1,1.5);if(w&&h&&ctx){if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){canvas.width=Math.round(w*d);canvas.height=Math.round(h*d)}ctx.setTransform(d,0,0,d,0,0);modes[event.kind](ctx,w,h,(now-start)/1000)}raf=requestAnimationFrame(frame)}
 function remove(){if(ended)return;ended=true;cancelAnimationFrame(raf);clearTimeout(timer);root.remove()}raf=requestAnimationFrame(frame);timer=setTimeout(remove,duration);return remove;
}
g.ManCaveFootballTurnoverFX={extract,detector,mount};
})(typeof window==='undefined'?globalThis:window);
