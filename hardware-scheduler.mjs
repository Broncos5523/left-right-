// One local hardware operation at a time across device and scene queues.
export function createHardwareScheduler(){
 let tail=Promise.resolve();
 return function schedule(operation){
  const result=tail.then(operation);
  tail=result.catch(()=>{});
  return result;
 };
}
