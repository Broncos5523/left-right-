import {legacyVenue,legacyVenues} from './stadium-legacy-approved-art-v1.mjs';
const norm=v=>String(v||'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
const aliases={NFL:{WAS:'WSH',JAC:'JAX',LVR:'LV',LA:'LAR',SFO:'SF',KCC:'KC',GBP:'GB',NEP:'NE'},NBA:{GSW:'GS',NOP:'NO',NYK:'NY',SAS:'SA',UTA:'UTAH',WAS:'WSH',PHO:'PHX',BRK:'BKN'}};
export function canonicalTeam(league,abbr){const c=String(abbr||'').toUpperCase();return aliases[league]?.[c]||c;}
export function reviewLegacyVenue(league,venue,city,abbr){
 if(!['NFL','NBA'].includes(league))return null;
 const code=canonicalTeam(league,abbr),v=norm(venue),c=norm(city);
 const hit=legacyVenue(league,venue,city,code);
 if(hit)return hit;
 // Same building aliases from the accepted venue catalogs: Houston former stadium name
 // and the qualified Toyota Center name. Do not use these for a different city or team.
 if(code==='HOU'&&(!c||c==='houston, tx')){
   const prior=league==='NFL'&&v==='nrg stadium'?'Reliant Stadium':league==='NBA'&&v==='toyota center'?'Toyota Center (Houston)':null;
   if(prior){const old=legacyVenue(league,prior,city,code);if(old?.abbr===code)return {...old,archiveHomeArt:true,reviewAlias:true};}
 }
 return null;
}
export function coverage(){return Object.fromEntries(['NFL','NBA'].map(l=>[l,legacyVenues.filter(r=>r.league===l).map(r=>r.abbr)]));}
