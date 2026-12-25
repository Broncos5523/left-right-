import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {model,playAthletes} from './virtual-playing-surface-model-v2.mjs';
const teams=[{homeAway:'away',team:{id:'9',displayName:'Green Bay Packers',abbreviation:'GB'},score:'0'},{homeAway:'home',team:{id:'3',displayName:'Chicago Bears',abbreviation:'CHI'},score:'7'}];
const passer={id:'10',displayName:'Reported QB',team:{abbreviation:'GB'},headshot:{href:'https://a.espncdn.com/i/headshots/nfl/players/full/10.png'}};
const receiver={id:'20',displayName:'Reported Receiver',team:{abbreviation:'GB'},headshot:{href:'https://a.espncdn.com/i/headshots/nfl/players/full/20.png'}};
const play={id:'play1',text:'Reported QB completes a pass',type:{text:'Pass Reception'},period:{number:1},statYardage:13,start:{down:1,distance:10,possessionText:'GB 25',team:{id:'9'}},end:{down:1,distance:10,shortDownDistanceText:'1st & 10',possessionText:'GB 38',team:{id:'9'}},participants:[{athlete:passer,type:'passer'},{athlete:receiver,type:'receiver'}]};
const fixture=(p=play)=>({header:{id:'123456',competitions:[{competitors:teams,status:{period:1,type:{state:'in'}}}]},drives:{current:{team:{id:'9'},offensivePlays:1,yards:13,plays:[p]}}});
let m=model(fixture(),'NFL','123456');assert.equal(m.detail,'1st & 10');assert.equal(m.position,'GB 38');assert.equal(m.ballSpot.fromAwayEnd,38);assert.equal(m.drive.target,48);assert.equal(m.drive.drivePlays,1);assert.deepEqual(m.featured.map(p=>p.id),['10','20']);assert(m.featured.every(p=>p.headshot));
for(const patch of [{scoringPlay:true},{isTurnover:true},{type:{text:'Kickoff'}},{type:{text:'Punt'}}])assert.equal(model(fixture({...play,...patch}),'NFL','123456').position,null);
let d=fixture();d.header.competitions[0].status.period=2;assert.equal(model(d,'NFL','123456').position,null);
d=fixture();d.drives.current.team.id='3';assert.equal(model(d,'NFL','123456').position,null);
d=fixture();d.header.competitions[0].situation={downDistanceText:'2nd & 3',possessionText:'CHI 25',possession:'9',distance:3};m=model(d,'NFL','123456');assert.equal(m.detail,'2nd & 3');assert.equal(m.position,'CHI 25');
assert.equal(playAthletes({participants:[{athlete:{id:'99',displayName:'No Team'}}]}, {},m.teams).length,0);
const source=readFileSync(new URL('./wing-christmas-20261225.js',import.meta.url),'utf8');
function holiday({upper=false,analytics=false,day='2026-12-25T18:00:00Z',reduced=false}={}){
 let tick,observer,raf,now=Date.parse(day);const nodes=[];const points=[];
 const make=tag=>{const e={tag,clientWidth:1600,clientHeight:900,getContext(){return {clearRect(){points.length=0},beginPath(){},arc(x,y){points.push([x,y])},fill(){}}},children:[],dataset:{},textContent:'',className:'',style:{setProperty(){}},setAttribute(){},appendChild(c){this.children.push(c)},append(...cs){this.children.push(...cs)},remove(){this.removed=true},querySelector(){return header},querySelectorAll(){return [band]}};e.classList={contains:n=>e.className.split(' ').includes(n),add(...ns){e.className=[...new Set([...e.className.split(' ').filter(Boolean),...ns])].join(' ')},remove(...ns){e.className=e.className.split(' ').filter(n=>!ns.includes(n)).join(' ')},toggle(n,on){if(on===undefined)on=!this.contains(n);on?this.add(n):this.remove(n)}};nodes.push(e);return e};
 const header=make('header');const band=make('band');band.textContent='ON COURT';const app=upper||analytics?null:make('main'),stage=make('stage');stage.className='stage stadium';const body=make('body'),head=make('head');
 const DateMock=class extends Date{};DateMock.now=()=>now;
 const doc={currentScript:{dataset:{analytics:String(analytics)}},documentElement:{clientWidth:720},hidden:false,head,body,getElementById:id=>id==='app'?app:null,querySelectorAll:()=>upper||analytics?[stage]:[],createElement:make,addEventListener(){},removeEventListener(){}};
 vm.runInNewContext(source,{window:{innerHeight:1280,matchMedia:()=>({matches:reduced}),addEventListener(){},removeEventListener(){}},requestAnimationFrame(cb){raf=cb;return 1},cancelAnimationFrame(){},document:doc,location:{search:'?side=left&sport=nba'},Date:DateMock,URLSearchParams,encodeURIComponent,MutationObserver:class{constructor(cb){observer=cb}observe(){}disconnect(){}},setInterval(cb){tick=cb;return 1},clearInterval(){}});
 return {nodes,band,stage,points,draw:(t)=>raf(t),update:()=>observer(),expire(){now=Date.parse('2026-12-26T05:00:01Z');tick()}};
}
let f=holiday();const snow=f.nodes.find(n=>n.tag==='canvas');assert(snow);assert(!f.nodes.some(n=>n.className==='christmas-frost-frame'));assert(f.band.classList.contains('wing-christmas-band'));
f.draw(1000);const before=f.points[0][1];assert.equal(f.points.length,95);f.draw(1100);assert(f.points[0][1]>before,'flakes actually move downward between frames');
f.band.textContent='4TH DOWN';f.update();assert(!f.band.classList.contains('wing-christmas-band'));f.expire();assert(snow.removed);
f=holiday({upper:true});f.draw(1000);assert.equal(f.points.length,135);assert.equal(f.nodes.find(n=>n.className==='christmas-lights').children.length,48);assert(f.nodes.some(n=>n.className==='christmas-greeting'));
f=holiday({reduced:true});f.draw(1000);const reducedBefore=f.points[0][1];assert.equal(f.points.length,45);f.draw(1100);assert(f.points[0][1]>reducedBefore,'explicitly requested animation remains visible with gentler reduced motion');
f=holiday({upper:true});f.stage.clientWidth=0;f.stage.clientHeight=0;f.draw(1000);assert.equal(f.points.length,0);f.stage.clientWidth=1600;f.stage.clientHeight=900;f.draw(1100);assert.equal(f.points.length,135,'snow starts when initially hidden stadium becomes visible');
f=holiday({day:'2026-12-26T05:00:01Z'});assert(!f.nodes.some(n=>n.tag==='canvas'));
for(const file of ['upper-football-dark-turf-live-review.html','stadium-seven-league-no-crop-review.html'])assert(readFileSync(new URL('./'+file,import.meta.url),'utf8').includes('data-christmas="falling-v5"'));
const field=readFileSync(new URL('./upper-football-dark-turf-live-review.html',import.meta.url),'utf8');assert(!field.includes("footballBannerTimer=setTimeout"));assert(!field.includes("if(['sack','interception','fumble'].includes"));
console.log('PASS: football situation and identity guards; falling canvas snow on wings and uppers; critical alerts; midnight expiry; persistent defensive-play cards');

f=holiday({analytics:true});f.draw(1000);const analyticsBefore=f.points[0][1];f.draw(1100);assert(f.points[0][1]>analyticsBefore);assert(f.stage.classList.contains('christmas-analytics'));assert(f.nodes.some(n=>n.className==='christmas-greeting'));assert.equal(f.nodes.find(n=>n.className==='christmas-lights').children.length,48);f.expire();assert(!f.stage.classList.contains('christmas-analytics'));console.log('PASS: analytics snowfall, greeting, lights and expiry');

assert(source.includes('viewBox%3D%220%200%2090%2070%22'));assert(source.includes('(wing?20:48)'));console.log('PASS: Santa sleigh, reindeer and wing lights included');
