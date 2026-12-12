// Compare exact play IDs across ESPN Core and Summary without changing display state.
import {candidate} from './core-shadow.mjs';
const id=x=>String(x??'');
const int=x=>x===null||x===undefined||x===''?null:Number.isSafeInteger(Number(x))&&Number(x)>=0?Number(x):null;
const normalized=x=>String(x??'').trim().toLowerCase().replace(/\s+/g,' ');
const score=p=>[int(p?.period?.number),int(p?.homeScore),int(p?.awayScore),int(p?.scoreValue)];
export function summaryIndex(summary,event){
 if(id(summary?.header?.id)!==id(event))throw Error('Summary game mismatch');
 const map=new Map();
 for(const p of summary.plays||[])if(/^\d+$/.test(id(p.id))&&id(p.id).startsWith(event))map.set(id(p.id),p);
 for(const p of summary.scoringPlays||[])if(/^\d+$/.test(id(p.id))&&id(p.id).startsWith(event))map.set(id(p.id),{...map.get(id(p.id)),...p,scoringPlay:true});
 return map;
}
export function compareCandidate(league,event,c,index){
 if(!c||id(c.id)!==id(c.play?.id))return {status:'invalid'};
 const source=candidate(league,event,c.play);
 if(!source||source.kind!==c.kind)return {status:'invalid'};
 const other=index.get(c.id);
 if(!other)return {status:'waiting'};
 const match=candidate(league,event,other);
 if(!match||match.kind!==c.kind)return {status:'conflict'};
 if(c.kind==='basket'||c.kind==='score'){
  const a=score(c.play),b=score(other);
  if(a.some(v=>v===null)||b.some(v=>v===null)||a[0]===0||a.some((v,i)=>v!==b[i]))return {status:'conflict'};
 }else if(c.kind==='substitution'){
  if(!normalized(c.play.text)||normalized(c.play.text)!==normalized(other.text)||int(c.play.period?.number)===null||int(c.play.period?.number)!==int(other.period?.number)||!c.play.clock?.displayValue||c.play.clock.displayValue!==other.clock?.displayValue)return {status:'conflict'};
 }else{
  // A fumble/interception description alone is not proof of possession change.
  return {status:'needs-possession-confirmation'};
 }
 return {status:'matched',kind:c.kind,id:c.id,verifiedForDisplay:false};
}
export class ConfirmationLedger{
 constructor({ttl=90000,limit=256}={}){this.ttl=ttl;this.limit=limit;this.game='';this.pending=new Map();this.done=new Set();this.ready=false;}
 observe(sample,summary,now=Date.now()){
  const {league,event}=sample,game=league+':'+event,index=summaryIndex(summary,event);
  if(game!==this.game){this.game=game;this.pending.clear();this.done.clear();this.ready=false;}
  if(!this.ready){for(const c of sample.candidates)this.done.add(c.id);this.ready=true;return {baseline:true,matched:[],conflicts:[]};}
  for(const c of sample.candidates)if(!this.done.has(c.id)&&!this.pending.has(c.id))this.pending.set(c.id,{c,at:now});
  const matched=[],conflicts=[];
  for(const [key,p] of this.pending){
   if(now-p.at>this.ttl){this.pending.delete(key);this.done.add(key);continue;}
   const result=compareCandidate(league,event,p.c,index);
   if(result.status==='matched'){matched.push({...result,coreObservedAt:p.at,summaryObservedAt:now,observedLeadMs:now-p.at});}
   else if(result.status==='conflict'||result.status==='invalid')conflicts.push({id:key,status:result.status});
   else if(now-p.at<=this.ttl)continue;
   this.pending.delete(key);this.done.add(key);
  }
  while(this.pending.size>this.limit){const key=this.pending.keys().next().value;this.pending.delete(key);this.done.add(key);}
  // Per-game identities stay suppressed; no repeat after an outage.
  return {baseline:false,matched,conflicts};
 }
 outage(){for(const key of this.pending.keys())this.done.add(key);this.pending.clear();this.ready=false;}
}
