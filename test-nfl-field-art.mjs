import assert from 'node:assert/strict';
import {fieldCatalog} from './nfl-field-catalog.mjs';
import {fieldFor,viewFor,mapYard,reportedMarkers} from './nfl-field-art.mjs';
import {fieldSpot,driveDetails} from './nfl-field-model-r3.mjs';
assert.equal(Object.keys(fieldCatalog).length,32);
for(const [team,f] of Object.entries(fieldCatalog)){
 const v=viewFor(f);assert.ok(v,team);assert.equal(fieldFor({abbr:team}),f);
 for(let y=0;y<=100;y+=5)assert.equal(mapYard(v,y),v.anchors[y/5]);
 assert.ok(v.top>=0&&v.bottom<=650&&v.anchors[0]>=0&&v.anchors[20]<=1530);
 assert.ok(mapYard(v,35)<mapYard(v,45));
 assert.equal(mapYard(v,null),null);assert.equal(mapYard(v,101),null);
}
assert.equal(fieldFor({abbr:'WSH'}),fieldCatalog.WAS);assert.equal(fieldFor({abbr:'DEN'},'CFB'),null);assert.equal(fieldFor({abbr:'BOGUS'}),null);
const v=viewFor(fieldCatalog.DEN),teams=[{id:'1',abbr:'NE'},{id:'2',abbr:'DEN'}];
const ballSpot=fieldSpot('NE 35',teams), drive=driveDetails({possession:'1',possessionText:'NE 35',distance:10},{},teams);
assert.equal(ballSpot.fromAwayEnd,35);assert.equal(drive.target,45);
assert.deepEqual(reportedMarkers({phase:'in',ballSpot,drive},v),{los:mapYard(v,35),first:mapYard(v,45)});
assert.deepEqual(reportedMarkers({phase:'in',ballSpot,drive:{side:-1,target:45}},v),{los:mapYard(v,35),first:null});
assert.deepEqual(reportedMarkers({phase:'in',ballSpot:null,drive},v),{los:null,first:null});
assert.deepEqual(reportedMarkers({phase:'post',ballSpot,drive},v),{los:null,first:null});
assert.deepEqual(reportedMarkers({phase:'in',halftime:{},ballSpot,drive},v),{los:null,first:null});
const homeSpot=fieldSpot('DEN 35',teams),homeDrive=driveDetails({possession:'2',possessionText:'DEN 35',distance:10},{},teams);
assert.equal(homeSpot.fromAwayEnd,65);assert.equal(homeDrive.target,55);
assert.deepEqual(reportedMarkers({phase:'in',ballSpot:homeSpot,drive:homeDrive},v),{los:mapYard(v,65),first:mapYard(v,55)});
console.log('NFL field: 32 valid team mappings, 672 anchors, two directions, unknown data and halftime/final guards passed');
