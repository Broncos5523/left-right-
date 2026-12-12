"""Discovery of official listening pages only. No stream extraction or access bypass.
No candidate is approved for automated analysis. A paid source is excluded unless
the caller explicitly states they already have that entitlement.
"""
import argparse,json
from pathlib import Path
LEAGUES={"nfl","nba","nhl","mlb","cfb","cbb","wnba"}
CATALOG=Path(__file__).resolve().parents[1]/"data"/"broadcast-radio-candidates.json"
def discover(league,away,home,*,in_denver_region=False,existing_entitlements=()):
    if league not in LEAGUES:raise ValueError("unknown league")
    away,home=away.strip().upper(),home.strip().upper()
    if not away or not home or away==home:raise ValueError("two distinct team abbreviations required")
    entries=json.loads(CATALOG.read_text())
    candidates=[];excluded=[];directories=[]
    for e in entries:
        if league not in e["leagues"]:continue
        if e["scope"]=="directory":
            directories.append({**e,"autoConnect":False});continue
        sides=[side for side,team in (("away",away),("home",home)) if team in e.get("teams",[])]
        if e["scope"]=="team" and not sides:continue
        if e["scope"]=="both":sides=["away","home"]
        if e["scope"]=="national":sides=["national"]
        reason=None
        if e["region"]=="denver-100mi" and not in_denver_region:reason="outside-advertised-region"
        elif e["cost"]=="subscription" and e["id"] not in existing_entitlements:reason="no-confirmed-existing-subscription"
        row={**e,"sides":sides,"autoConnect":False,"gameAvailability":"unverified"}
        if reason:excluded.append({**row,"reason":reason});continue
        candidates.append(row)
    order={"free":0,"free-options":1,"free-listening-candidate":2,"check":3,"subscription":4}
    candidates.sort(key=lambda e:(order.get(e["cost"],5),e["region"]=="check",e["id"]))
    return {"league":league,"away":away,"home":home,"candidates":candidates,"excluded":excluded,"researchDirectories":directories,
            "discoveryStatus":"listening-candidates-found" if candidates else "no-listening-candidate-in-registry",
            "automaticProcessingReady":False,"takeoverAuthorized":False,
            "note":"Official listening-page discovery only; verify match coverage, region, rights and media input separately. No IP masking, purchases or credential collection."}
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("league",choices=sorted(LEAGUES));p.add_argument("away");p.add_argument("home");a=p.parse_args()
    print(json.dumps(discover(a.league,a.away,a.home),indent=2))
