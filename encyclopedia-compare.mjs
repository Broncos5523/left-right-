/**
 * Pure comparison helpers for the Man Cave Sports Book encyclopedia.
 * No network, DOM, production controller state or automatic identity merging.
 * Normalize generated ranking artifacts without changing source totals.
 */
const LEAGUES = new Set(["NFL","NBA","MLB","NHL","WNBA","NCAAF","NCAAB"]);
const TYPES = new Set(["career","season","source-team"]);
const finite = v => typeof v === "number" && Number.isFinite(v);
function requireKey(value,label) {
  if (typeof value !== "string" || !value.trim()) throw new Error("Missing "+label);
  return value;
}
export function normalizeRanking(artifact, context) {
  const {league,metric,scope,phase,season=null,sourceTeamId=null,family=null,source,coverageNote}=context;
  if (!LEAGUES.has(league) || !TYPES.has(scope)) throw new Error("Unsupported league/scope");
  requireKey(metric,"metric");requireKey(phase,"phase");requireKey(source,"source");
  requireKey(coverageNote,"coverage note");
  if(scope==="season" && !Number.isInteger(season)) throw new Error("Season required");
  if(scope==="source-team") requireKey(sourceTeamId,"source team identity");
  if(artifact.metric && artifact.metric!==metric) throw new Error("Metric mismatch");
  if(artifact.phase && artifact.phase!==phase) throw new Error("Phase mismatch");
  if(artifact.scope && ["REG","POST","ALL"].includes(artifact.scope) && artifact.scope!==phase) throw new Error("Scope mismatch");
  if(artifact.family && artifact.family!==family) throw new Error("Stat family mismatch");
  const artifactSeason=artifact.endingYear ?? artifact.season ?? artifact.year;
  if(artifactSeason!=null && scope==="season" && artifactSeason!==season) throw new Error("Season mismatch");
  const team=artifact.sourceTeamId ?? artifact.sourceTeam;
  if(team!=null && scope==="source-team" && String(team)!==sourceTeamId) throw new Error("Team mismatch");
  const raw=artifact.rows ?? artifact.rankings?.[metric] ?? artifact.leaderboards?.[metric];
  if(!Array.isArray(raw)) throw new Error("Metric unavailable in source artifact");
  const seen=new Set();
  const rows=raw.map(entry=>{
    const row=Array.isArray(entry)?Object.fromEntries(artifact.columns.map((key,i)=>[key,entry[i]])):entry;
    const playerId=requireKey(row.playerId,"player ID");
    if(seen.has(playerId)) throw new Error("Duplicate source player ID");
    seen.add(playerId);
    const observed=row.observedGames, participant=row.sourceParticipantGames ?? row.playerGamesInSource;
    if(!finite(row.recordedTotal)||!Number.isInteger(observed)||observed<1||!Number.isInteger(participant)||participant<observed) throw new Error("Invalid observation counts");
    return {playerId,name:row.name ?? playerId,value:row.recordedTotal,observedGames:observed,sourceParticipantGames:participant,firstSeason:row.firstSeason ?? row.firstEndingYear ?? row.firstObservedSeason ?? null,lastSeason:row.lastSeason ?? row.lastEndingYear ?? row.lastObservedSeason ?? null,rank:row.rank??null};
  });
  return {league,metric,scope,phase,season,sourceTeamId,family,source,coverageNote,rows,sourceDiscrepancies:artifact.sourceDiscrepancies??[]};
}
export function comparePlayers(left,leftId,right,rightId,{mode="total",minObservedGames=1}={}) {
  if(!Number.isInteger(minObservedGames)||minObservedGames<1) throw new Error("Invalid qualification threshold");
  if(!["total","per-observed-game"].includes(mode)) throw new Error("Unsupported comparison mode");
  for(const k of ["league","metric","scope","phase","family","source"]) if(left[k]!==right[k]) throw new Error("Incompatible comparison: "+k);
  function side(book,id){
    const row=book.rows.find(r=>r.playerId===id);
    if(!row)return {playerId:id,value:null,status:"unavailable",coverageNote:book.coverageNote};
    const eligible=row.observedGames>=minObservedGames;
    const value=eligible?(mode==="total"?row.value:row.value/row.observedGames):null;
    return {...row,value,recordedTotal:row.value,status:eligible?"observed":"below-threshold",season:book.season,sourceTeamId:book.sourceTeamId,coverageNote:book.coverageNote,sourceDiscrepancies:book.sourceDiscrepancies.filter(d=>d.playerId===id&&d.metric===book.metric)};
  }
  const a=side(left,leftId),b=side(right,rightId);
  const comparable=finite(a.value)&&finite(b.value);
  return {league:left.league,metric:left.metric,mode,phase:left.phase,scope:left.scope,left:a,right:b,difference:comparable?a.value-b.value:null,
    higherObservedValue:comparable?(a.value===b.value?"tie":a.value>b.value?"left":"right"):null,
    warning:"Observed source records only; totals and per-observed-game values are not official complete-career or qualified league rate statistics. A missing value is not zero."};
}
