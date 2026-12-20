// Runs the isolated side-TV portion of the PS5 scene on the existing Termux host.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const files={
  "hardware-side-tv-control.mjs": "a3ee5763cf8449709f0efa920e878366c104ead200b9ad488ce0f913cbfe9860",
  "hardware-side-tv-transport.mjs": "740af6dd272501e57659f0c5e58917d43c5ddf74c39b11bd6e43a8fd0a5904b3"
};
const ref=process.argv[2];if(!/^[a-f0-9]{40}$/.test(ref||''))throw Error('Pinned repository version required');
const directory=join(homedir(),'mcsb-companion-v2');await readFile(join(directory,'.env.local'));
for(const [file,hash] of Object.entries(files)){
 const response=await fetch('https://raw.githubusercontent.com/Broncos5523/left-right-/'+ref+'/'+file,{signal:AbortSignal.timeout(45000)});
 if(!response.ok)throw Error('TV module download failed');const text=await response.text();
 if(createHash('sha256').update(text).digest('hex')!==hash)throw Error('TV module integrity check failed');
 await writeFile(join(directory,file),text,{mode:0o600});
}
const {createSideTVTransport}=await import(pathToFileURL(join(directory,'hardware-side-tv-transport.mjs')));
const {executeSideTVControl,executePlayStationTVScene}=await import(pathToFileURL(join(directory,'hardware-side-tv-control.mjs')));
const call=await createSideTVTransport();
try{
 const result=await executePlayStationTVScene({tv:async key=>{console.log('Checking:',key);const value=await executeSideTVControl(key,{call});console.log('Side TV:',key,'verified');return value}});
 console.log(result.message);
}catch(error){
 console.log('Scene incomplete:',error.message);
 try{
  const current=(await call('GET','/menu_native/dynamic/tv_settings/devices/current_input')).ITEMS?.[0];
  console.log('Current input:',JSON.stringify({value:current?.VALUE,enabled:current?.ENABLED,hash:current?.HASHVAL}));
 }catch(problem){console.log('Input lookup:',problem.message)}
 for(const path of ['/menu_native/dynamic/tv_settings/devices/name_input','/menu_native/dynamic/tv_settings/devices']){
  try{
   const value=await call('GET',path);
   const relevant=(value.ITEMS||[]).filter(v=>path.endsWith('name_input')||/input/i.test(v.CNAME||v.NAME||''));
   console.log(path.endsWith('name_input')?'Input list:':'Input settings:',JSON.stringify(relevant.slice(0,10).map(v=>({name:v.NAME,id:v.CNAME,enabled:v.ENABLED,value:typeof v.VALUE==='string'?v.VALUE:typeof v.VALUE?.NAME==='string'?v.VALUE.NAME:undefined})).filter(v=>Object.values(v).some(x=>x!==undefined))));
  }catch(problem){console.log('Input metadata:',problem.message)}
 }
 process.exitCode=1;
}
