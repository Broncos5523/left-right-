// Compare exact play IDs across ESPN Core and Summary without changing display state.
import {candidate} from './core-shadow.mjs';
import {confirmPossession} from './core-possession.mjs';
const id=x=>String(x??'');
const int=x=>x===null||x===undefined||x===''?null:Number.isSafeInteger(Number(x))&&Number(x)>=0?Number(x):null;
const normalized=x=>String(x??'').trim().toLowerCase().replace(/\s+/g,' ');
const score=p=>[int(p?.period?.number),int(p?.homeScore),int(p?.awayScore),int(p?.scoreValue)];
export function summaryIndex(summary,event){
 if(id(summary?.header?.id)!==id(event))throw Error('Summary game mismatch');
 const map=new Map();
 const put=p=>{
  const key=id(p?.id);
  if(/^\d+$/.test(key)&&key.startsWith(event))map.set(key,{...map.get(key),...p});
 };
 // Football summaries often store plays inside drives rather than a top-level list.
 for(const drive of [...(summary.drives?.previous||[]),...(summary.drives?.current?[summary.drives.current]:[])])
  for(const p of drive?.plays||[])put(p);
 for(const p of summary.plays||[])put(p);
 for(const p of summary.scoringPlays||[])if(/^\d+$/.test(id(p.id))&&id(p.id).startsWith(event))map.set(id(p.id),{...map.get(id(p.id)),...p,scoringPlay:true});
 return map;
}
export function compareCandidate(league,event,c,index,summary=null){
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
  // The exact Core play must agree with the official Summary drive and possession.
  const possession=summary&&confirmPossession(summary,event,c.id);
  if(!possession)return {status:'needs-possession-confirmation'};
  return {status:'matched',kind:c.kind,id:c.id,possession,verifiedForDisplay:false};
 }
 return {status:'matched',kind:c.kind,id:c.id,verifiedForDisplay:false};
}
export class ConfirmationLedger{
 constructor({ttl=90000,limit=256}={}){this.ttl=ttl;this.limit=limit;this.game='';this.pending=new Map();this.done=new Set();this.summarySeen=new Map();this.ready=false;}
 observe(sample,summary,now=Date.now(),{coreAt=now,summaryAt=now}={}){
  const {league,event}=sample,game=league+':'+event,index=summaryIndex(summary,event);
  if(!Number.isFinite(coreAt)||!Number.isFinite(summaryAt)||coreAt>now||summaryAt>now)throw Error('Invalid observation times');
  if(game!==this.game){this.game=game;this.pending.clear();this.done.clear();this.summarySeen.clear();this.ready=false;}
  if(!this.ready){
   for(const c of sample.candidates)this.done.add(c.id);
   for(const key of index.keys())this.done.add(key);
   this.ready=true;return {baseline:true,matched:[],conflicts:[]};
  }
  for(const key of index.keys())if(!this.done.has(key)&&!this.summarySeen.has(key))this.summarySeen.set(key,summaryAt);
  for(const c of sample.candidates)if(!this.done.has(c.id)&&!this.pending.has(c.id))this.pending.set(c.id,{c,at:coreAt});
  const matched=[],conflicts=[];
  for(const [key,p] of this.pending){
   if(now-p.at>this.ttl){this.pending.delete(key);this.done.add(key);this.summarySeen.delete(key);continue;}
   const result=compareCandidate(league,event,p.c,index,summary);
   if(result.status==='matched'){
    const at=this.summarySeen.get(key);
    if(Number.isFinite(at))matched.push({...result,coreObservedAt:p.at,summaryObservedAt:at,observedLeadMs:at-p.at});
   }else if(result.status==='conflict'||result.status==='invalid')conflicts.push({id:key,status:result.status});
   else continue;
   this.pending.delete(key);this.done.add(key);this.summarySeen.delete(key);
  }
  while(this.pending.size>this.limit){const key=this.pending.keys().next().value;this.pending.delete(key);this.done.add(key);this.summarySeen.delete(key);}
  for(const [key,at] of this.summarySeen)if(now-at>this.ttl){this.summarySeen.delete(key);this.done.add(key);this.pending.delete(key);}
  while(this.summarySeen.size>this.limit){const key=this.summarySeen.keys().next().value;this.summarySeen.delete(key);this.done.add(key);this.pending.delete(key);}
  return {baseline:false,matched,conflicts};
 }
 outage(){for(const key of this.pending.keys())this.done.add(key);for(const key of this.summarySeen.keys())this.done.add(key);this.pending.clear();this.summarySeen.clear();this.ready=false;}
}
