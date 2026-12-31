// Assemble a minimal hardware companion package from an explicit file allowlist.
// No credentials, repository history, original server replacement, or auto-start.
import {mkdirSync,copyFileSync,writeFileSync,existsSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=dirname(fileURLToPath(import.meta.url));
const dest=resolve(process.argv[2]||'dist/hardware-companion');
if(existsSync(dest))throw Error('Choose a new package directory; existing files are never overwritten');
const files=[
 'hardware-side-tv-adapter.mjs','hardware-side-tv-control.mjs','hardware-side-tv-transport.mjs',
 'hardware-playstation-publisher.mjs','playstation-snapshot.mjs',
 'hardware-scoped-bridge-start.mjs','hardware-scoped-rules.mjs','hardware-scope-preflight.mjs',
 'hardware-device-listener.mjs','hardware-device-handler.mjs','hardware-device-protocol.mjs',
 'hardware-roku-executor.mjs','hardware-roku-apps.mjs','hardware-local-command-adapter.mjs','hardware-scene-listener.mjs',
 'hardware-scene-executor.mjs','madden-franchise-scene.mjs','hardware-scene-protocol.mjs','hardware-scheduler.mjs',
 'hardware-xbox-power-discovery.mjs','hardware-xbox-network.mjs','hardware-xbox-network-adapter.mjs','hardware-device-rules.fragment.json','hardware-scene-rules.fragment.json',
 'hardware-device-deployment.md','command-center-2-acceptance.md'
];
mkdirSync(dest,{recursive:true});
for(const name of files)copyFileSync(resolve(root,name),resolve(dest,name));
writeFileSync(resolve(dest,'package.json'),JSON.stringify({name:'mcsb-hardware-companion',private:true,type:'module',engines:{node:'>=22'},dependencies:{firebase:'10.14.1'},scripts:{preflight:'node --env-file=.env.local --input-type=module -e "process.env.MANCAVE_PREFLIGHT_ONLY=\'1\'; await import(\'./hardware-scoped-bridge-start.mjs\')"',start:'node --env-file=.env.local hardware-scoped-bridge-start.mjs',discover:'node --env-file=.env.local hardware-xbox-power-discovery.mjs',rules:'node --env-file=.env.local hardware-scoped-rules.mjs'}},null,2)+'\n');
writeFileSync(resolve(dest,'.env.example'),[
 '# Copy to .env.local on the trusted hardware host. Never upload the filled file.',
 'MANCAVE_OWNER_UID=','MANCAVE_BRIDGE_UID=','MANCAVE_BRIDGE_EMAIL=','MANCAVE_BRIDGE_PASSWORD=',
 'MANCAVE_FIREBASE_API_KEY=','MANCAVE_DATABASE_URL=','HARMONY_TOKEN=','HARMONY_IP=','HARMONY_ID=',
 'MANCAVE_ENABLE_LOCAL_HARMONY=0','MANCAVE_ENABLE_LOCAL_SCENES=0','MANCAVE_ENABLE_XBOX_NETWORK=0','MANCAVE_ENABLE_PLAYSTATION=0','MANCAVE_ENABLE_SIDE_TV=0',''
].join('\n'));
writeFileSync(resolve(dest,'.gitignore'),'.env.local\n.env\nnode_modules/\n');
console.log('Prepared '+files.length+' allowlisted files in '+dest);
