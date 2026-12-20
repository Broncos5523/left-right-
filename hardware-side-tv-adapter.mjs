import {createSideTVTransport} from './hardware-side-tv-transport.mjs';
import {executeSideTVControl,sideTVKeys} from './hardware-side-tv-control.mjs';
export async function executeSideTVCommand(key,{enabled=false,transportFactory=createSideTVTransport}={}){
 if(!enabled)throw Error('Side TV control is not enabled on the companion');
 if(!sideTVKeys.includes(key))throw Error('Unsupported side TV command');
 return executeSideTVControl(key,{call:await transportFactory()});
}
