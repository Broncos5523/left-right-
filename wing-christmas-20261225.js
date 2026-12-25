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
body.christmas-wing>.christmas-lights{position:fixed;top:5px;left:4%;right:4%;height:14px}
body.christmas-wing>.christmas-lights b{width:9px;height:13px}
#app .band.wing-christmas-band::before{content:'';position:absolute;inset:0;pointer-events:none;background-image:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2090%2070%22%3E%3Cpath%20d%3D%22M9%2048h57l9-16h9L73%2059H21Q9%2059%209%2048%22%20fill%3D%22%23c82632%22%20stroke%3D%22%23ffda72%22%20stroke-width%3D%223%22%2F%3E%3Cpath%20d%3D%22M12%2064h58q12%200%2015-9M23%2059l-3%205m43-5%203%205%22%20fill%3D%22none%22%20stroke%3D%22%23ffda72%22%20stroke-width%3D%223%22%2F%3E%3Cpath%20d%3D%22M27%2046V30q1-12%2017-12t17%2014v14%22%20fill%3D%22%23d92c3b%22%2F%3E%3Ccircle%20cx%3D%2244%22%20cy%3D%2223%22%20r%3D%2212%22%20fill%3D%22%23f4c6a2%22%2F%3E%3Cpath%20d%3D%22M32%2025q12%2027%2024%200l-3%2021H36Z%22%20fill%3D%22%23fff%22%2F%3E%3Cpath%20d%3D%22M30%2015Q40-7%2060%2012l6%203-3%206-14-9-15%209Z%22%20fill%3D%22%23e42d3e%22%2F%3E%3Cpath%20d%3D%22M31%2018h26%22%20stroke%3D%22%23fff%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%2F%3E%3Ccircle%20cx%3D%2265%22%20cy%3D%2218%22%20r%3D%225%22%20fill%3D%22%23fff%22%2F%3E%3Ccircle%20cx%3D%2240%22%20cy%3D%2223%22%20r%3D%221.5%22%2F%3E%3Ccircle%20cx%3D%2249%22%20cy%3D%2223%22%20r%3D%221.5%22%2F%3E%3Ccircle%20cx%3D%2244%22%20cy%3D%2228%22%20r%3D%223%22%20fill%3D%22%23e99b80%22%2F%3E%3Cpath%20d%3D%22M62%2036l14-8%22%20stroke%3D%22%23d92c3b%22%20stroke-width%3D%229%22%2F%3E%3Cpath%20d%3D%22M76%2027q6-10%208-6%22%20stroke%3D%22%23fff%22%20stroke-width%3D%225%22%20fill%3D%22none%22%2F%3E%3C%2Fsvg%3E"),url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%20110%2070%22%3E%3Cpath%20d%3D%22M5%2049q32-19%2076-19%22%20stroke%3D%22%23f3cf6c%22%20fill%3D%22none%22%20stroke-width%3D%222%22%2F%3E%3Cg%20fill%3D%22%23c18b55%22%20stroke%3D%22%23e1b881%22%20stroke-width%3D%222%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cellipse%20cx%3D%2249%22%20cy%3D%2242%22%20rx%3D%2225%22%20ry%3D%2213%22%2F%3E%3Cpath%20d%3D%22M65%2036l12-18%209%202-8%2024M30%2048L12%2061m25-11-7%2016m28-17%2012%2015m-4-18%2021%2010M25%2038l-12-9%22%20fill%3D%22none%22%20stroke-width%3D%225%22%2F%3E%3Cellipse%20cx%3D%2283%22%20cy%3D%2218%22%20rx%3D%2212%22%20ry%3D%227%22%2F%3E%3Cpath%20d%3D%22M80%2012l-3-10m1%205-7-3m13%208%207-10m-3%206%208-2%22%20fill%3D%22none%22%20stroke-width%3D%223%22%2F%3E%3C%2Fg%3E%3Cpath%20d%3D%22M62%2031l8%2013%22%20stroke%3D%22%23d93239%22%20stroke-width%3D%225%22%2F%3E%3Ccircle%20cx%3D%2294%22%20cy%3D%2218%22%20r%3D%224%22%20fill%3D%22%23ff4148%22%2F%3E%3Ccircle%20cx%3D%2285%22%20cy%3D%2215%22%20r%3D%222%22%20fill%3D%22%2319130c%22%2F%3E%3Ccircle%20cx%3D%2267%22%20cy%3D%2239%22%20r%3D%223%22%20fill%3D%22%23ffe083%22%2F%3E%3C%2Fsvg%3E");background-position:left center,right center;background-size:16% 100%;background-repeat:no-repeat;z-index:1}
#app .band.wing-christmas-band::after{left:16%;right:16%;font-size:clamp(19px,3.2vh,37px)}
.christmas-stage.stadium>.christmas-lights{height:18px;top:6px;left:1%;right:1%}
.christmas-stage.stadium>.christmas-lights b{width:12px;height:17px;box-shadow:0 0 10px #ff4747,0 0 18px #ff4747aa}
.christmas-stage.stadium>.christmas-lights b:nth-child(even){box-shadow:0 0 10px #51ef88,0 0 18px #51ef88aa}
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
 {const lights=document.createElement('div');lights.className='christmas-lights';lights.setAttribute('aria-hidden','true');for(let i=0;i<(wing?20:48);i++)lights.appendChild(document.createElement('b'));root.appendChild(lights);added.push(lights);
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
