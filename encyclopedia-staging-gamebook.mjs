// Read-only historical game drill-down. Not a production eligibility decision.
export const leagues = Object.freeze(['NFL','NBA','NHL','MLB','WNBA','NCAAF','NCAAB']);
const catalogPath = 'historical-data/encyclopedia-catalog.json';
const validSeason = y => Number.isInteger(y) && y >= 1800 && y <= 2500;
const validGroup = (league,id) => league === 'NCAAF'
  ? /^(?:REG|POST|PRE|OTHER|UNKNOWN)-[0-9]{1,2}$/.test(id)
  : ['NBA','MLB'].includes(league) ? /^(0[1-9]|1[0-2])$/.test(id)
  : /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(id);
const zip = (cols,row) => {
  if (!Array.isArray(cols) || !Array.isArray(row) || cols.length !== row.length) throw Error('Malformed archive row');
  return Object.fromEntries(cols.map((key,i)=>[key,row[i]]));
};
export function createStagingGamebook({load = async path => {
  const res=await fetch(new URL(path,import.meta.url));
  if (!res.ok) throw Object.assign(Error('Archive request failed: '+res.status),{status:res.status});
  return res.json();
}} = {}) {
  let pending;
  const catalog = () => pending ??= Promise.resolve().then(()=>load(catalogPath)).then(d=>{
    if (d?.schema !== 1 || !d.leagues) throw Error('Unsupported archive catalog');
    return d;
  }).catch(error=>{pending=undefined;throw error});
  async function context(league,year) {
    if (!leagues.includes(league) || !validSeason(year)) throw Error('Unknown league or season');
    const b=(await catalog()).leagues[league]?.gamebook;
    if (!b || !Number.isInteger(b.firstYear) || !Number.isInteger(b.lastYear)) throw Error('Gamebook unavailable');
    if (year < b.firstYear || year > b.lastYear) throw Error('Season outside the archive range');
    const base='historical-data/'+league.toLowerCase()+'-gamebook';
    if (b.manifest !== base+'/manifest.json') throw Error('Unexpected gamebook path');
    return {b,base};
  }
  async function season(league,year) {
    const {b,base}=await context(league,year);
    const prefix=base+'/seasons/'+year;
    const data=await load(league==='NFL'?prefix+'.json':prefix+'/index.json');
    let groups;
    if(league==='NFL') {
      if(!Array.isArray(data.games)) throw Error('Missing season games');
      groups=[...new Set(data.games.map(row=>Number.isInteger(row.week)?String(row.week):'unlabeled'))].map(id=>({id,count:data.games.filter(row=>(Number.isInteger(row.week)?String(row.week):'unlabeled')===id).length}));
    } else {
      const rows=league==='NCAAF'?data.groups:data.months;
      if(!Array.isArray(rows)) throw Error('Missing season groups');
      groups=rows.map(([value,count])=>({id:league==='MLB'?String(value).padStart(2,'0'):String(value), count}));
      // Expose any unrecognized source label, but do not interpolate it in a path.
      groups=groups.map(g=>({...g,available:validGroup(league,g.id)}));
    }
    return {league,year,groups,seasonConvention:b.seasonConvention??null,limitations:b.limitations??null,coverage:b.coverage?.find(row=>row.year===year)??null,attribution:b.attribution??data.attribution??null};
  }
  async function games(league,year,group) {
    const {base}=await context(league,year);
    const prefix=base+'/seasons/'+year;
    const scoped=await season(league,year);
    if(!scoped.groups.some(g=>g.id===group && g.available!==false)) throw Error('Group not in this season index');
    const data=await load(league==='NFL'?prefix+'.json':prefix+'/'+group+'.json');
    if(!Array.isArray(data.games)) throw Error('Missing game rows');
    if(league==='NFL') return data.games.filter(row=>(Number.isInteger(row.week)?String(row.week):'unlabeled')===group);
    if(league==='NBA') return data.games.map(row=>({...zip(data.gameColumns,row.game),players:row.players==null?null:row.players.map(p=>zip(data.playerColumns,p))}));
    return data.games;
  }
  async function game(league,year,group,id) {
    const row=(await games(league,year,group)).find(g=>String(g.id)===String(id));
    if(!row) return null;
    if(league!=='NFL') return {game:row,boxScoreSource:'season shard'};
    if(year<1999) return {game:row,players:null,boxScoreSource:null};
    if(!/^[0-9]{4}_[0-9]{2}_[A-Z0-9]+_[A-Z0-9]+$/.test(String(row.id))) return {game:row,players:null,boxScoreSource:null};
    const {base}=await context(league,year);
    let detail;
    try {detail=await load(base+'/boxscores/'+year+'/'+row.id+'.json')}
    catch(error){if(error?.status===404)return {game:row,players:null,boxScoreSource:null};throw error}
    return {game:row,players:detail.players??null,coverage:detail.coverage??null,boxScoreSource:'archived player box score'};
  }
  return {catalog,season,games,game};
}
