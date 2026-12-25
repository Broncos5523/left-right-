/* Christmas broadcast trim: automatically expires at midnight Eastern. */
(()=>{
'use strict';
const active=()=>Date.now()>=Date.parse('2026-12-25T00:00:00-05:00')&&Date.now()<Date.parse('2026-12-26T00:00:00-05:00');
if(!active()||window.__ManCaveChristmas2026)return;
const app=document.getElementById('app'),stages=[...document.querySelectorAll('.stage')];
if(!app&&!stages.length)return;
window.__ManCaveChristmas2026=true;
const wing=!!app,roots=wing?[document.body]:stages;
let seed=25122026;
const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
function frost(w,h,n){let dots='';for(let i=0;i<n;i++)dots+='<circle cx="'+(random()*w).toFixed(1)+'" cy="'+(Math.pow(random(),2.6)*h).toFixed(1)+'" r="'+(.8+random()*3.1).toFixed(1)+'" fill="'+(i%5?'#f6fcff':'#a6ddff')+'" opacity="'+(.45+random()*.55).toFixed(2)+'"/>';return 'url("data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'">'+dots+'</svg>')+'")';}
const edge=frost(720,62,740),cap=frost(240,80,390),style=document.createElement('style');
style.textContent=`
.christmas-snowfall{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:40}
body.christmas-wing>.christmas-snowfall{position:fixed}
.christmas-snowfall i{position:absolute;top:-12px;left:var(--x);width:var(--size);height:var(--size);border-radius:50%;background:#fff;opacity:var(--alpha);box-shadow:0 0 3px #c9edff88;animation:christmasBroadcastFall var(--duration) linear var(--delay) infinite;will-change:transform}
@keyframes christmasBroadcastFall{from{transform:translate3d(0,-12px,0)}to{transform:translate3d(var(--drift),var(--fall),0)}}
.christmas-frost-frame{position:absolute;inset:0;pointer-events:none;z-index:41;border:2px solid #d9f3ffb3;box-shadow:inset 0 2px 4px #fff,inset 0 0 22px #beeaff80;background-image:${edge},linear-gradient(180deg,#effaffb3,transparent 18px),linear-gradient(0deg,#cfefff66,transparent 12px);background-position:top center,top,bottom;background-repeat:repeat-x,no-repeat,no-repeat;background-size:720px 62px,100% 26px,100% 24px}
body.christmas-wing>.christmas-frost-frame{position:fixed}
.christmas-wing #app .header{position:relative;isolation:isolate;background-image:${edge};background-size:100% 62px;background-repeat:no-repeat;background-position:top center;border-top:3px solid #ebfaff}
.christmas-wing #app .logo-wrap::after{content:'';position:absolute;inset:0 0 auto;height:40%;background-image:${cap};background-size:100% 100%;pointer-events:none;filter:drop-shadow(0 1px 1px #b4e4ff);z-index:2}
.christmas-wing #app .band{box-shadow:0 -2px 0 #effaff,0 -5px 9px #c5eaff88,inset 0 1px 5px #e6f8ff77}
#app .band.wing-christmas-band{position:relative;color:transparent!important;text-shadow:none!important}
#app .band.wing-christmas-band::after{content:'MERRY CHRISTMAS';position:absolute;inset:0;display:grid;place-items:center;color:#fff;font-size:clamp(23px,3.8vh,45px);font-style:italic;font-weight:900;letter-spacing:.035em;text-shadow:0 1px 0 #6ea0c4,0 0 10px #9bdfff;pointer-events:none}
.christmas-stage>.mast{box-shadow:inset 0 3px 5px #eafaffbb,0 2px 6px #d1efff66}
.christmas-stage .medallion{position:relative;border-top:7px solid #f1fbff;box-shadow:0 -7px 16px #d6f4ff80,inset 0 5px 12px #a5dfff55}
.christmas-stage .medallion::after{content:'';position:absolute;left:-7px;right:-7px;top:-12px;height:70px;background-image:${cap};background-size:100% 100%;pointer-events:none}
.christmas-stage.stadium .venue h2{text-shadow:0 -3px 0 #e6faff,0 4px 16px #000,0 0 12px #c1e9ff66}
.christmas-stage.stadium .christmas-greeting{position:absolute;top:120px;left:0;right:0;text-align:center;color:#fff;font:italic 900 38px Arial,sans-serif;letter-spacing:6px;text-shadow:0 2px 3px #102338,0 0 12px #bef0ff;z-index:42;pointer-events:none}
.christmas-stage:not(.stadium)>.mast .status::after{content:'MERRY CHRISTMAS';display:block;font:900 17px Arial,sans-serif;letter-spacing:3px;color:#e4f7ff;text-shadow:0 0 8px #b9eaff;margin-top:3px}
.christmas-lights{position:absolute;top:4px;left:2%;right:2%;height:12px;display:flex;justify-content:space-between;pointer-events:none;z-index:43}
.christmas-lights b{width:8px;height:11px;border-radius:40% 40% 50% 50%;background:#ff4747;box-shadow:0 0 7px #ff4747,0 0 12px #ff474777}
.christmas-lights b:nth-child(even){background:#51ef88;box-shadow:0 0 7px #51ef88,0 0 12px #51ef8877}
.christmas-snowfall.is-paused i{animation-play-state:paused}
@media(prefers-reduced-motion:reduce){.christmas-snowfall{display:none}}
`;
document.head.appendChild(style);
const added=[];
for(const root of roots){
 root.classList.add(wing?'christmas-wing':'christmas-stage');
 const snow=document.createElement('div');snow.className='christmas-snowfall';snow.setAttribute('aria-hidden','true');snow.style.setProperty('--fall',wing?'105vh':'930px');
 for(let i=0;i<(wing?84:110);i++){const f=document.createElement('i');f.style.cssText='--x:'+(random()*100).toFixed(2)+'%;--size:'+(3+random()*4.5).toFixed(1)+'px;--alpha:'+(.55+random()*.4).toFixed(2)+';--duration:'+(8+random()*11).toFixed(2)+'s;--delay:-'+(random()*24).toFixed(2)+'s;--drift:'+((random()-.5)*90).toFixed(1)+'px';snow.appendChild(f);}
 const frame=document.createElement('div');frame.className='christmas-frost-frame';frame.setAttribute('aria-hidden','true');root.append(snow,frame);added.push(snow,frame);
 if(!wing){const lights=document.createElement('div');lights.className='christmas-lights';lights.setAttribute('aria-hidden','true');for(let i=0;i<48;i++)lights.appendChild(document.createElement('b'));root.appendChild(lights);added.push(lights);
 if(root.classList.contains('stadium')){const greeting=document.createElement('div');greeting.className='christmas-greeting';greeting.textContent='MERRY CHRISTMAS';root.appendChild(greeting);added.push(greeting);}}
}
const football=['nfl','cfb'].includes(new URLSearchParams(location.search).get('sport'));
const normal=/^(ON COURT|ON ICE|ON FIELD|AT THE PLATE|TEAM BOARD)$/i,urgent=/4TH DOWN|RED ZONE|OVERTIME|2 MIN DRILL|FINAL|KEY PLAYERS|BONUS|FOUL|TIMEOUT|POWER PLAY|PENALTY/i;
const update=()=>app?.querySelectorAll('.band').forEach(b=>{const yes=!urgent.test(b.textContent.trim())&&!b.dataset.footballSituation&&(normal.test(b.textContent.trim())||football);if(b.classList.contains('wing-christmas-band')!==yes)b.classList.toggle('wing-christmas-band',yes);});
const observer=app?new MutationObserver(update):null;observer?.observe(app,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['data-football-situation']});
const visibility=()=>added.filter(e=>e.classList.contains('christmas-snowfall')).forEach(e=>e.classList.toggle('is-paused',document.hidden));
document.addEventListener('visibilitychange',visibility);update();visibility();
const timer=setInterval(()=>{if(active())return;observer?.disconnect();document.removeEventListener('visibilitychange',visibility);app?.querySelectorAll('.wing-christmas-band').forEach(e=>e.classList.remove('wing-christmas-band'));roots.forEach(r=>r.classList.remove('christmas-wing','christmas-stage'));added.forEach(e=>e.remove());style.remove();clearInterval(timer);},1000);
})();
