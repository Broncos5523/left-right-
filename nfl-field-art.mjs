import {fieldCatalog} from './nfl-field-catalog.mjs';
export function fieldFor(team,league='NFL'){
 if(league!=='NFL')return null;
 const abbr=String(team?.abbr||'').toUpperCase(),key=({WSH:'WAS',JAC:'JAX',LVR:'LV',LA:'LAR'})[abbr]||abbr;
 return Object.hasOwn(fieldCatalog,key)?fieldCatalog[key]:null;
}
const n=v=>typeof v==='number'&&Number.isFinite(v);
export function viewFor(field,width=1530,height=650){
 const [w,h]=field?.sourceDimensions||[],c=field?.calibration;
 if(!n(w)||!n(h)||w<=0||h<=0||!Array.isArray(c?.yardAnchors)||c.yardAnchors.length!==21||
 !c.yardAnchors.every((v,i,a)=>n(v)&&v>=0&&v<=1&&(!i||v>a[i-1]))||
 !n(c.topSideline)||!n(c.bottomSideline)||c.topSideline<0||c.bottomSideline>1||c.topSideline>=c.bottomSideline)return null;
 // Fill wide broadcast area without stretching; crop only beyond all calibrated playing boundaries.
 const s=Math.max(width/w,height/h),dw=w*s,dh=h*s,x=(width-dw)/2,y=(height-dh)/2;
 if(x+c.yardAnchors[0]*dw<0||x+c.yardAnchors[20]*dw>width||
 y+c.topSideline*dh<0||y+c.bottomSideline*dh>height)return null;
 return {x,y,width:dw,height:dh,top:y+c.topSideline*dh,bottom:y+c.bottomSideline*dh,anchors:c.yardAnchors.map(v=>x+v*dw+0)};
}
export function mapYard(view,yard){
 if(!view||!n(yard)||yard<0||yard>100)return null;
 const i=Math.min(19,Math.floor(yard/5)),f=(yard-i*5)/5;
 return view.anchors[i]+f*(view.anchors[i+1]-view.anchors[i]);
}
export function reportedMarkers(model,view){
 if(model?.phase!=='in'||model.halftime||!view)return {los:null,first:null};
 const position=model.ballSpot?.fromAwayEnd;
 const los=mapYard(view,position);
 const validOwner=model.drive?.side===0||model.drive?.side===1;
 const first=los!==null&&validOwner?mapYard(view,model.drive?.target):null;
 return {los,first};
}
