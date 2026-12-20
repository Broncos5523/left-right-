// Runs the isolated side-TV portion of the PS5 scene on the existing Termux host.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const files={
  "hardware-side-tv-control.mjs": "fc1b22a6c29ff16e941a6ee741400bfe6fae9d7ba92674ecb4b819af10b674fc",
  "hardware-side-tv-transport.mjs": "ea2210907caf0bd0b1def88147e10b067519bb38352190fa94b45be2fb7c6319"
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
const result=await executePlayStationTVScene({tv:async key=>{const value=await executeSideTVControl(key,{call});console.log('Side TV:',key,'verified');return value}});
console.log(result.message);
