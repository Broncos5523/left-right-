// On-demand, isolated per-game shadow service. No writes to room feed or TV state.
import {sampleCore,CorePlayCache} from './core-shadow.mjs';
import {ConfirmationLedger} from './core-confirm.mjs';
import {BasketShadowLedger} from './core-score-gate.mjs';
const SPORTS={nba:'basketball',nfl:'football'};
export class CoreRoomShadow {
 constructor({read,clock=()=>Date.now()}){
  this.read=read;this.clock=clock;this.game='';this.until=0;this.inflight=null;this.packet=null;this.failureCode='unknown';
  this.cache=new CorePlayCache({clock});this.ledger=new ConfirmationLedger();this.baskets=new BasketShadowLedger();
 }
 async get(league,event){
  if(!Object.hasOwn(SPORTS,league)||!/^\d{5,15}$/.test(event))throw Error('Invalid shadow game');
  const game=league+':'+event;
  if(this.game&&this.game!==game)throw Error('Shadow game mismatch');
  this.game=game;
  if(this.inflight)return this.inflight;
  if(this.clock()<this.until){if(!this.packet)throw Object.assign(Error('Shadow cooling down'),{shadowCode:this.failureCode});return this.packet;}
  this.inflight=this.poll(league,event).finally(()=>{this.inflight=null});
  return this.inflight;
 }
 async poll(league,event){
  try{
   const timed=async (stage,fn)=>{try{const data=await fn();return {data,at:this.clock()};}catch(e){const msg=String(e?.message||'');const http=/^Upstream HTTP (\d{3})$/.exec(msg);const reason=http?'http_'+http[1]:msg==='Upstream non-JSON response'?'non_json':msg==='Source too large'?'size_limit':/abort|timeout/i.test(msg)?'timeout':/No verified Core plays/.test(msg)?'no_plays':/identity mismatch/.test(msg)?'identity':'request_failed';throw Object.assign(Error(msg),{shadowCode:stage+'_'+reason});}};
   const url='https://site.api.espn.com/apis/site/v2/sports/'+SPORTS[league]+'/'+league+'/summary?event='+event;
   const scoreboardUrl='https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard';
   const [core,summary,board]=await Promise.all([timed('core',()=>sampleCore(league,event,this.read,{limit:8,cache:this.cache})),timed('summary',()=>this.read(url)),league==='nba'?timed('scoreboard',()=>this.read(scoreboardUrl)).catch(()=>null):null]);
   const comp=summary.data?.header?.competitions?.[0],state=comp?.status?.type?.state;
   if(String(summary.data?.header?.id)!==event||!['pre','in','post'].includes(state)||comp?.competitors?.length!==2)throw Error('Invalid shadow summary');
   const now=this.clock();
   const result=this.ledger.observe(core.data,summary.data,now,{coreAt:core.at,summaryAt:summary.at});
   let scoreboardCorroborated=[];
   if(league==='nba'&&board&&state==='in'){
    try{scoreboardCorroborated=this.baskets.observe(event,core.data.plays,board.data,now,{coreAt:core.at,scoreboardAt:board.at});}
    catch{this.baskets.reset();}
   }else this.baskets.reset();
   this.packet={ok:true,league,event,state,observedAt:now,baseline:result.baseline,
    scoreboardCorroborated,
    candidates:core.data.candidates.map(c=>({id:c.id,kind:c.kind,providerAt:c.providerAt,verifiedForDisplay:false})),
    matched:result.matched,conflicts:result.conflicts,fastEvents:false};
   this.until=now+(state==='in'?4000:60000);
   return this.packet;
  }catch(error){this.failureCode=error?.shadowCode||'invalid_source';this.packet=null;this.cache.clear();this.ledger.outage();this.baskets.reset();this.until=this.clock()+(/_http_(403|429)$/.test(this.failureCode)?300000:30000);throw error;}
 }
}
