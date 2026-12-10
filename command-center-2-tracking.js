'use strict';
(function(){
  const sourceDeep=ccDeep,sourceMLB=ccMLBTrack,sourceNHL=ccNHLTrack;
  let model=null,modelLoading=false,pitcher='all';
  const pct=x=>x===null?'—':(x*100).toFixed(1)+'%';
  const fmt=v=>v==null||String(v).trim()===''?'—':Number.isFinite(Number(v))?Number(v).toFixed(2):String(v);
  ccDeep=function(g,d){return sourceDeep(g,d)+(g.league==='NFL'?'<section class="panel"><h3>Next Gen Stats</h3><p class="sub">Released weekly and season tracking summaries. These are separate from this game’s live box score.</p><button data-nextgen>View published tracking metrics</button></section>':'')};
  async function nextgen(){const g=detail?.g,d=summaryCache.get(g?.id),year=Number(d?.header?.season?.year);if(g?.league!=='NFL'||!Number.isInteger(year)){modal('<h2>Next Gen Stats</h2><p>Provider season identity is unavailable for this game.</p>');return}
    modal('<h2>Next Gen Stats</h2><p>Loading released measurements…</p>');
    try{const [m,x]=await Promise.all([json('./historical-data/nextgen/manifest.json'),json('./historical-data/nextgen/'+year+'.json')]);if(x.season!==year)throw Error('Season mismatch');const normalize=a=>({WSH:'WAS',LAR:'LA',STL:'LA',OAK:'LV',SD:'LAC',JAC:'JAX'}[a]||a),teams=[g.away.abbr,g.home.abbr].map(normalize),fields={passing:['avg_time_to_throw','avg_completed_air_yards','avg_intended_air_yards','expected_completion_percentage','completion_percentage_above_expectation','aggressiveness','max_completed_air_distance'],rushing:['efficiency','percent_attempts_gte_eight_defenders','avg_time_to_los','rush_yards_over_expected','rush_yards_over_expected_per_att'],receiving:['avg_cushion','avg_separation','avg_intended_air_yards','percent_share_of_intended_air_yards','avg_yac','avg_expected_yac','avg_yac_above_expectation']};
      modal('<h2>'+year+' Next Gen Stats</h2><p class="sub">Published season aggregates (week 0), regular season. Retrieved '+E(m.retrievedAt)+'. Release timestamp: '+E(typeof m.upstreamTimestamp==='object'?JSON.stringify(m.upstreamTimestamp):m.upstreamTimestamp)+'. This is not live tracking for the selected game.</p>'+Object.entries(fields).map(([kind,keys])=>{const rows=arr(x.tables[kind]).filter(r=>Number(r.week)===0&&r.season_type==='REG'&&teams.includes(normalize(r.team_abbr)));return '<h3>'+E(kind.toUpperCase())+'</h3>'+(rows.length?ccDataTable(['Player','Team',...keys.map(k=>k.replaceAll('_',' '))],rows.map(r=>[r.player_display_name,r.team_abbr,...keys.map(k=>fmt(r[k]))])):'<p class="sub">No released season rows for these teams.</p>')}).join('')+'<p class="sub">NFL Next Gen Stats via <a href="'+E(m.sourceUrl)+'" target="_blank" rel="noopener">nflverse</a>, CC BY 4.0. Missing fields remain unavailable. Distances and separation use upstream yards; time uses seconds; percentage fields retain provider percentage units.</p>');
    }catch{modal('<h2>Next Gen Stats</h2><p>No verified published tracking snapshot is available for this season.</p>')}
  }
  ccNHLTrack=function(bundle){if(!model&&!modelLoading){modelLoading=true;json('./nhl-preview-xg-model.json').then(d=>{if(d.version===1&&d.testShots>=60000&&d.logLoss<d.baselineLogLoss)model=d;if(view==='detail')render()}).catch(()=>{}).finally(()=>modelLoading=false)}
    let out=sourceNHL(bundle);if(!model)return out;
    const events=new Map(arr(bundle.play.plays).filter(e=>e.eventId!=null).map(e=>[String(e.eventId),e]));const v=MCSBMetrics.hockey(bundle),sums=[0,0],complete=[true,true],sog=[0,0];
    for(const shot of v.shots){if(['goal','shot-on-goal'].includes(shot.event))sog[shot.side]++;if(shot.event==='blocked-shot')continue;
      const raw=events.get(String(shot.eventId)),code=String(raw?.situationCode||'');
      if(shot.x===null||shot.y===null||!/^[01][3-6][3-6][01]$/.test(code)){complete[shot.side]=false;continue}
      const empty=code[shot.side===0?3:0]==='0',dx=89-Math.abs(shot.x),dy=Math.abs(shot.y),distance=Math.min(12,Math.floor(Math.hypot(dx,dy)/8)),angle=Math.min(6,Math.floor(Math.atan2(dy,dx)*180/Math.PI/15)),p=model.probabilities?.[[empty?1:0,distance,angle].join(',')];
      if(!Number.isFinite(p)||p<=0||p>=1){complete[shot.side]=false;continue}sums[shot.side]+=p;
    }
    const actual=[bundle.play.awayTeam?.sog,bundle.play.homeTeam?.sog],values=sums.map((s,i)=>complete[i]&&sog[i]===actual[i]&&v.shots.some(x=>x.side===i)?s.toFixed(2):'—');
    return '<section class="panel"><h3>Expected goals · spatial estimate</h3>'+ccDataTable([bundle.play.awayTeam?.abbrev||'Away',bundle.play.homeTeam?.abbrev||'Home'],[values])+'<p class="sub">Existing Man Cave model trained on MoneyPuck shot data. This is an estimate, not official NHL or MoneyPuck xG. Withheld when required shot inputs or observed shot counts are incomplete. Holdout log loss '+E(model.logLoss)+' versus baseline '+E(model.baselineLogLoss)+'.</p></section>'+out;
  };
  ccMLBTrack=function(d){const plays=arr(d.liveData?.plays?.allPlays),players=[...new Map(plays.filter(p=>p.matchup?.pitcher?.id).map(p=>[String(p.matchup.pitcher.id),p.matchup.pitcher.fullName])).entries()];
    if(pitcher!=='all'&&!players.some(([id])=>id===pitcher))pitcher='all';
    const selected=pitcher==='all'?d:{...d,liveData:{...d.liveData,plays:{...d.liveData.plays,allPlays:plays.filter(p=>String(p.matchup?.pitcher?.id)===pitcher)}}};
    const selector='<section class="panel"><label for="ccPitcherFilter" class="eyebrow">PITCHER FILTER</label><select id="ccPitcherFilter" class="cc-select"><option value="all">All pitchers</option>'+players.map(([id,n])=>'<option value="'+E(id)+'" '+(pitcher===id?'selected':'')+'>'+E(n)+'</option>').join('')+'</select><p class="sub">Filters the measured pitch charts and tables below.</p></section>';
    return selector+sourceMLB(selected);
  };
  document.addEventListener('click',e=>{if(e.target.closest('[data-nextgen]'))nextgen()});
  document.addEventListener('change',e=>{if(e.target.id==='ccPitcherFilter'){pitcher=e.target.value;render()}});
})();
