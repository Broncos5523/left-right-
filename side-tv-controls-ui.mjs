// Mount inside Control > TV Controls; no independent heartbeat gating or service.
export function mountSideTVControls(host){
 const title=document.createElement('h3');title.textContent='Side 65″ Onn TV';
 const grid=document.createElement('div');grid.className='ccDeviceGrid';
 const status=document.createElement('p');status.setAttribute('role','status');status.setAttribute('aria-live','polite');status.textContent='Choose a side TV command.';host.append(title,grid,status);
 let busy=false;
 for(const [label,key] of [['TV On','PowerOn'],['TV Off','PowerOff'],['Roku · HDMI 1','InputHdmi1'],['PS5 · HDMI 2','InputHdmi2'],['Check TV status','Status']]){
  const button=document.createElement('button');button.type='button';button.textContent=label;grid.append(button);
  button.onclick=async()=>{
   if(busy)return;busy=true;for(const item of grid.children)item.disabled=true;
   try{
    status.textContent='Connecting to side TV…';
    const client=await import('./hardware-device-client.mjs?v=side-tv-home-1');
    const result=await client.waitForReceipt(await client.request('side-65',key),45000);
    if(result.status!=='accepted')throw Error(result.message||'Side TV command was rejected');
    status.textContent=result.message||(result.verified?'Side TV verified · '+[result.power,result.input].filter(Boolean).join(' · '):'Command acknowledged; check the side TV.');
   }catch(error){status.textContent=error.message||'Side TV control unavailable.'}
   finally{busy=false;for(const item of grid.children)item.disabled=false}
  };
 }
}
