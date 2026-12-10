"""Dedicated read-only NHL preview relay. No arbitrary URLs or account credentials."""
import json,os,re,time,threading,urllib.request,urllib.error,concurrent.futures
from http.server import ThreadingHTTPServer,BaseHTTPRequestHandler
from urllib.parse import urlsplit
from html.parser import HTMLParser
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
class Handler(BaseHTTPRequestHandler):
    def reply(self,d,status=200):
        raw=json.dumps(d,separators=(",",":")).encode()
        self.send_response(status)
        self.send_header("Content-Type","application/json; charset=utf-8")
        self.send_header("Content-Length",str(len(raw)))
        self.send_header("Cache-Control","no-store")
        self.send_header("Access-Control-Allow-Origin",ORIGIN)
        self.send_header("Vary","Origin")
        self.send_header("X-Content-Type-Options","nosniff")
        self.end_headers()
        try:self.wfile.write(raw)
        except (BrokenPipeError,ConnectionResetError):pass
    def do_GET(self):
        u=urlsplit(self.path)
        if u.path=="/health":return self.reply({"ok":True,"service":"nhl-preview-only"})
        m=re.fullmatch(r"/game/(20\d{8})",u.path)
        if not m or u.query:return self.reply({"error":"Only public gamecenter bundle supported"},404)
        try:
            d=bundle(m[1])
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
