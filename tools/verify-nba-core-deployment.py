"""Read-only production capability smoke test; no Firebase writes or TV changes."""
import json,time,urllib.request
BASE="https://man-cave-realtime-engine.onrender.com"
EVENT="401909456"
def request(path,accept="application/json"):
    return urllib.request.urlopen(urllib.request.Request(BASE+path,headers={"Accept":accept,"Cache-Control":"no-cache"}),timeout=10)
def check():
    with request("/health") as r:
        assert json.load(r).get("ok") is True
    with request("/realtime/v1/clock") as r:
        clock=json.load(r)
        assert isinstance(clock.get("serverNow"),(int,float))
    with request("/realtime/v1/basketball/"+EVENT,"text/event-stream") as r:
        for _ in range(50):
            line=r.readline(8000001)
            if not line:break
            if len(line)>8000000:raise ValueError("Oversized packet")
            if not line.startswith(b"data: "):continue
            p=json.loads(line[6:])
            assert p["league"]=="nba" and str(p["event"])==EVENT
            health=p.get("provider",{})
            shadow=health.get("nbaCoreShadow",{})
            snapshots=p.get("snapshots",[])
            phase=None
            for x in snapshots:
                assert str(x["summary"]["header"]["id"])==EVENT
                phase=x["summary"]["header"]["competitions"][0]["status"]["type"]["state"]
                assert x["releaseAt"]>=x["seq"]
            if isinstance(shadow.get("earlyBasketEvents"),list) and isinstance(shadow.get("earlySubstitutionEvents"),list):
                print(json.dumps({"result":"CAPABILITY VERIFIED","event":EVENT,"phase":phase,"provider":health.get("source"),"samples":shadow.get("samples"),"earlyBaskets":len(shadow["earlyBasketEvents"]),"earlySubstitutions":len(shadow["earlySubstitutionEvents"]),"authoritativeSnapshots":len(snapshots)}),flush=True)
                return True
            if phase=="post":
                print("Game is final: live-event capability requires a new active game if the shadow audit is inactive.",flush=True)
                return False
            if shadow.get("mode")=="inactive":continue
            return False
    return False
if __name__=="__main__":
    for attempt in range(6):
        try:
            if check():break
        except Exception as e:print("Probe",attempt+1,type(e).__name__,str(e)[:160],flush=True)
        time.sleep(10)
    else:raise SystemExit("INCONCLUSIVE: upgraded live event capability not observed; do not claim live verification.")
