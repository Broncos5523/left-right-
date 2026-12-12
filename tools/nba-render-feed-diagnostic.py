"""Read-only snapshot of the production NBA provider's existing shadow audit."""
import argparse,json,re,time,urllib.request
from datetime import datetime,timezone
def read(event):
    if not re.fullmatch(r"\d{5,15}",event):raise ValueError("invalid ESPN event ID")
    url="https://man-cave-realtime-engine.onrender.com/realtime/v1/basketball/"+event
    req=urllib.request.Request(url,headers={"Accept":"text/event-stream","User-Agent":"ManCaveSportsBook/1.0"})
    started=time.monotonic()
    last=None
    with urllib.request.urlopen(req,timeout=12) as response:
        for _ in range(80):
            if time.monotonic()-started>16:break
            line=response.readline(8_000_001)
            if not line:break
            if len(line)>8_000_000:raise ValueError("event exceeds size limit")
            if not line.startswith(b"data: "):continue
            packet=json.loads(line[6:])
            if packet.get("league")!="nba" or str(packet.get("event"))!=event:raise ValueError("wrong game")
            health=packet.get("provider") or {}
            shadow=health.get("nbaCoreShadow") or {}
            records=packet.get("snapshots") or []
            latest=records[-1] if records else {}
            if latest and str(latest.get("summary",{}).get("header",{}).get("id"))!=event:raise ValueError("wrong snapshot game")
            last={"event":event,"observedUTC":datetime.now(timezone.utc).isoformat(),"provider":health,"snapshotSequence":latest.get("seq"),"releaseAt":latest.get("releaseAt"),"httpStatus":response.status,"caveat":"Existing Render shadow counters; not a physical TV latency measurement. One read-only connection."}
            if shadow.get("samples",0)>0:break
    if last is None:raise ValueError("No valid realtime packet")
    return last
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--event",default="401909456");a=p.parse_args()
    try:d=read(a.event)
    except Exception as e:d={"event":a.event,"error":str(e),"caveat":"No latency conclusion"}
    print(json.dumps(d,indent=2),flush=True)
    with open("nba-render-diagnostic.json","w") as f:json.dump(d,f,indent=2)
