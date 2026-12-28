import fs from 'node:fs';import {inspectCbbMoments} from './cbb-takeover-model.mjs';import {athletes} from './cinematic-model.mjs';import {competition,orderedPlays} from './cbb-model.mjs';
const path=new URL('../../fixtures/',import.meta.url);
const read=id=>JSON.parse(fs.readFileSync(new URL(id+'.json',path)));
function teams(j){return ['away','home'].map(side=>{const t=competition(j,j.header.id).competitors.find(t=>t.homeAway===side);return {...t.team,side,id:String(t.team.id),score:Number(t.score),logo:t.team.logos?.[0]?.href||t.team.logo,linescores:(t.linescores||[]).map(x=>Number(x.displayValue??x.value))}})}
function phase(j,kind,period,score){
 const t=teams(j),s=score?{away:score[0],home:score[1]}:kind==='intro'?{}:{away:t[0].score,home:t[1].score},winner=kind==='final'?t.find(x=>x.score===Math.max(...t.map(x=>x.score))):null;return {id:j.header.id+'-'+kind,kind,phase:true,period,teams:t,scores:s,team:winner,scheduled:Date.parse(competition(j,j.header.id).date),venue:j.gameInfo?.venue?.fullName||'',tie:false};
}
const final=read('401909745'),pre=read('401922769'),out={intro:phase(pre,'intro',1),halftime:phase(final,'half',1,[30,28]),secondHalf:phase(final,'start',2,[30,28]),final:phase(final,'final',2)};
for(const [id,kind,slug] of [['401909745','late-go-ahead','goAhead'],['401909745','game-winner','gameWinner'],['401919786','late-tie','tie'],['401909746','player-milestone','forty'],['401909777','unanswered-run','run'],['401921717','buzzer-beater','buzzer']]){
 const j=read(id),r=inspectCbbMoments(j,id),m=r.moments.find(x=>x.kind===kind);if(!m)throw Error('Recorded moment missing '+id+' '+kind);
 const ts=teams(j),p=orderedPlays(j).find(x=>String(x.id)===m.playId),a=athletes(j).get(m.playerId),t=ts.find(x=>x.id===m.teamId),map={'late-go-ahead':'lateGoAhead','game-winner':'gameWinner','player-milestone':'points','unanswered-run':'run','buzzer-beater':'buzzerBeater'};
 out[slug]={id:m.key,kind:map[kind],number:m.level,phase:false,period:m.period,clockText:p?.clock?.displayValue,teams:ts,team:t,actor:a?{name:a.name,face:a.photo}:null,description:p?.text,scores:{away:m.score[0],home:m.score[1]}};
}
fs.writeFileSync(new URL('./cbb-takeover-examples.json',import.meta.url),JSON.stringify(out,null,2));console.log(Object.keys(out));
