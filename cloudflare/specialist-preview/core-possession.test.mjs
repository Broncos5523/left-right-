import {test} from 'node:test';
import assert from 'node:assert/strict';
import {confirmPossession} from './core-possession.mjs';
const event='401873109',pid=event+'4241';
function fixture({type='Pass Interception Return',result='INT',text='Pass intercepted',end='2',next='2',extra=[]}={}){
 return {header:{id:event,competitions:[{competitors:[{team:{id:'1'}},{team:{id:'2'}}]}]},
 drives:{previous:[{id:'one',team:{id:'1'},result,plays:[{id:pid,type:{text:type},text,end:{team:{id:end}}},...extra]}],
 current:{id:'two',team:{id:next},plays:[]}}};
}
test('explicit terminal interception and possession evidence match',()=>{
 assert.deepEqual(confirmPossession(fixture(),event,pid),{id:pid,kind:'interception',offense:'1',defense:'2',evidence:'end-and-next-drive',verifiedForDisplay:false});
 assert.equal(confirmPossession(fixture({end:''}),event,pid).evidence,'next-drive');
});
test('reversed, nonterminal, ambiguous and contradictory turnovers stay blocked',()=>{
 for(const d of [fixture({text:'Interception overturned'}),fixture({extra:[{id:event+'4299',type:{text:'Rush'}}]}),fixture({end:'',next:''}),fixture({end:'1'}),fixture({next:'1'}),fixture({result:'Punt'})])assert.equal(confirmPossession(d,event,pid),null);
 assert.equal(confirmPossession(fixture(),event,'4019999991'),null);
});
test('fumble requires recovery type and documented possession change',()=>{
 assert.equal(confirmPossession(fixture({type:'Fumble Recovery (Opponent)',result:'FUMBLE',text:'Fumble recovered by defense'}),event,pid).kind,'fumble');
 assert.equal(confirmPossession(fixture({type:'Fumble',result:'FUMBLE'}),event,pid),null);
});
