import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {athletes,classifyPlay,breakScope,periodStats,cinematicGame,recentEntries,recentProfile} from './cinematic-model.mjs';
import {CODES,orderedPlays} from './nba-model.mjs';
const read=name=>JSON.parse(fs.readFileSync(new URL(name,import.meta.url))),j=read('actual-fixture.json'),pre=read('cinematic-pre-fixture.json'),recent=read('cinematic-recent-fixture.json');
const roster=athletes(j),plays=orderedPlays(j);
test('all 461 recorded events classify, actor roster determines credited steals and blocks',()=>{
 assert.equal(plays.length,461);
 const counts={};for(const p of plays){let e=classifyPlay(p,roster);counts[e.kind]=(counts[e.kind]||0)+1;assert.ok(e.title&&e.title!=='PLAY UPDATE');if(e.kind==='block'||e.kind==='steal'){assert.ok(e.credited&&e.actor?.team&&e.actor.team!==String(p.team?.id));assert.equal(e.actor.id,String(p.participants[1].athlete.id));}}
 assert.equal(counts.block,11);assert.equal(counts.steal,17);assert.equal(counts.neutral||0,0);assert.equal(counts.make,105);assert.equal(counts.miss,99);
 const b=plays.find(p=>/blocks/.test(p.text));const sparse=classifyPlay(b,new Map([[String(b.participants[0].athlete.id),roster.get(String(b.participants[0].athlete.id))]]));assert.equal(sparse.actor,null);assert.equal(sparse.credited,false);
});
const fields=['points','fg','fga','three','threeA','ft','fta','reb','ast','to','stl','blk'];
test('quarter and half scopes reconcile exact team and player stats; ties preserved',()=>{
 const q1=periodStats(j,[1]),half=periodStats(j,[1,2]),q3=periodStats(j,[3]),all=periodStats(j,[1,2,3,4]);
 for(const x of [q1,half,q3,all])assert.equal(x.verified,true);
 assert.deepEqual(q1.teams.map(t=>fields.map(k=>t[k])),[[24,10,26,3,10,1,1,10,8,4,5,1],[33,12,22,9,15,0,2,14,8,6,1,4]]);
 assert.deepEqual(half.teams.map(t=>t.points),[41,60]);assert.deepEqual(half.leaders[0].map(p=>p.name),['Bam Adebayo','Giannis Antetokounmpo']);
 assert.deepEqual(q3.teams.map(t=>t.points),[18,33]);assert.deepEqual(q3.leaders[1].map(p=>[p.name,p.points]),[['Neemias Queta',10],['Jayson Tatum',10]]);
 assert.deepEqual(all.teams.map(t=>fields.map(k=>t[k])),[[85,28,82,13,44,16,22,34,19,19,8,3],[131,49,94,21,47,12,17,54,29,16,9,8]]);
});
test('partial periods never render falsely verified stats, duplicate play IDs ignored',()=>{
 const x=structuredClone(j);x.plays=x.plays.filter(p=>p.period?.number===1&&!p.scoringPlay);assert.equal(periodStats(x,[1]).verified,false);assert.ok(periodStats(x,[1]).rows.every(r=>r.values.every(v=>v==='—')));
 const d=structuredClone(j);d.plays.push(d.plays.find(p=>p.scoringPlay));assert.deepEqual(periodStats(d,[1,2,3,4]).teams,periodStats(j,[1,2,3,4]).teams);
});
test('recaps only during verified end period, not after period resumes or game final',()=>{
 const x=structuredClone(j),c=x.header.competitions[0];c.status={type:{state:'in',name:'STATUS_IN_PROGRESS'},period:1,displayClock:'0:00'};x.plays=x.plays.filter(p=>p.period?.number===1);assert.deepEqual(breakScope(x)?.periods,[1]);
 c.status.period=2;c.status.displayClock='12:00';assert.equal(breakScope(x),null);
 c.status={type:{state:'in',name:'STATUS_HALFTIME'},period:2};assert.deepEqual(breakScope(x)?.periods,[1,2]);assert.equal(breakScope(j),null);
});
test('actual pregame: real season leaders, five-game weighted profiles, no current score',async()=>{
 const m=await cinematicGame(pre,{fetchSummary:async id=>recent[id]});assert.equal(m.phase,'pre');assert.deepEqual(m.teams.map(t=>t.record),['15-17','23-8']);assert.deepEqual(m.teams.map(t=>t.leader.name),['Donovan Mitchell','Jayson Tatum']);assert.deepEqual(m.teams.map(t=>Number(t.leader.ppg)),[25.3,27.8]);assert.deepEqual(m.teams.map(t=>t.profile.sample),[5,5]);assert.deepEqual(m.teams.map(t=>Number(t.profile.offRating.toFixed(1))),[117.7,117]);assert.deepEqual(m.teams.map(t=>Number(t.profile.defRating.toFixed(1))),[110.8,103.4]);assert.deepEqual(m.teams.map(t=>t.profile.points),[116.6,123.8]);assert.deepEqual(m.teams.map(t=>t.profile.allowed),[109.8,109.4]);assert.ok(m.teams.every(t=>t.score==='—'&&t.supports.length===3));
 const a=recentEntries(pre,m.teams[0]);let incomplete=recentProfile(a,new Map(Object.entries(recent).filter(([id])=>id!==a[0].id)),m.teams[0].id);assert.equal(incomplete.sample,4);assert.equal(incomplete.points,undefined);
});
test('actual final game story and timeline use real clock, final score and confirmed players',async()=>{
 const m=await cinematicGame(j);assert.equal(m.phase,'post');assert.deepEqual(m.teams.map(t=>t.gamePlayers[0].name),['Giannis Antetokounmpo','Jayson Tatum']);assert.deepEqual(m.teams.map(t=>t.story.bench),[44,50]);assert.ok(m.teams.every(t=>t.story.moments.length===4&&t.story.decisions.length>0));assert.equal(m.margin.at(-1).margin,46);assert.ok(m.margin.every(p=>p.index>=0&&p.index<=2880));assert.ok(m.win.every(p=>p.chance>=0&&p.chance<=100&&p.index<=2880));
});
test('all 30 coach identities verified; restricted photos never published',()=>{const coaches=read('coach-headshots.json');assert.deepEqual(Object.keys(coaches).sort(),CODES.slice().sort());assert.ok(Object.values(coaches).every(c=>c.name&&c.verifiedAsOf==='2026-12-28'&&c.identitySource.startsWith('https://www.nba.com/')&&c.photoPath===null&&c.publicRedistributionPermitted===false));});
test('locked pregame insights and exact four postgame story cards are data-derived',async()=>{
 const m=await cinematicGame(pre,{fetchSummary:async id=>recent[id]});
 assert.deepEqual(m.teams.map(t=>t.profile.reboundMargin),[0,11.2]);
 assert.deepEqual(m.teams.map(t=>[t.profile.twoPPG,t.profile.threePPG,t.profile.ftPPG,t.profile.astTotal,t.profile.fgTotal]),[[52,45.6,19,143,206],[50,55.2,18.6,138,217]]);
 assert.deepEqual(m.teams.map(t=>t.profile.turnoverMargin),[2.4,1.2]);
 const x=await cinematicGame(j);assert.deepEqual(x.teams.map(t=>t.story.moments.map(p=>[p.label,p.score,p.tag])),[[['Q1 6:46','7–14','FIRST TIMEOUT'],['HALFTIME','41–60','TRAIL BY 19'],['Q3 7:53','41–73','17–0 BOS RUN'],['FINAL','85–131','LOSS BY 46']],[['Q1 END','33–24','9 MADE THREES'],['HALFTIME','60–41','LEAD BY 19'],['Q3 7:53','73–41','17–0 BOS RUN'],['FINAL','131–85','WIN BY 46']]]);
 assert.deepEqual(x.teams.map(t=>t.story.decisions.at(-1).count),[3,2]);
});
