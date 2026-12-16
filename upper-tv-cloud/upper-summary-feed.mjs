// Same-origin, read-only basketball data; never fabricate or mix games.
export async function upperSummary(league,event,{signal}={}){
 const id=String(event),l=String(league).toLowerCase();
 if(!['nba','cbb','wnba'].includes(l)||!/^\d{5,15}$/.test(id))throw Error('Invalid game assignment');
 const r=await fetch('./summary/'+l+'/'+id,{signal,cache:'no-store'});
 if(!r.ok)throw Error('HTTP '+r.status);
 const d=await r.json();
 if(String(d?.header?.id)!==id||!Array.isArray(d?.header?.competitions)||!d.header.competitions.length)throw Error('Invalid summary for selected game');
 return d;
}
