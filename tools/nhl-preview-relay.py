"""Dedicated read-only NHL preview relay. No arbitrary URLs or account credentials."""
import json,os,re,time,threading,urllib.request,urllib.error,concurrent.futures
import gzip,zlib,select,socket
from http.server import ThreadingHTTPServer,BaseHTTPRequestHandler
from urllib.parse import urlsplit,parse_qs
from html.parser import HTMLParser
from pathlib import Path
from realtime_transport import accepts_gzip,pilot_key
from datetime import datetime, timedelta, timezone
ORIGIN="https://broncos5523.github.io"
CACHE={}; LOCK=threading.Lock()
def fetch_json(url):
    req=urllib.request.Request(url,headers={"Accept":"application/json","User-Agent":"ManCaveSportsBook-v8l"})
    with urllib.request.urlopen(req,timeout=9) as response:
        raw=response.read(2_500_001)
        if len(raw)>2_500_000: raise ValueError("response size limit")
        return json.loads(raw)
def upstream(id,kind):
    base="https://api-web.nhle.com/v1/gamecenter/"+id+"/"+kind
    for url in [base]:
        try:
            d=fetch_json(url)
            if kind=="right-rail" and isinstance(d.get("teamGameStats"),list) or kind!="right-rail" and str(d.get("id"))==id:return d
        except Exception as e: print("NHL upstream",kind,type(e).__name__,str(e)[:120],flush=True)
    return None
class RowParser(HTMLParser):
    def __init__(self):super().__init__();self.cells=[];self.cell=None
    def handle_starttag(self,tag,attrs):
        if tag in ("td","th"):
            if self.cell is None:self.cell=[]
    def handle_endtag(self,tag):
        if tag in ("td","th") and self.cell is not None:
            self.cells.append(" ".join(" ".join(self.cell).split()));self.cell=None
    def handle_data(self,data):
        if self.cell is not None:self.cell.append(data)
def report_pp(id,season,rail):
    # Exact official NHL game report only; validate adjacent totals against right rail.
    if not re.fullmatch(r"20\d{6}",str(season)):return None
    url="https://www.nhl.com/scores/htmlreports/"+str(season)+"/GS"+id[4:]+".HTM"
    try:
        with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"ManCaveSportsBook personal analytics"}),timeout=6) as r:
            raw=r.read(2_000_001)
        if len(raw)>2_000_000:return None
        parser=RowParser();parser.feed(raw.decode("utf-8",errors="replace"))
        stat=next((x for x in (rail or {}).get("teamGameStats",[]) if x.get("category")=="powerPlay"),None)
        if not stat:return None
        wanted=[str(stat.get("awayValue","")),str(stat.get("homeValue",""))]
        for i,c in enumerate(parser.cells):
            if "Power Plays" not in c or "PPTime" not in c.replace(" ",""):continue
            found=[]
            for value in parser.cells[i+1:i+10]:
                m=re.fullmatch(r"\s*(\d+)\s*[-/]\s*(\d+)\s*(\d{1,2}:\d{2})\s*",value)
                if m:found.append((m[1]+"/"+m[2],m[3]))
            if len(found)>=2 and [f[0] for f in found[:2]]==wanted:return [f[1] for f in found[:2]]
    except Exception as e:print("NHL report unavailable",type(e).__name__,flush=True)
    return None
def bundle(id):
    with LOCK:
        hit=CACHE.get(id)
        if hit and time.monotonic()-hit[0]<6:return hit[1]
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        play,box,rail=pool.map(lambda kind:upstream(id,kind),("play-by-play","boxscore","right-rail"))
    if not play or not isinstance(play.get("plays"),list) or not box or not rail:return None
    pp=report_pp(id,play.get("season"),rail)
    if pp:rail={**rail,"teamGameStats":[*rail["teamGameStats"],{"category":"powerPlayTime","awayValue":pp[0],"homeValue":pp[1]}]}
    d={"play":play,"box":box,"rail":rail}
    with LOCK:
        if len(CACHE)>50:CACHE.clear()
        CACHE[id]=(time.monotonic(),d)
    return d
ALIASES={"SJ":"SJS","LA":"LAK","NJ":"NJD","TB":"TBL","MON":"MTL","WAS":"WSH","VEG":"VGK","UTAH":"UTA","PHX":"ARI"}
MATCH_CACHE={}
def norm_team(v):
    v=str(v or "").upper()
    return ALIASES.get(v,v)
def instant(v):
    return datetime.fromisoformat(str(v).replace("Z","+00:00")).astimezone(timezone.utc)
def espn_game(eid):
    with LOCK:
        cached=MATCH_CACHE.get(eid)
        if cached and time.monotonic()-cached[0]<1800:return cached[1]
    d=fetch_json("https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/summary?event="+eid)
    header=d.get("header") or {}
    if str(header.get("id"))!=eid:return None
    comp=(header.get("competitions") or [{}])[0]
    teams={t.get("homeAway"):norm_team((t.get("team") or {}).get("abbreviation")) for t in comp.get("competitors",[])}
    if not teams.get("away") or not teams.get("home"):return None
    start=instant(comp.get("date") or header.get("date"))
    # NHL game dates are local, so the week beginning the preceding UTC day contains both possible dates.
    day=(start-timedelta(days=1)).date().isoformat()
    sched=fetch_json("https://api-web.nhle.com/v1/schedule/"+day)
    matches=[]
    for week in sched.get("gameWeek",[]):
        for g in week.get("games",[]):
            if norm_team((g.get("awayTeam") or {}).get("abbrev"))!=teams["away"] or norm_team((g.get("homeTeam") or {}).get("abbrev"))!=teams["home"]:continue
            try:delta=abs((instant(g.get("startTimeUTC"))-start).total_seconds())
            except (TypeError,ValueError):continue
            if delta<=6*3600:matches.append((delta,str(g.get("id"))))
    matches=sorted(set(matches))
    if not matches or (len(matches)>1 and matches[0][0]==matches[1][0]) or not re.fullmatch(r"20\d{8}",matches[0][1]):return None
    gid=matches[0][1]
    with LOCK:
        if len(MATCH_CACHE)>100:MATCH_CACHE.clear()
        MATCH_CACHE[eid]=(time.monotonic(),gid)
    return gid
# Shared scoreboard/play-by-play snapshots for all seven leagues.
# Read-only; one upstream fetch per game per interval; bounded replay journal.
SPORTS={"nhl":"hockey/nhl","nfl":"football/nfl","cfb":"football/college-football","nba":"basketball/nba","cbb":"basketball/mens-college-basketball","wnba":"basketball/wnba","mlb":"baseball/mlb"}
SYNC_LOCKS={};SYNC_CACHE={};SYNC_GUARD=threading.Lock()
SYNC_INTERVAL=4.0
SYNC_LEAD_MS=6500
# Shadow engine is isolated from existing release timing and TV routes.
from realtime_engine import RealtimeJournal
REALTIME=RealtimeJournal()
from realtime_providers import ProviderRouter
REALTIME_ROUTER=ProviderRouter(fetch_json,REALTIME)
STREAM_SLOTS=threading.BoundedSemaphore(12)
def compact_summary(d,league):
    keys=("header","boxscore","scoringPlays","drives","plays") if league in ("nfl","cfb") else ("header","boxscore","scoringPlays","plays")
    return {k:d[k] for k in keys if k in d}
def shared_snapshot(league,eid,journal=False,since=0):
    key=(league,eid)
    with SYNC_GUARD:
        if key not in SYNC_LOCKS:
            if len(SYNC_LOCKS)>=24:
                for old in list(SYNC_LOCKS):
                    if old!=key and not SYNC_LOCKS[old].locked():
                        SYNC_LOCKS.pop(old,None);SYNC_CACHE.pop(old,None);break
            if len(SYNC_LOCKS)>=24:raise ValueError("busy")
            SYNC_LOCKS[key]=threading.Lock()
        lock=SYNC_LOCKS[key]
        # Acquire under guard to prevent eviction of a lock while a request is using it.
        lock.acquire()
    try:
        previous=SYNC_CACHE.get(key)
        if not previous or time.monotonic()-previous["fetched"]>=SYNC_INTERVAL:
            d=fetch_json("https://site.api.espn.com/apis/site/v2/sports/"+SPORTS[league]+"/summary?event="+eid)
            if str((d.get("header") or {}).get("id"))!=eid:raise ValueError("wrong event")
            observed=int(time.time()*1000)
            if previous:observed=max(observed,previous["latest"]["seq"]+1)
            latest={"seq":observed,"releaseAt":observed+SYNC_LEAD_MS,"summary":d}
            history=(previous["history"] if previous else [])+[{"seq":observed,"releaseAt":observed+SYNC_LEAD_MS,"summary":compact_summary(d,league)}]
            previous={"latest":latest,"history":history[-6:],"fetched":time.monotonic()}
            SYNC_CACHE[key]=previous
        latest=previous["latest"]
        if journal:
            records=[x for x in previous["history"] if x["seq"]>since] if since else previous["history"][-1:]
            return {"league":league,"event":eid,"serverNow":int(time.time()*1000),"latestSeq":latest["seq"],"snapshots":records}
        return {"league":league,"event":eid,"serverNow":int(time.time()*1000),**latest}
    finally:lock.release()
class Handler(BaseHTTPRequestHandler):
    def reply(self,d,status=200):
        raw=json.dumps(d,separators=(",",":")).encode()
        compressed=accepts_gzip(self.headers.get("Accept-Encoding"))
        if compressed:raw=gzip.compress(raw,mtime=0)
        self.send_response(status)
        self.send_header("Content-Type","application/json; charset=utf-8")
        self.send_header("Content-Length",str(len(raw)))
        if compressed:self.send_header("Content-Encoding","gzip")
        self.send_header("Cache-Control","no-store")
        self.send_header("Access-Control-Allow-Origin",ORIGIN)
        self.send_header("Vary","Origin, Accept-Encoding")
        self.send_header("X-Content-Type-Options","nosniff")
        self.end_headers()
        try:self.wfile.write(raw)
        except (BrokenPipeError,ConnectionResetError):pass
    def realtime_stream(self,league,eid,pilot=False):
        # Bounded SSE connections. Existing shared fetch lock/cache deduplicates
        # upstream reads; active readers receive the same centralized event IDs.
        if not STREAM_SLOTS.acquire(blocking=False):
            return self.reply({"error":"stream capacity reached"},503)
        compressor=None
        try:
            params=parse_qs(urlsplit(self.path).query)
            raw=self.headers.get("Last-Event-ID") or params.get("since",[None])[0]
            if raw is not None and not re.fullmatch(r"\d{1,16}",str(raw)):
                return self.reply({"error":"invalid cursor"},400)
            since=int(raw) if raw is not None else None
            REALTIME_ROUTER.poll(league,eid)
            self.send_response(200)
            self.send_header("Content-Type","text/event-stream; charset=utf-8")
            self.send_header("Cache-Control","no-cache, no-transform")
            self.send_header("Access-Control-Allow-Origin",ORIGIN)
            self.send_header("X-Accel-Buffering","no")
            if accepts_gzip(self.headers.get("Accept-Encoding")):
                compressor=zlib.compressobj(wbits=31)
                self.send_header("Content-Encoding","gzip")
            self.send_header("Vary","Origin, Accept-Encoding")
            self.end_headers()
            self.connection.settimeout(5)
            deadline=time.monotonic()+300
            first=True;last_sent=-1e30;last_key=None
            while time.monotonic()<deadline:
                try:
                    # Quiet streams still release their slot promptly when the
                    # viewer changes games or closes the receiver.
                    if select.select([self.connection],[],[],0)[0] and not self.connection.recv(1,socket.MSG_PEEK):break
                    health=REALTIME_ROUTER.poll(league,eid)
                    if pilot:
                        records=REALTIME_ROUTER.snapshots(league,eid,since)
                        if first and not records:records=REALTIME_ROUTER.snapshots(league,eid)
                        if records:since=records[-1]["seq"]
                        packet={"league":league,"event":eid,"serverNow":int(time.time()*1000),"snapshots":records,"provider":health,
                                "baseline":first,"snapshotValidatedAt":health.get("lastSuccessAt")}
                    else:
                        packet=REALTIME.read(league,eid,since)
                        packet["provider"]=health
                        since=packet["cursor"]
                    data=json.dumps(packet,separators=(",",":"))
                    key=pilot_key(packet) if pilot else None
                    if not pilot or first or records or key!=last_key or time.monotonic()-last_sent>=5:
                        raw=("id: "+str(since or 0)+"\nevent: "+(("basketball" if league in ("nba","cbb","wnba") else "baseball" if league=="mlb" else "football") if pilot else "shadow")+"\ndata: "+data+"\n\n").encode()
                        if compressor:raw=compressor.compress(raw)+compressor.flush(zlib.Z_SYNC_FLUSH)
                        self.wfile.write(raw);self.wfile.flush()
                        first=False;last_sent=time.monotonic();last_key=key
                except (BrokenPipeError,ConnectionResetError,TimeoutError):
                    break
                except Exception:
                    break
                time.sleep(1)
        finally:
            if compressor:
                try:self.wfile.write(compressor.flush(zlib.Z_FINISH));self.wfile.flush()
                except (BrokenPipeError,ConnectionResetError,TimeoutError):pass
            STREAM_SLOTS.release()
    def do_GET(self):
        u=urlsplit(self.path)
        # Dedicated read-only upper basketball receiver; existing routes unchanged.
        upper_summary=re.fullmatch(r"/upper-tv/summary/(nba|cbb|wnba)/(\d{5,15})",u.path)
        if upper_summary:
            try:
                packet=shared_snapshot(upper_summary[1],upper_summary[2])
                summary=packet["summary"]
                if str((summary.get("header") or {}).get("id"))!=upper_summary[2] or not (summary.get("header") or {}).get("competitions"):raise ValueError("invalid game")
                return self.reply(summary)
            except Exception as e:
                print("Upper TV summary",type(e).__name__,flush=True)
                return self.reply({"error":"Selected game feed unavailable"},503)
        upper_files={
            "/upper-tv/virtual-playing-surface-review-v2.html":("virtual-playing-surface-review-v2.html","text/html; charset=utf-8"),
            "/upper-tv/virtual-playing-surface-model-v2.mjs":("virtual-playing-surface-model-v2.mjs","text/javascript; charset=utf-8"),
            "/upper-tv/football-personnel.js":("football-personnel.js","text/javascript; charset=utf-8"),
            "/upper-tv/upper-summary-feed.mjs":("upper-summary-feed.mjs","text/javascript; charset=utf-8"),
        }
        if u.path in upper_files:
            filename,ctype=upper_files[u.path]
            raw=(Path(__file__).resolve().parents[1]/"upper-tv-cloud"/filename).read_bytes()
            self.send_response(200)
            self.send_header("Content-Type",ctype)
            self.send_header("Content-Length",str(len(raw)))
            self.send_header("Cache-Control","no-store")
            self.send_header("X-Content-Type-Options","nosniff")
            self.send_header("Content-Security-Policy","frame-ancestors https://broncos5523.github.io 'self'")
            self.end_headers()
            try:self.wfile.write(raw)
            except (BrokenPipeError,ConnectionResetError):pass
            return
        if u.path=="/health":return self.reply({"ok":True,"service":"nhl-preview-only"})
        if u.path in ("/realtime/v1/dashboard","/realtime/v1/client.js"):
            filename,ctype=("realtime-sync-intelligence-preview.html","text/html; charset=utf-8") if u.path.endswith("/dashboard") else ("realtime-shadow-client-v1.js","application/javascript; charset=utf-8")
            raw=(Path(__file__).resolve().parents[1]/filename).read_bytes()
            self.send_response(200)
            self.send_header("Content-Type",ctype)
            self.send_header("Content-Length",str(len(raw)))
            self.send_header("Cache-Control","no-store")
            self.send_header("X-Content-Type-Options","nosniff")
            self.end_headers()
            try:self.wfile.write(raw)
            except (BrokenPipeError,ConnectionResetError):pass
            return
        if u.path=="/realtime/v1/clock":return self.reply({"serverNow":int(time.time()*1000)})
        pilot=re.fullmatch(r"/realtime/v1/football/(\d{5,15})",u.path)
        if pilot:return self.realtime_stream("nfl",pilot[1],True)
        basketball=re.fullmatch(r"/realtime/v1/basketball/(\d{5,15})",u.path)
        if basketball:return self.realtime_stream("nba",basketball[1],True)
        college=re.fullmatch(r"/realtime/v1/college-basketball/(\d{5,15})",u.path)
        if college:return self.realtime_stream("cbb",college[1],True)
        women=re.fullmatch(r"/realtime/v1/wnba/(\d{5,15})",u.path)
        if women:return self.realtime_stream("wnba",women[1],True)
        college_football=re.fullmatch(r"/realtime/v1/college-football/(\d{5,15})",u.path)
        if college_football:return self.realtime_stream("cfb",college_football[1],True)
        baseball=re.fullmatch(r"/realtime/v1/baseball/(\d{5,15})",u.path)
        if baseball:return self.realtime_stream("mlb",baseball[1],True)
        stream=re.fullmatch(r"/realtime/v1/(nhl|nfl|cfb|nba|cbb|wnba|mlb)/(\d{5,15})",u.path)
        if stream:return self.realtime_stream(stream[1],stream[2])
        sync=re.fullmatch(r"/(sync|fx)/(nhl|nfl|cfb|nba|cbb|wnba|mlb)/(\d{5,15})",u.path)
        if sync:
            try:
                params=parse_qs(u.query)
                since=int(params.get("since",["0"])[0])
                if since<0 or since>10**15:raise ValueError("invalid cursor")
                return self.reply(shared_snapshot(sync[2],sync[3],sync[1]=="fx",since))
            except Exception as e:print("Shared sports feed",type(e).__name__,str(e)[:120],flush=True);return self.reply({"error":"Shared sports feed unavailable"},503)
        m=re.fullmatch(r"/game/(20\d{8})",u.path)
        e=re.fullmatch(r"/espn/(\d{5,15})",u.path)
        if (not m and not e) or u.query:return self.reply({"error":"Only public gamecenter bundle supported"},404)
        try:
            gid=m[1] if m else espn_game(e[1])
            if not gid:return self.reply({"error":"No verified NHL game match"},404)
            d=bundle(gid)
            if d and e:d={**d,"espnId":e[1]}
            return self.reply(d if d else {"error":"Official NHL unavailable"},200 if d else 503)
        except Exception as e:print(type(e).__name__,str(e)[:120],flush=True);return self.reply({"error":"Feed unavailable"},503)
    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin",ORIGIN)
        self.send_header("Access-Control-Allow-Methods","GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers","Accept")
        self.end_headers()
    def do_POST(self):self.reply({"error":"Read only"},405)
if __name__=="__main__":
    ThreadingHTTPServer(("0.0.0.0",int(os.environ.get("PORT","10000"))),Handler).serve_forever()
