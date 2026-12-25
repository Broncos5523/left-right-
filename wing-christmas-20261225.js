/* Christmas broadcast trim: automatically expires at midnight Eastern. */
(()=>{
'use strict';
const active=()=>Date.now()>=Date.parse('2026-12-25T00:00:00-05:00')&&Date.now()<Date.parse('2026-12-26T00:00:00-05:00');
if(!active()||window.__ManCaveChristmas2026)return;
const analytics=document.currentScript?.dataset.analytics==='true';
const app=analytics?null:document.getElementById('app'),stages=[...document.querySelectorAll(analytics?'.board':'.stage')];
if(!app&&!stages.length)return;
window.__ManCaveChristmas2026=true;
const wing=!!app,roots=wing?[document.body]:stages;
let seed=25122026;
const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
const style=document.createElement('style');
style.textContent=`
canvas.christmas-snowfall{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:40}
body.christmas-wing>canvas.christmas-snowfall{position:fixed}
#app .band.wing-christmas-band{position:relative;color:transparent!important;text-shadow:none!important}
#app .band.wing-christmas-band::after{content:'MERRY CHRISTMAS';position:absolute;inset:0;display:grid;place-items:center;color:#fff;font-size:clamp(23px,3.8vh,45px);font-style:italic;font-weight:900;letter-spacing:.035em;text-shadow:0 1px 0 #6ea0c4,0 0 10px #9bdfff;pointer-events:none}
.christmas-stage.stadium .christmas-greeting{position:absolute;top:120px;left:0;right:0;text-align:center;color:#fff;font:italic 900 38px Arial,sans-serif;letter-spacing:6px;text-shadow:0 2px 3px #102338,0 0 12px #bef0ff;z-index:42;pointer-events:none}
.christmas-stage:not(.stadium)>.mast .status::after{content:'MERRY CHRISTMAS';display:block;font:900 17px Arial,sans-serif;letter-spacing:3px;color:#e4f7ff;text-shadow:0 0 8px #b9eaff;margin-top:3px}
.christmas-analytics .christmas-greeting{position:absolute;left:0;bottom:0;width:30%;text-align:center;color:#fff;font:italic 900 21px Arial,sans-serif;letter-spacing:2px;text-shadow:0 0 8px #9bdfff;z-index:42;pointer-events:none}
.christmas-analytics>.christmas-lights{top:3px}
.christmas-lights{position:absolute;top:4px;left:2%;right:2%;height:12px;display:flex;justify-content:space-between;pointer-events:none;z-index:43}
.christmas-lights b{width:8px;height:11px;border-radius:40% 40% 50% 50%;background:#ff4747;box-shadow:0 0 7px #ff4747,0 0 12px #ff474777}
.christmas-lights b:nth-child(even){background:#51ef88;box-shadow:0 0 7px #51ef88,0 0 12px #51ef8877}
`;
document.head.appendChild(style);
const animations=[];
function startSnow(root){
 const snow=document.createElement('canvas');snow.className='christmas-snowfall';snow.setAttribute('aria-hidden','true');root.appendChild(snow);
 const ctx=snow.getContext('2d');if(!ctx){snow.remove();return null;}
 const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches===true;
 // Explicitly requested falling snow remains animated; reduced motion is gentler.
 const flakes=Array.from({length:reduced?45:wing?95:135},()=>({x:random(),y:random(),radius:2+random()*3.5,speed:(wing?100:115)+random()*100,drift:5+random()*19,phase:random()*Math.PI*2,alpha:.55+random()*.4}));
 let width=0,height=0,frame=0,last=0,closed=false;
 function resize(){width=wing?document.documentElement.clientWidth:root.clientWidth;height=wing?window.innerHeight:root.clientHeight;if(width>0&&height>0){snow.width=width;snow.height=height;}}
 function draw(now){
  if(closed)return;
  const w=wing?document.documentElement.clientWidth:root.clientWidth,h=wing?window.innerHeight:root.clientHeight;
  if(w!==width||h!==height)resize();
  const dt=last?Math.min(.06,(now-last)/1000):0;last=now;
  if(!document.hidden&&width&&height){
   ctx.clearRect(0,0,width,height);ctx.fillStyle='#fff';
   for(const f of flakes){
    f.y+=f.speed*dt*(reduced?.55:1)/height;
    f.x+=(f.drift+Math.sin(now/1800+f.phase)*12)*dt/width;
    if(f.y>1.02){f.y=-.02;f.x=random();}if(f.x>1.02)f.x=-.02;
    ctx.globalAlpha=f.alpha;ctx.beginPath();ctx.arc(f.x*width,f.y*height,f.radius,0,Math.PI*2);ctx.fill();
   }
   ctx.globalAlpha=1;
  }
  frame=requestAnimationFrame(draw);
 }
 resize();frame=requestAnimationFrame(draw);window.addEventListener('resize',resize);
 animations.push(()=>{closed=true;cancelAnimationFrame(frame);window.removeEventListener('resize',resize);});
 return snow;
}
const added=[];
for(const root of roots){
 root.classList.add(wing?'christmas-wing':'christmas-stage');if(analytics)root.classList.add('christmas-analytics');
 const snow=startSnow(root);if(snow)added.push(snow);
 if(!wing){const lights=document.createElement('div');lights.className='christmas-lights';lights.setAttribute('aria-hidden','true');for(let i=0;i<48;i++)lights.appendChild(document.createElement('b'));root.appendChild(lights);added.push(lights);
 if(analytics){const header=root.querySelector('.head,.header');if(header){const greeting=document.createElement('div');greeting.className='christmas-greeting';greeting.textContent='MERRY CHRISTMAS';header.appendChild(greeting);added.push(greeting);}}
 if(root.classList.contains('stadium')){const greeting=document.createElement('div');greeting.className='christmas-greeting';greeting.textContent='MERRY CHRISTMAS';root.appendChild(greeting);added.push(greeting);}}
}
const football=['nfl','cfb'].includes(new URLSearchParams(location.search).get('sport'));
const normal=/^(ON COURT|ON ICE|ON FIELD|AT THE PLATE|TEAM BOARD)$/i,urgent=/4TH DOWN|RED ZONE|OVERTIME|2 MIN DRILL|FINAL|KEY PLAYERS|BONUS|FOUL|TIMEOUT|POWER PLAY|PENALTY/i;
const update=()=>app?.querySelectorAll('.band').forEach(b=>{const yes=!urgent.test(b.textContent.trim())&&!b.dataset.footballSituation&&(normal.test(b.textContent.trim())||football);if(b.classList.contains('wing-christmas-band')!==yes)b.classList.toggle('wing-christmas-band',yes);});
const observer=app?new MutationObserver(update):null;observer?.observe(app,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['data-football-situation']});
update();
const timer=setInterval(()=>{if(active())return;observer?.disconnect();animations.forEach(stop=>stop());app?.querySelectorAll('.wing-christmas-band').forEach(e=>e.classList.remove('wing-christmas-band'));roots.forEach(r=>r.classList.remove('christmas-wing','christmas-stage','christmas-analytics'));added.forEach(e=>e.remove());style.remove();clearInterval(timer);},1000);
})();
