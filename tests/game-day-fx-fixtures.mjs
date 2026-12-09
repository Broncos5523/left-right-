export function football({score=0,plays=[],state='in',abbr='DEN',league='nfl',event='401999001'}={}){
 const receiver={id:'3116406',displayName:'Courtland Sutton',shortName:'C. Sutton',jersey:'14',headshot:{href:'https://a.espncdn.com/i/headshots/nfl/players/full/3116406.png'}};
 const passer={id:'4426338',displayName:'Bo Nix',jersey:'10'};
 const team={id:'7',abbreviation:abbr,displayName:league==='cfb'?'Arizona Wildcats':abbr+' Fixture Team',location:league==='cfb'?'Arizona':abbr,name:league==='cfb'?'Wildcats':'Fixture Team',color:'FB4F14',alternateColor:'002244'};
 const scoring=plays.map((id,index)=>({id:String(id),team:{id:'7'},scoreValue:6,scoringPlay:true,type:{text:'Passing Touchdown'},text:'Courtland Sutton 12 Yd pass from Bo Nix',participants:[{type:'passer',athlete:passer},{type:'receiver',athlete:receiver}]}));
 return {header:{id:event,competitions:[{status:{type:{state}},competitors:[{homeAway:'home',team,score:String(score)},{homeAway:'away',team:{id:'13',abbreviation:abbr==='LV'?'DEN':'LV'},score:'0'}]}]},scoringPlays:scoring,drives:{current:{plays:scoring}},boxscore:{players:[{team,statistics:[{athletes:[{athlete:passer},{athlete:receiver}]}]}]}};
}
export function hockey({score=0,plays=[],state='in',abbr='BOS',event='401999002'}={}){
 const team={id:'1',abbreviation:abbr},athlete={id:'3041969',displayName:'David Pastrnak',shortName:'D. Pastrnak',jersey:'88',headshot:{href:'https://a.espncdn.com/i/headshots/nhl/players/full/3041969.png'}};
 const scoring=plays.map(id=>({id:String(id),team:{id:'1'},type:{text:'Goal',abbreviation:'goal'},scoringPlay:true,text:'David Pastrnak scores wrist shot goal',period:{number:1},clock:{displayValue:'12:34'},participants:[{type:'scorer',athlete}]}));
 return {header:{id:event,competitions:[{status:{type:{state}},competitors:[{homeAway:'home',team,score:String(score)},{homeAway:'away',team:{id:'2',abbreviation:abbr==='NYR'?'BOS':'NYR'},score:'0'}]}]},scoringPlays:scoring,plays:scoring,boxscore:{players:[{team,statistics:[{athletes:[{athlete}]}]}]}};
}
