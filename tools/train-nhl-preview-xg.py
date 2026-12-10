"""Train a modest, independently held-out spatial xG model for personal noncommercial use.
Training data: MoneyPuck.com public shot downloads. Not the MoneyPuck model.
Two models: all unblocked attempts with goalie present, and empty-net attempts.
No outcome-derived inputs. Raw coordinate magnitude used for distance/angle.
"""
import csv,io,zipfile,urllib.request,json,math,collections,pathlib
def download(year):
    url=f"https://peter-tanner.com/moneypuck/downloads/shots_{year}.zip"
    req=urllib.request.Request(url,headers={"User-Agent":"ManCaveSportsBook personal hockey analytics"})
    with urllib.request.urlopen(req,timeout=90) as r: data=r.read(150_000_001)
    if len(data)>150_000_000: raise ValueError("archive limit")
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        f=next(n for n in z.namelist() if n.endswith(".csv"))
        with z.open(f) as stream:
            rows=csv.DictReader(io.TextIOWrapper(stream,encoding="utf-8-sig"))
            required={"xCord","yCord","goal","shotOnEmptyNet"}
            if not required.issubset(rows.fieldnames): raise ValueError("Missing required shot fields: "+str(rows.fieldnames))
            for r in rows:
                try:
                    x,y,g,empty=float(r["xCord"]),float(r["yCord"]),int(float(r["goal"])),int(float(r["shotOnEmptyNet"]))
                    if not (math.isfinite(x) and math.isfinite(y) and abs(x)<=100 and abs(y)<=42.5 and g in (0,1) and empty in (0,1)): continue
                    if str(r.get("event","")).upper() not in ("SHOT","MISS","GOAL"): continue
                    if str(r.get("period",""))=="5" and str(r.get("isPlayoffGame","0"))=="0": continue
                    yield (x,y,g,empty)
                except (ValueError,TypeError): continue
def key(x,y,empty):
    dx=89-abs(x); yy=abs(y)
    dist=math.hypot(dx,yy)
    angle=math.degrees(math.atan2(yy,dx))
    return (empty,min(12,int(dist//8)),min(6,int(angle//15)))
def coarse(k):return (k[0],k[1])
counts=collections.defaultdict(lambda:[0,0]); distances=collections.defaultdict(lambda:[0,0]); globalc=collections.defaultdict(lambda:[0,0])
for yr in [2023,2024]:
    n=0
    for x,y,g,e in download(yr):
        k=key(x,y,e)
        for dest,kk in ((counts,k),(distances,coarse(k)),(globalc,e)):
            dest[kk][0]+=1;dest[kk][1]+=g
        n+=1
    print("TRAIN",yr,n)
    if n<60000: raise ValueError("insufficient training sample")
def predict(k):
    gn,gg=globalc[k[0]]
    if not gn: raise ValueError("missing empty net data")
    prior=(gg+1)/(gn+2)
    dn,dg=distances.get(coarse(k),[0,0]); dp=(dg+100*prior)/(dn+100)
    n,g=counts.get(k,[0,0]);return max(.001,min(.999,(g+30*dp)/(n+30)))
model={",".join(map(str,k)):round(predict(k),6) for e in range(2) for d in range(13) for a in range(7) for k in [(e,d,a)]}
loss=base=expected=goals=0.; n=0
for x,y,g,e in download(2025):
    p=predict(key(x,y,e)); gn,gg=globalc[e]; b=(gg+1)/(gn+2)
    loss-=g*math.log(p)+(1-g)*math.log(1-p);base-=g*math.log(b)+(1-g)*math.log(1-b);expected+=p;goals+=g;n+=1
if n<60000 or not loss<base or abs(expected-goals)/max(goals,1)>.12:raise ValueError(f"holdout failed: {n} {loss} {base} {expected} {goals}")
out={"version":1,"source":"Historical shot data: MoneyPuck.com (2023–25 training; 2025–26 holdout)","model":"Man Cave spatial estimate, not official NHL or MoneyPuck xG","trainShots":sum(v[0] for v in globalc.values()),"testShots":n,"testGoals":goals,"testExpected":round(expected,2),"logLoss":round(loss/n,6),"baselineLogLoss":round(base/n,6),"probabilities":model}
pathlib.Path("nhl-preview-xg-model.json").write_text(json.dumps(out,separators=(",",":"))+"\n")
print("PASS_XG_HOLDOUT",json.dumps({k:v for k,v in out.items() if k!="probabilities"}))
