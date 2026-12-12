"""Bounded asynchronous NBA source audit; never delays or changes production snapshots."""
from concurrent.futures import ThreadPoolExecutor
from threading import Lock
from collections import OrderedDict
from datetime import datetime
from zoneinfo import ZoneInfo
from time import monotonic
from nba_core_candidates import early_baskets,early_substitutions
from realtime_engine import now_ms

def ids(plays,event):
    return {str(p.get("id")) for p in plays if isinstance(p,dict) and str(p.get("id","")).isdigit() and str(p.get("id")).startswith(event)}

class NBACoreShadow:
    def __init__(self,fetch,core_fetch,clock=now_ms,interval=4):
        self.fetch=fetch
        self.core_fetch=core_fetch
        self.clock=clock
        self.interval=interval
        self.guard=Lock()
        self.pool=ThreadPoolExecutor(max_workers=1,thread_name_prefix="nba-shadow")
        self.games=OrderedDict()
        self.inflight=False
    def observe(self,event,summary):
        comp=(summary.get("header",{}).get("competitions") or [{}])[0]
        if comp.get("status",{}).get("type",{}).get("state")!="in":return
        date=comp.get("date") or summary.get("header",{}).get("date")
        if not date:return
        try:day=datetime.fromisoformat(date.replace("Z","+00:00")).astimezone(ZoneInfo("America/New_York")).strftime("%Y%m%d")
        except (TypeError,ValueError,AttributeError):return
        now=self.clock()
        known=ids(summary.get("plays",[]),event)
        with self.guard:
            if event not in self.games:
                if len(self.games)>=8:self.games.popitem(last=False)
                self.games[event]={"summary":{},"core":{},"baseline":set(known),"ready":False,"matched":{},"candidates":{},"candidateEvents":OrderedDict(),"subEvents":OrderedDict(),"subSeen":set(),"lastAttempt":-1e30,"samples":0,"error":None}
            s=self.games[event];self.games.move_to_end(event)
            for k in known:s["summary"].setdefault(k,now)
            self._match(s)
            if self.inflight or monotonic()-s["lastAttempt"]<self.interval:return
            s["lastAttempt"]=monotonic();self.inflight=True
        self.pool.submit(self._sample,event,day,summary,s)
    def _match(self,s):
        if not s["ready"]:return
        for k in s["summary"].keys()&s["core"].keys()-s["baseline"]:
            if k not in s["matched"]:
                s["matched"][k]=s["summary"][k]-s["core"][k]
    def _sample(self,event,day,summary,s):
        try:
            with ThreadPoolExecutor(max_workers=2) as pool:
                def timed_core():
                    items=self.core_fetch(self.fetch,event,"nba")
                    return items,self.clock()
                a=pool.submit(timed_core)
                b=pool.submit(self.fetch,"https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates="+day+"&limit=30")
                items,at=a.result();board=b.result()
            known=ids(items,event)
            with self.guard:
                if not known:raise ValueError("No verified NBA Core plays")
                if not s["ready"]:
                    s["baseline"].update(known)
                    s["baseline"].update(s["summary"])
                    s["ready"]=True
                for k in known:s["core"].setdefault(k,at)
                candidates=early_baskets(summary,board,items,s["baseline"],self.clock())
                for c in candidates:
                    cid=c["id"]
                    if cid not in s["candidates"]:
                        s["candidates"][cid]=at
                        # Independent, bounded early-event channel. Snapshot/boxscore
                        # remains authoritative and is never modified here.
                        s["candidateEvents"][cid]={**c,"observedAt":at,"releaseAt":at+2000,"expiresAt":at+10000}
                for cid,record in list(s["candidateEvents"].items()):
                    if record["expiresAt"]<=self.clock():s["candidateEvents"].pop(cid,None)
                while len(s["candidateEvents"])>12:s["candidateEvents"].popitem(last=False)
                for c in early_substitutions(summary,items,s["baseline"],self.clock()):
                    cid=c["id"]
                    if cid not in s["subSeen"]:
                        s["subSeen"].add(cid)
                        s["subEvents"][cid]={**c,"observedAt":at,"releaseAt":at+2000,"expiresAt":at+10000}
                for cid,record in list(s["subEvents"].items()):
                    if record["expiresAt"]<=self.clock():s["subEvents"].pop(cid,None)
                while len(s["subEvents"])>12:s["subEvents"].popitem(last=False)
                self._match(s);s["samples"]+=1;s["error"]=None
        except Exception as e:
            with self.guard:s["error"]=(type(e).__name__+": "+str(e))[:160]
        finally:
            with self.guard:self.inflight=False
    def status(self,event):
        with self.guard:
            s=self.games.get(event)
            if not s:return {"mode":"inactive"}
            matched=list(s["matched"].values())
            return {"mode":"shadow","samples":s["samples"],"matchedPlays":len(matched),"coreEarlier":sum(x>0 for x in matched),"summaryEarlier":sum(x<0 for x in matched),"maxCoreLeadMs":max([0]+matched),"scoreboardConfirmedCandidates":len(s["candidates"]),"earlyBasketEvents":[e for e in s["candidateEvents"].values() if e["expiresAt"]>self.clock()],"earlySubstitutionEvents":[e for e in s["subEvents"].values() if e["expiresAt"]>self.clock()],"error":s["error"]}
