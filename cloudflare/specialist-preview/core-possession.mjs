// Conservative NFL possession confirmation using official summary drive evidence.
const arr=x=>Array.isArray(x)?x:[],id=x=>String(x??'');
const words=p=>[p?.type?.text,p?.text,p?.shortText].filter(Boolean).join(' ');
const invalid=/no play|overturned|nullified|reversed|penalty accepted|touchdown|incomplete.*intercept/i;
const administrative=/end of (?:quarter|half|game)|timeout|two.minute warning|end period/i;
export function confirmPossession(summary,event,playId){
 if(id(summary?.header?.id)!==id(event))return null;
 const teams=new Set(arr(summary.header?.competitions?.[0]?.competitors).map(t=>id(t.team?.id)).filter(Boolean));
 if(teams.size!==2)return null;
 const drives=[...arr(summary.drives?.previous)];
 if(summary.drives?.current&&!drives.some(d=>id(d.id)===id(summary.drives.current.id)))drives.push(summary.drives.current);
 const matches=drives.map((d,i)=>({d,i,p:arr(d.plays).find(p=>id(p.id)===id(playId))})).filter(x=>x.p);
 if(matches.length!==1)return null;
 const {d,i,p}=matches[0],off=id(d.team?.id);
 if(!teams.has(off)||!d.id||!id(p.id).startsWith(event)||p.scoringPlay===true||invalid.test(words(p)))return null;
 if(arr(summary.scoringPlays).some(x=>id(x.id)===id(p.id)))return null;
 const last=arr(d.plays).filter(x=>x.id&&!administrative.test(words(x))).at(-1);
 if(id(last?.id)!==id(p.id))return null;
 const def=[...teams].find(t=>t!==off);
 const type=String(p.type?.text||'');
 const result=[d.result?.text,d.result?.displayName,d.result?.abbreviation,d.result].filter(x=>typeof x==='string').join(' ');
 const interception=/interception|intercepted/i.test(type)&&/interception|\bINT\b/i.test(result);
 const fumble=/fumble recovery/i.test(type)&&/fumble/i.test(result);
 if(!interception&&!fumble)return null;
 const end=id(p.end?.possessionTeam?.id||p.end?.team?.id||p.possessionTeam?.id);
 const next=drives.slice(i+1).find(x=>id(x.id)!==id(d.id));
 const nextTeam=id(next?.team?.id);
 // Contradictory explicit possession or a next drive by the offense blocks approval.
 if((teams.has(end)&&end!==def)||(teams.has(nextTeam)&&nextTeam!==def))return null;
 if(end!==def&&nextTeam!==def)return null;
 return {id:id(p.id),kind:interception?'interception':'fumble',offense:off,defense:def,evidence:end===def&&nextTeam===def?'end-and-next-drive':end===def?'end-possession':'next-drive',verifiedForDisplay:false};
}
