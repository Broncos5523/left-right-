'use strict';
(function(){
  const M=window.MCSBMetrics;
  const sourceJSON=json;
  json=async function(url,timeout){const d=await sourceJSON(url,timeout),path=new URL(url,document.baseURI).pathname,match=path.match(/\/historical-data\/(wnba|ncaab)\/(players|teams)\/([^/]+)\.json$/);if(!match)return d;
    if(match[2]==='players'){for(const p of Object.values(d))if(Array.isArray(p.seasons)){p.reportedCountingTotals=M.countingTotals(p.seasons);p.reportedCountingMethod='Only explicitly reported counting statistics; averages are never summed.'}}
    else {try{const x=await sourceJSON('./historical-data/counting-leaders/'+match[1]+'/'+match[3]+'.json',timeout);if(String(x.teamId)!==String(d.id))throw Error('Team identity mismatch');d.leaders=x.leaders}catch{d.leaders={};d.leaderCoverageError='Corrected counting-stat leaders unavailable.'}}
    return d;
  };
  sdvLeagues["nba-unified"]="NBA · expanded career archive";sdvNames["nba-unified"]="NBA";sdvLeague="nba-unified";sdvLeagues["nba-all"]="NBA box-score source · partial";
  const pct=v=>v===null||!Number.isFinite(v)?'—':(100*v).toFixed(1)+'%';
  const fixed=v=>v===null||!Number.isFinite(v)?'—':v.toFixed(2);
  const original={render,home,search:ccGlobalSearch,searchPage:ccSearchPage,deep:ccDeep,nhl:ccNHLTrack,mlb:ccMLBTrack,profile:ccProfileView,sdv:sdvPlayer,settings};
  let archiveHits=[],archiveWarnings=[],archiveBusy=false,archiveSeq=0,coverageData=null,coverageError='',archiveLeague='ALL',archiveKind='all',archiveLimit=30,officialNHLHits=[],officialNHLBusy=false,officialNHLError='';
  const indexes=new Map(),archivePending=new Map();
  const archiveSources=[['mlb','MLB','Lahman'],['nfl','NFL','nflverse'],['nba-all','NBA','Eoin Moore'],['nba','NBA','NBA Stats'],['wnba','WNBA','SportsDataverse'],['ncaaf','NCAAF','SportsDataverse'],['ncaab','NCAAB','SportsDataverse']];
  async function index(path){
    if(indexes.has(path))return indexes.get(path);
    if(!archivePending.has(path))archivePending.set(path,json('./historical-data/'+path).then(d=>{indexes.set(path,d);return d}).finally(()=>archivePending.delete(path)));
    return archivePending.get(path);
  }
  function normalizeName(s){return String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()}
  function matchingArchiveRows(rows,query,tokens){
    return [...new Map(rows.filter(x=>tokens.every(t=>String(x.search||'').includes(t))).map(x=>[[x.dir,x.kind,x.id].join(':'),x])).values()].sort((a,b)=>Number(normalizeName(b.name)===query)-Number(normalizeName(a.name)===query)||a.name.localeCompare(b.name)||a.dir.localeCompare(b.dir));
  }
  async function searchArchives(q,seq){
    archiveBusy=true;archiveHits=[];archiveWarnings=[];render();const query=normalizeName(q);
    try {
      const tokens=query.split(' ').filter(x=>x.length>=2),token=tokens.slice().sort((a,b)=>b.length-a.length)[0];
      if(token){const m=await index('search/manifest.json');if(seq!==archiveSeq)return;const prefix=token.slice(0,2);if(arr(m.prefixes).includes(prefix)){const bucket=await index('search/prefix/'+prefix+'.json'),rows=Array.isArray(bucket)?bucket:arr(bucket.rows).flatMap(r=>{const source=bucket.sources?.[r[0]];return source?[{dir:source[0],league:source[1],provider:source[2],kind:r[1]?'team':'player',id:r[2],name:r[3],era:r[4],search:r[5]}]:[]});if(seq!==archiveSeq)return;archiveHits=matchingArchiveRows(rows,query,tokens)}}
    } catch {if(seq!==archiveSeq)return;archiveWarnings=['Historical search index'];}
    if(seq!==archiveSeq)return;
    archiveBusy=false;if(view==='search')render();
  }
  async function searchOfficialNHL(q,seq){
    officialNHLHits=[];officialNHLBusy=true;officialNHLError='';
    try{const d=await json('https://search.d3.nhle.com/api/v1/search/player?culture=en-us&limit=50&q='+encodeURIComponent(q));if(seq!==archiveSeq)return;officialNHLHits=[...new Map(arr(d).filter(x=>/^\d+$/.test(String(x.playerId))&&x.name).map(x=>[String(x.playerId),x])).values()]}catch{if(seq===archiveSeq)officialNHLError='Official NHL search unavailable.'}
    finally{if(seq===archiveSeq){officialNHLBusy=false;if(view==='search')render()}}
  }
  ccGlobalSearch=async function(q){q=String(q||'').trim().slice(0,120);if(!q)return;const seq=++archiveSeq;archiveLeague='ALL';archiveKind='all';archiveLimit=30;archiveHits=[];archiveWarnings=[];archiveBusy=true;officialNHLHits=[];officialNHLBusy=true;officialNHLError='';const p=original.search(q);searchArchives(q,seq);searchOfficialNHL(q,seq);return p};
  function simpleSearchResults(){
    const q=normalizeName(globalQuery),matches=[];
    for(const x of globalHits)matches.push({name:x.name,l:x.l,kind:x.kind,source:'ESPN',attr:x.kind==='player'?'data-profile-id="'+E(x.id)+'" data-profile-league="'+E(x.l)+'" data-profile-name="'+E(x.name)+'"':'data-team-profile="'+E(x.id)+'" data-team-league="'+E(x.l)+'" data-team-name="'+E(x.name)+'"'});
    for(const [i,x] of archiveHits.entries())matches.push({name:x.name,l:x.league,kind:x.kind,source:x.provider||'Historical archive',era:x.era,attr:'data-archive-hit="'+i+'"'});
    for(const x of officialNHLHits)matches.push({name:x.name,l:'NHL',kind:'player',source:'Official NHL',era:x.positionCode,attr:'data-nhl-player="'+E(x.playerId)+'"'});
    const hits=matches.filter(x=>(archiveLeague==='ALL'||x.l===archiveLeague)&&(archiveKind==='all'||x.kind===archiveKind)).sort((a,b)=>Number(normalizeName(b.name)===q)-Number(normalizeName(a.name)===q)||a.name.localeCompare(b.name)||a.l.localeCompare(b.l));
    const groups=new Map();for(const x of hits){const k=[normalizeName(x.name),x.l,x.kind].join(':');if(!groups.has(k))groups.set(k,[]);groups.get(k).push(x)}
    const row=x=>'<button class="ency-row stats-result" '+x.attr+'><span>'+E(x.name)+'</span><small>'+E([x.l,x.kind==='team'?'Team':'Player',x.era].filter(Boolean).join(' · '))+' ›</small></button>';
    const options=x=>'<button class="ency-row" '+x.attr+'><span>'+E(x.source)+'</span><small>'+E(x.era||x.kind)+' ›</small></button>';
    return {hits,groups:[...groups.values()],row,options};
  }
  ccSearchPage=function(){const {hits,groups,row,options}=simpleSearchResults(),busy=globalBusy||archiveBusy||officialNHLBusy,warnings=[globalError,...archiveWarnings,officialNHLError].filter(Boolean);
    return '<button class="stats-profile-back" data-go="encyclopedia">‹ Stats home</button>'+title('SEARCH RESULTS','Players & teams')+ccSearchForm()+'<div class="panel"><div class="stats-search-filters"><label>League<select id="archiveLeagueFilter" class="cc-select">'+['ALL','NFL','NBA','NHL','MLB','WNBA','NCAAF','NCAAB'].map(l=>'<option value="'+l+'" '+(l===archiveLeague?'selected':'')+'>'+(l==='ALL'?'All leagues':l)+'</option>').join('')+'</select></label><label>Show<select id="archiveKindFilter" class="cc-select">'+[['all','All results'],['player','Players'],['team','Teams']].map(([k,n])=>'<option value="'+k+'" '+(archiveKind===k?'selected':'')+'>'+n+'</option>').join('')+'</select></label></div><p class="sub" role="status">'+(busy?'Searching available sources…':groups.length+' matching names'+(groups.length!==hits.length?' · some have multiple records':''))+'</p>'+groups.slice(0,archiveLimit).map(xs=>row(xs[0])+(xs.length>1?'<details class="stats-result-section"><summary>'+xs.length+' matching source records · choose another if needed</summary>'+xs.map(options).join('')+'</details>':'')).join('')+(!busy&&!groups.length?'<p class="sub">No matching players or teams. Try a different name or league.</p>':'')+(groups.length>archiveLimit?'<button data-archive-more>Show more results</button>':'')+(warnings.length?'<details class="stats-result-section"><summary>Search coverage & availability</summary><p class="sub">'+E(warnings.join(' · '))+'</p></details>':'')+'</div>'+statsMoreTools(globalQuery)};

  document.addEventListener('change',e=>{if(e.target.id==='archiveLeagueFilter'){archiveLeague=e.target.value;archiveLimit=30;render()}if(e.target.id==='archiveKindFilter'){archiveKind=e.target.value;archiveLimit=30;render()}});
  document.addEventListener('click',e=>{if(e.target.closest('[data-archive-more]')){archiveLimit+=30;render()}});
  document.addEventListener('click',e=>{const el=e.target.closest('[data-archive-hit]');if(!el)return;const x=archiveHits[Number(el.dataset.archiveHit)];if(!x)return;if(x.dir==='nfl-rosters'){window.MCSBRosters?.openHit(x);return}if(x.dir==='nfl-draft'){window.MCSBResearch?.openNFLPlayer(x.id);return}if(x.dir==='mlb')mlbArchiveOpen(x.kind,x.id);else if(x.dir==='nfl')nflArchiveOpen(x.kind,x.id);else{sdvLeague=x.dir;sdvOpen(x.kind,x.id)}});

  // Keep authenticated controls in one persistent, same-origin frame. Selection
  // opens the existing send dialog; commands still require its explicit Send.
  const controlShell=document.createElement('section');
  controlShell.id='ccControlShell';controlShell.className='cc-control hidden';controlShell.setAttribute('aria-label','Television controls');
  controlShell.innerHTML='<div class="cc-control-toolbar"><button id="ccCloseControl">‹ Command Center</button><span class="eyebrow">TV CONTROL</span><a id="ccControlExternal" target="_blank" rel="noopener">Open full screen ↗</a></div><iframe id="ccControlFrame" title="Authenticated television controls" loading="lazy" allow="fullscreen"></iframe>';
  document.body.append(controlShell);
  const controlsName=control.split('/').at(-1);const frame=controlShell.querySelector('iframe');let controlUrl='',boardState=new Map(),cableState=new Map(),boardConnected=null;
  function openControls(href){
    const url=new URL(href,location.href);if(url.origin!==location.origin||!url.pathname.endsWith('/'+controlsName))return;
    controlShell.classList.remove('hidden');document.body.classList.add('control-open');
    $('ccControlExternal').href=url.href;
    close();
    if(controlUrl!==url.href){boardState.clear();boardConnected=null;frame.src=url.href;controlUrl=url.href}
    else frame.contentWindow?.postMessage({type:'mcsb2:status-request'},location.origin);
  }
  frame.addEventListener('load',()=>frame.contentWindow?.postMessage({type:'mcsb2:status-request'},location.origin));
  $('ccCloseControl').onclick=()=>{controlShell.classList.add('hidden');document.body.classList.remove('control-open');if(view==='home')render()};
  document.addEventListener('click',e=>{const a=e.target.closest('a');if(a&&a.id!=='ccControlExternal'&&a.getAttribute('href')?.includes(controlsName)){e.preventDefault();openControls(a.href)}});
  window.addEventListener('message',e=>{
    if(e.origin!==location.origin||e.source!==frame.contentWindow||!e.data||typeof e.data!=='object')return;
    if(e.data.type==='mcsb2:connection'&&typeof e.data.connected==='boolean'){boardConnected=e.data.connected;if(!boardConnected)boardState.clear();if(view==='home')render();return}
    if(e.data.type==='mcsb2:board-read-error'&&['left','right','third','analytics'].includes(e.data.side)){boardState.delete(e.data.side);if(view==='home')render();return}
    if(e.data.type==='mcsb2:board-state'&&boardConnected!==false&&['left','right','third','analytics'].includes(e.data.side)){
      boardState.set(e.data.side,{label:String(e.data.label||'Unassigned').slice(0,180),at:Number.isFinite(e.data.at)?Math.min(e.data.at,Date.now()):Date.now()});if(view==='home')render();
    }
    if(e.data.type==='mcsb2:command-accepted'&&Array.isArray(e.data.cable)){
      for(const name of e.data.cable||[])if(['Top Left','Top Right','Center','Side'].includes(name))cableState.set(name,{label:String(e.data.label||'').slice(0,160),at:Date.now()});if(view==='home')render();
    }
  });
  home=function(){let s=original.home();return s.replace('Schematic layout · local preview assignments','Room layout · tap a screen to open its controls')+'<section class="panel"><h3>Assignment readback</h3><p class="sub">'+(boardState.size?'Saved Firebase assignments, read through your signed-in controller.':'Open TV controls to load your saved assignments.')+' These are database values, not television playback receipts.</p>'+[...boardState].map(([side,x])=>'<div class="stat"><b>'+E({left:'Left Wing',right:'Right Wing',third:'Portrait',analytics:'Analytics'}[side])+'</b><div>'+E(x.label)+'</div><small class="sub">Read '+E(new Date(x.at).toLocaleTimeString())+'</small></div>').join('')+'</section>'};
  const originalScreen=screen;
  screen=function(name,grid,key,cls=''){
    const side={'left-wing':'left','right-wing':'right','portrait-32':'third','landscape-32':'analytics'}[key];
    const read=side?boardState.get(side):cableState.get(screenRegistry.find(s=>s.key===key)?.source);
    let s=originalScreen(name,grid,key,cls);
    return read?s.replace(/<small>[\s\S]*?<\/small>/,'<small>'+E(read.label)+(side?'':' · request accepted')+'</small>'):s;
  };
  openScreen=function(key){const s=screenRegistry.find(x=>x.key===key||x.id===key);if(s)openControls(control+'?tab=screens&screen='+encodeURIComponent(s.id))};
  const originalAssign=assign;
  assign=function(id){const g=games.find(x=>x.id===id)||Object.values(selected).find(x=>x?.id===id);if(!g)return;originalAssign(id);const sheet=$('modal').querySelector('.sheet');sheet?.insertAdjacentHTML('afterbegin','<a class="live-link" href="'+control+'?tab=games&game='+encodeURIComponent(g.id)+'">Choose TVs and send this game ›</a>')};
  settings=function(){return original.settings().replace('Replay animated logo intro','Replay startup').replace('Animated CSS proof of concept, not a rendered video.','Cinematic footage is shown only after a verified video asset is installed. The approved logo is used while it is unavailable.')};

  // Team analytics include every source field; calculations show their method.
  function basketballInputs(g,d){return ['away','home'].map(side=>{
    const r=ccStats(d,g,side),[fgm,fga]=ccPair(ccStat(r,'fieldGoalsMade-fieldGoalsAttempted','FG','fieldGoalsMadeFieldGoalsAttempted')),
      [threeMade,threeAtt]=ccPair(ccStat(r,'threePointFieldGoalsMade-threePointFieldGoalsAttempted','3PT')),
      [ftm,fta]=ccPair(ccStat(r,'freeThrowsMade-freeThrowsAttempted','FT'));
    return {fgm,fga,threeMade,threeAtt,ftm,fta,pts:M.number(g[side].score),orb:ccNumber(r,'offensiveRebounds','OREB'),drb:ccNumber(r,'defensiveRebounds','DREB'),tov:ccNumber(r,'totalTurnovers','turnovers','TO')};
  })}
  fullAnalytics=function(g){const route=analyticsRoutes[g.league]+'?event='+encodeURIComponent(g.event)+(g.league==='NCAAF'?'&league=cfb':g.league==='NFL'?'&league=nfl':'');return '<section class="panel"><h3>Advanced Analytics Center</h3><p class="sub">The approved television analytics layout for this matchup. Rotate your phone for a larger view.</p><button data-embed-analytics="'+E(route)+'">Show full analytics here</button><a class="live-link" target="_blank" rel="noopener" href="./'+E(route)+'">Open analytics full screen ↗</a><div class="cc-board-preview"></div></section>'};
  document.addEventListener('click',e=>{const b=e.target.closest('[data-embed-analytics]');if(!b)return;const route=b.dataset.embedAnalytics;if(!Object.values(analyticsRoutes).some(x=>route.startsWith(x+'?event=')))return;const frame=document.createElement('iframe');frame.title='Approved sport analytics dashboard';frame.src='./'+route;frame.loading='lazy';frame.style.cssText='width:100%;aspect-ratio:16/9;border:1px solid #375069;margin-top:10px;background:black';b.closest('.panel').querySelector('.cc-board-preview').replaceChildren(frame);b.disabled=true});
  function extraBasket(g,d){const v=M.basketball(...basketballInputs(g,d));return ccTable(g,'Four factors & efficiency',[
    ['Effective FG %',...v.map(x=>pct(x.efg))],['Turnover %',...v.map(x=>pct(x.turnoverRate))],['Offensive rebound %',...v.map(x=>pct(x.offensiveReboundRate))],['Free throws made / FGA',...v.map(x=>fixed(x.freeThrowRate))],
    ['True shooting % · estimate',...v.map(x=>pct(x.ts))],['Possessions · estimate',...v.map(x=>fixed(x.possessions))],['Points / 100 possessions · estimate',...v.map(x=>fixed(x.offensiveRating))]
  ],'Box-score calculations. TS% = PTS / [2 × (FGA + 0.44 × FTA)]. Possessions = FGA − OREB + TOV + 0.44 × FTA; ratings use the mean of both teams. The 0.44 free-throw factor is an approximation, including for college. Missing inputs stay unavailable.')}
  function extraFootball(g,d){const v=['away','home'].map(side=>M.football(ccFootballPlays(d,g[side].id)));
    const rows=[['Observed play success %',...v.map(x=>pct(x.successRate))],...['short','medium','long'].flatMap((name,i)=>[[name+' distance · pass share',...v.map(x=>pct(x.distance[i].passRate))],[name+' distance · yards/play',...v.map(x=>fixed(x.distance[i].yardsPerPlay))]])];
    const drives=[...arr(d.drives?.previous),...(d.drives?.current?[d.drives.current]:[])];
    const seen=new Set(),unique=drives.filter(x=>{const id=x.id;if(id==null)return true;if(seen.has(String(id)))return false;seen.add(String(id));return true});
    return ccTable(g,'Situational play calling',rows,'Observed sample only. Short: 1–3 yards; medium: 4–7; long: 8+. Play success means gaining 40% of needed yards on first down, 60% on second, and 100% on third/fourth. This is a descriptive measure, not EPA or Next Gen tracking.')+'<section class="panel"><h3>Drive intelligence</h3>'+ccDataTable(['Team','Drive','Plays','Yards','Possession','Result'],unique.map((r,i)=>[r.team?.abbreviation||r.team?.displayName,i+1,r.offensivePlays??r.plays?.length,r.yards,r.timeElapsed?.displayValue??r.timeElapsed,r.displayResult??r.result]))+'<p class="sub">Source drive summaries. Missing values stay unavailable. Player tracking, pressure rate and separation require measurements beyond play-by-play.</p></section>';
  }
  ccDeep=function(g,d){return original.deep(g,d)+(['NBA','WNBA','NCAAB'].includes(g.league)?extraBasket(g,d):['NFL','NCAAF'].includes(g.league)?extraFootball(g,d):'')};
  ccNHLTrack=function(bundle){const v=M.hockey(bundle),p=bundle.play,g={away:{abbr:p.awayTeam?.abbrev||'AWAY'},home:{abbr:p.homeTeam?.abbrev||'HOME'}};
    const zones=v.zoneShare,zone='<div class="cc-zones" role="img" aria-label="Location distribution of recorded events"><div>'+E(g.away.abbr)+' attack<br><b>'+pct(zones[0])+'</b></div><div>Neutral<br><b>'+pct(zones[1])+'</b></div><div>'+E(g.home.abbr)+' attack<br><b>'+pct(zones[2])+'</b></div></div>';
    return '<section class="panel"><h3>Possession intelligence</h3><h4>Zone dominance · event share</h4>'+zone+'<p class="sub">Share of '+v.mapped+' spatially mapped shot, faceoff, hit and turnover events, oriented with the official home defending side. This measures event locations, not puck possession time.</p>'+ccTable(g,'Puck battle gauge',[
      ['Shot attempts',...v.attempts],['Corsi share',...v.corsi.map(pct)],['Fenwick share',...v.fenwick.map(pct)],['Takeaways',...v.takeaways],['Giveaways',...v.giveaways],['Takeaway / (takeaway + giveaway)',...v.battle.map(pct)],['Power-play attempts observed',...v.powerPlayAttempts]
    ],'Descriptive event calculations. Blocked attempts belong to the shooting team. The puck battle gauge uses recorded takeaways and giveaways; it is not a tracking-based duel win percentage. '+(v.powerPlayUnknown?'Some attempts lack strength codes.':''))+'</section>'+original.nhl(bundle);
  };
  ccMLBTrack=function(d){let out=original.mlb(d);const rows=[];
    for(const p of arr(d.liveData?.plays?.allPlays))for(const ev of arr(p.playEvents))if(ev.isPitch){const a=ev.pitchData||{},b=a.breaks||{},c=a.coordinates||{};rows.push([p.matchup?.pitcher?.fullName,p.about?.inning,ev.details?.type?.description,ev.pitchNumber,M.number(a.startSpeed),M.number(a.endSpeed),M.number(b.spinRate),M.number(b.spinDirection),M.number(b.breakHorizontal),M.number(b.breakVertical),M.number(c.pfxX),M.number(c.pfxZ)])}
    out+='<section class="panel"><h3>Measured pitch movement</h3>'+ccDataTable(['Pitcher','Inning','Type','#','Release mph','Plate mph','Spin rpm','Axis °','Horizontal break','Vertical break','pfxX','pfxZ'],rows.slice(-100).reverse())+'<p class="sub">MLB game-feed fields as reported. Missing measurements remain unavailable. Break and pfx fields use their upstream conventions; no conversion to induced vertical break or Stuff+ is inferred.</p></section>';return out;
  };

  function chart(rows,label){if(rows.length<2)return '<p class="sub">At least two observed seasons are needed for this chart.</p>';const max=Math.max(1,...rows.map(r=>r.v)),minY=Math.min(...rows.map(r=>r.y)),maxY=Math.max(...rows.map(r=>r.y));
    return '<svg class="career-chart" viewBox="0 0 600 210" role="img" aria-label="'+E(label)+'"><path d="M40 15V175H585" fill="none" stroke="#657c91"/>'+rows.map(r=>{const x=40+530*(r.y-minY)/Math.max(1,maxY-minY),y=175-150*r.v/max;return '<circle tabindex="0" cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="5" fill="#5ce0f3"><title>'+E(r.y+': '+r.v)+'</title></circle>'}).join('')+'<polyline fill="none" stroke="#9cff36" stroke-width="2" points="'+rows.map(r=>(40+530*(r.y-minY)/Math.max(1,maxY-minY)).toFixed(1)+','+(175-150*r.v/max).toFixed(1)).join(' ')+'"/><text x="40" y="200" fill="#aabbcc">'+minY+'</text><text x="545" y="200" fill="#aabbcc">'+maxY+'</text></svg>'+ccDataTable(['Season',label],rows.map(r=>[r.y,r.v]));
  }
  sdvPlayer=function(p){let out=original.sdv(p);if(arr(p.sourceDiscrepancies).length)out='<section class="panel warning"><h3>Source discrepancy</h3>'+p.sourceDiscrepancies.map(x=>'<p>'+E(x.stat)+': source '+E(x.sourceValue)+'; reference '+E(x.referenceValue)+'. '+E(x.note)+'</p>').join('')+'</section>'+out;
    const rows=arr(p.seasons).filter(r=>r.type==='regularseason'),keys=sdvKeys(rows).filter(k=>rows.every(r=>M.number(r.stats?.[k])!==null));const key=keys.includes('pts')?'pts':keys[0];
    if(key){const groups=new Map();for(const r of rows){const v=M.number(r.stats[key]);if(v!==null)groups.set(r.year,(groups.get(r.year)||0)+v)}out+='<section class="panel"><h3>Career season chart · '+E(key)+'</h3><p class="sub">Regular-season counting totals by ending year. Traded-team stints combine within the same provider identity.</p>'+chart([...groups].sort((a,b)=>a[0]-b[0]).map(([y,v])=>({y:Number(y),v})),key)+'</section>'}if(!key){const reported=arr(p.seasons).filter(r=>r.type==='reported'&&M.number(r.stats?.['totals:points'])!==null);if(reported.length>1){const years=new Map();for(const r of reported)years.set(r.year,(years.get(r.year)||0)+M.number(r.stats['totals:points']));out+='<section class="panel"><h3>Season scoring chart</h3><p class="sub">Explicitly reported season point totals. Postseason identity is not inferred.</p>'+chart([...years].sort((a,b)=>a[0]-b[0]).map(([y,v])=>({y:Number(y),v})),'Points')+'</section>'}}return out;
  };

  const toolsList=[['coverage','DATA COVERAGE','Published archive counts and remaining gaps'],['hall','HALL OF LEGENDS','Inductees and sourced career research'],['stadiums','STADIUM DATABASE','Team venues and historical arena research'],['rules','RULES & TERMINOLOGY','League rulebooks and definitions'],['aba','ABA ARCHIVE','League, franchise and player history']];
  home=function(){return originalHomeWithReadback()+'<section class="hub-group"><h2><span class="section-num">05</span>RESEARCH TOOLS</h2><div class="grid">'+toolsList.map(([k,t,desc])=>'<button class="tile" data-research-tool="'+k+'"><span class="tile-copy"><b>'+t+'</b><small>'+desc+'</small></span><span>›</span></button>').join('')+'</div></section>'};
  // Capture the readback-enhanced home before adding the research menu.
  function originalHomeWithReadback(){let s=original.home();return s.replace('Schematic layout · local preview assignments','Room layout · tap a screen to open its controls')+'<section class="panel"><h3>Assignment readback</h3><p class="sub">'+(boardConnected===false?'Board control is not signed in.':boardState.size?'Saved Firebase assignments.':boardConnected===true?'Signed in; awaiting saved assignment readbacks.':'Open TV controls to load saved assignments.')+' Database values and accepted tuning requests do not confirm television playback.</p>'+[...boardState].map(([side,x])=>'<div class="stat"><b>'+E({left:'Left Wing',right:'Right Wing',third:'Portrait',analytics:'Analytics'}[side])+'</b><div>'+E(x.label)+'</div><small class="sub">Read '+E(new Date(x.at).toLocaleTimeString())+'</small></div>').join('')+[...cableState].map(([name,x])=>'<div class="stat"><b>'+E(name)+'</b><div>'+E(x.label)+'</div><small class="sub">Tuning request accepted '+E(new Date(x.at).toLocaleTimeString())+' · playback unverified</small></div>').join('')+'</section>'}
  async function coverage(){if(!coverageData&&!coverageError)try{coverageData=await json('./research/command-center-2-coverage.json')}catch{coverageError='Coverage report not installed for this build.'}renderCoverage()}
  function renderCoverage(){modal('<h2>Verified archive coverage</h2><a class="live-link" href="./research/command-center-2-verification.html" target="_blank" rel="noopener">Read coverage & verification report ↗</a>'+(coverageError?'<p>'+E(coverageError)+'</p>':!coverageData?'<p>Loading coverage…</p>':'<p class="sub">Audit '+E(coverageData.generatedAt)+' · '+E(coverageData.revision)+'</p>'+ccDataTable(['Archive','Player IDs','Seasons','Status'],coverageData.archives.map(x=>[x.league,x.players??'—',x.years,x.status]))+'<h3>Remaining limitations</h3>'+coverageData.limitations.map(x=>'<p class="sub">'+E(x)+'</p>').join('')))}
  document.addEventListener('click',e=>{const b=e.target.closest('[data-research-tool]');if(!b)return;const type=b.dataset.researchTool;
    if(type==='coverage'){renderCoverage();coverage();return}if(window.MCSBResearch?.open(type))return;
    const q={hall:'Basketball Hall of Fame Pro Football Hall of Fame Hockey Hall of Fame Baseball Hall of Fame',stadiums:'List of stadiums in North America',rules:'Sports rules terminology',aba:'American Basketball Association 1967 1976'}[type];
    ccEncyclopedia(q);
  });

  // Sort any statistical table using its displayed values, without dropping its
  // original order or treating missing values as numeric zero.
  const tableState=new WeakMap();
  document.addEventListener('click',e=>{const th=e.target.closest('th[data-sort-column]');if(!th)return;const table=th.closest('table'),body=table.tBodies[0];if(!body)return;const col=Number(th.dataset.sortColumn),previous=tableState.get(table),dir=previous?.col===col?-previous.dir:1;tableState.set(table,{col,dir});
    const rows=Array.from(body.rows).map((r,i)=>({r,i,v:r.cells[col]?.textContent?.trim()||''}));rows.sort((a,b)=>{const empty=x=>!x||x==='—';if(empty(a.v)||empty(b.v))return Number(empty(a.v))-Number(empty(b.v));const n=x=>M.number(x.replace(/,/g,'').replace(/%$/,'')),an=n(a.v),bn=n(b.v);return (an!==null&&bn!==null?an-bn:a.v.localeCompare(b.v,undefined,{numeric:true}))*dir||a.i-b.i});rows.forEach(x=>body.append(x.r));table.querySelectorAll('th').forEach(x=>x.removeAttribute('aria-sort'));th.setAttribute('aria-sort',dir===1?'ascending':'descending');
  });
  document.addEventListener('keydown',e=>{if(['Enter',' '].includes(e.key)&&e.target.matches('th[data-sort-column]')){e.preventDefault();e.target.click()}});
  function polish(){document.getElementById('brandPick')?.closest('.panel')?.remove();document.querySelectorAll('#page table').forEach(t=>t.querySelectorAll('th').forEach((h,i)=>{h.dataset.sortColumn=i;h.tabIndex=0;h.title='Sort by '+h.textContent;h.setAttribute('role','columnheader')}));}
  render=function(){original.render();polish()};
  render();
})();
