import test from 'node:test';
import assert from 'node:assert/strict';
import {createHardwareScheduler} from '../hardware-scheduler.mjs';
test('device and scene operations never overlap, even after errors',async()=>{
 const schedule=createHardwareScheduler(),events=[];
 let release;const gate=new Promise(resolve=>release=resolve);
 const first=schedule(async()=>{events.push('scene start');await gate;events.push('scene end');throw Error('fixture failure')});
 const second=schedule(async()=>{events.push('device start');return 'ok'});
 const failed=assert.rejects(first,/fixture failure/);
 await Promise.resolve();assert.deepEqual(events,['scene start']);release();await failed;assert.equal(await second,'ok');
 assert.deepEqual(events,['scene start','scene end','device start']);
});
