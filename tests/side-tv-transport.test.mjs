import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createSideTVTransport} from '../hardware-side-tv-transport.mjs';
test('TV failure identifies route and result while withholding response secrets',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'side-tv-'));const pairingFile=join(directory,'pair.json');
 try{
  await writeFile(pairingFile,JSON.stringify({ITEM:{AUTH_TOKEN:'private-credential'}}));
  const requestFactory=(options,callback)=>{assert.equal(options.hostname,'192.168.4.40');const req=new EventEmitter();req.end=()=>{const res=new EventEmitter();res.statusCode=200;res.setEncoding=()=>{};callback(res);res.emit('data',JSON.stringify({STATUS:{RESULT:'HASHVAL_ERROR'},ITEM:{AUTH_TOKEN:'private-credential'}}));res.emit('end')};return req};
  const call=await createSideTVTransport({pairingFile,requestFactory});
  await assert.rejects(call('GET','/menu_native/dynamic/tv_settings/devices/current_input'),error=>error.message.includes('HASHVAL_ERROR')&&error.message.includes('current_input')&&!error.message.includes('private-credential'));
  await assert.rejects(call('GET','/pairing/pair'),/Unsupported/);
 }finally{await rm(directory,{recursive:true,force:true})}
});
