// Invoke the verified local Xbox Network utility, never Harmony or a shell.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
const exec=promisify(execFile);
const script=fileURLToPath(new URL('./hardware-xbox-network.mjs',import.meta.url));
export async function executeXboxPower(key,{enabled=false,runner=exec}={}){
 if(!enabled)throw Error('Xbox Network power is not enabled');
 if(!['PowerOn','PowerOff'].includes(key))throw Error('Unsupported Xbox power command');
 let output;
 try{output=await runner(process.execPath,[script,key==='PowerOn'?'on':'off'],{timeout:90000,maxBuffer:16384,windowsHide:true});}
 catch{throw Error('Xbox Network command failed or timed out; inspect console before retrying')}
 let result;
 try{result=JSON.parse(output.stdout.trim())}catch{throw Error('Invalid Xbox Network acknowledgment; inspect console')}
 if(result?.status!=='accepted'||result.verified!==false)throw Error('Xbox Network did not acknowledge command');
 return {status:'accepted',verified:false,message:'Xbox Network acknowledged '+key+'; check console power'};
}
