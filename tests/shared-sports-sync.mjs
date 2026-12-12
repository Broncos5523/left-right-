import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const source=fs.readFileSync('shared-sports-sync-v1.js','utf8');
const leagues=['nfl','cfb','nhl','nba','cbb','wnba','mlb'];
const epoch=1760000000000,seq=epoch+10000,releaseAt=seq+6500;
for(const league of leagues){
 const starts=[],ends=[];
 for(const [skew,latency] of [[0,40],[1200,180],[-800,450]]){
  let now=epoch+skew;const window={};
  vm.runInNewContext(source,{window,Set,Date:{now:()=>now},Number,Math,encodeURIComponent,fetch:async()=>{now+=latency;return {ok:true,json:async()=>({league,event:'401999001',serverNow:epoch+latency/2,snapshots:[{seq,releaseAt,summary:{header:{id:'401999001'}}}]})}}});
  const api=window.ManCaveSharedSports,[packet]=await api.journal(league,'401999001');
  const target=api.localAt(packet.releaseAt)+10000;
  starts.push(target-skew);ends.push(target-skew+8000);
  assert.equal(api.remaining(target-10000,10,8000,target+2500),5500);
  assert.equal(api.remaining(target-10000,10,8000,target+8001),0);
 }
 assert.equal(new Set(starts).size,1);assert.equal(new Set(ends).size,1);
 console.log('SHARED_TIMELINE_PASS',league,'three clocks with network latency and clock skew');
}
const get=async u=>{const r=await fetch(u,{signal:AbortSignal.timeout(45000)});assert.equal(r.status,200,u);return r.json()};
const relay='https://man-cave-room-feed.broncos5523.workers.dev';
const cases=[['nfl','football/nfl','20261206'],['cfb','football/college-football','20261205'],['nhl','hockey/nhl','20261209'],['nba','basketball/nba','20261209'],['cbb','basketball/mens-college-basketball','20261209'],['wnba','basketball/wnba','20260712'],['mlb','baseball/mlb','20260712']];
for(const [league,sport,date] of cases){
 let event;
 const day=new Date(date.slice(0,4)+'-'+date.slice(4,6)+'-'+date.slice(6)+'T12:00:00Z');
 for(let i=0;i<14&&!event;i++){const ds=new Date(day.getTime()-i*86400000).toISOString().slice(0,10).replaceAll('-','');const sb=await get('https://site.api.espn.com/apis/site/v2/sports/'+sport+'/scoreboard?dates='+ds);event=sb.events?.find(e=>e.status?.type?.completed)||sb.events?.[0];}
 assert.ok(event?.id,league+' fixture');
 const [a,b]=await Promise.all([get(relay+'/fx/'+league+'/'+event.id),get(relay+'/sync/'+league+'/'+event.id)]);
 const s=a.snapshots.at(-1);assert.equal(a.event,String(event.id));assert.equal(b.event,String(event.id));assert.equal(s.seq,b.seq);assert.equal(s.releaseAt,b.releaseAt);assert.equal(String(b.summary.header.id),String(event.id));assert.equal(b.releaseAt-b.seq,6500);
 console.log('LIVE_SHARED_FEED_PASS',league,event.id,s.seq);
}
