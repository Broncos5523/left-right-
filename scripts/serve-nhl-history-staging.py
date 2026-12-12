#!/usr/bin/env python3
"""Loopback-only staging HTTP adapter for the historical NHL query contract."""
import argparse,importlib.util,json,pathlib,sqlite3,threading,urllib.error,urllib.parse,urllib.request
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
spec=importlib.util.spec_from_file_location("history_query",pathlib.Path(__file__).with_name("query-nhl-history-staging.py"))
contract=importlib.util.module_from_spec(spec);spec.loader.exec_module(contract)
ROUTES={"team-stats":{"id","gameType","seasonStart","limit","offset"},"player-games":{"id","teamId","gameType","seasonStart","limit","offset"},"search":{"q","kind","limit","offset"},"player":{"id","gameType","seasonStart","limit","offset"},"team":{"id","gameType","seasonStart","limit","offset"},"game":{"id","limit","offset"},"leaders":{"metric","role","teamId","gameType","seasonStart","limit","offset"}}
class Server(ThreadingHTTPServer):
    daemon_threads=True
    def __init__(self,port,db):
        self.db=db.resolve(strict=True)
        super().__init__(("127.0.0.1",port),Handler)
class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def send_json(self,status,obj):
        b=json.dumps(obj,ensure_ascii=False,allow_nan=False).encode("utf-8")
        self.send_response(status);self.send_header("Content-Type","application/json; charset=utf-8");self.send_header("Content-Length",str(len(b)));self.send_header("Cache-Control","no-store");self.send_header("X-Content-Type-Options","nosniff");self.end_headers();self.wfile.write(b)
    def do_GET(self):
        if len(self.path)>2048:return self.send_json(414,{"error":"Request too long"})
        try:
            u=urllib.parse.urlsplit(self.path)
            if u.scheme or u.netloc or u.fragment:raise ValueError("Invalid request target")
            if u.path=="/health" and not u.query:
                with contract.connect(self.server.db) as c:
                    y=c.execute("SELECT MIN(season_start),MAX(season_start),COUNT(*) FROM games").fetchone()
                return self.send_json(200,{"status":"ok","staging":True,"productionDeployed":False,"firstSeasonStart":y[0],"lastSeasonStart":y[1],"sourceGames":y[2]})
            prefix="/v1/nhl/"
            if not u.path.startswith(prefix) or u.path[len(prefix):] not in ROUTES:return self.send_json(404,{"error":"Unknown route"})
            op=u.path[len(prefix):]
            pairs=urllib.parse.parse_qsl(u.query,keep_blank_values=True,strict_parsing=True,max_num_fields=12)
            p=dict(pairs)
            if len(p)!=len(pairs) or set(p)-ROUTES[op]:raise ValueError("Unknown or duplicate query parameter")
            with contract.connect(self.server.db) as c:result=contract.query(c,op,**p)
            return self.send_json(404 if result.get("coverage")=="not-found" else 200,result)
        except (ValueError,KeyError,TypeError) as e:return self.send_json(400,{"error":"Invalid query","detail":str(e)})
        except sqlite3.Error:return self.send_json(503,{"error":"Staging database unavailable"})
    def do_POST(self):self.send_json(405,{"error":"Read-only interface"})
    do_PUT=do_POST
    do_DELETE=do_POST
    do_PATCH=do_POST
def tests(db):
    server=Server(0,db);thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
    base=f"http://127.0.0.1:{server.server_port}"
    def request(path,expected=200,method="GET"):
        req=urllib.request.Request(base+path,method=method)
        try:
            with urllib.request.urlopen(req,timeout=10) as r:status=r.status;data=json.load(r);assert r.headers.get("Cache-Control")=="no-store"
        except urllib.error.HTTPError as e:status=e.code;data=json.load(e)
        assert status==expected,(path,status,expected,data);return data
    try:
        health=request("/health");assert health["sourceGames"]>0 and health["firstSeasonStart"]==1917 and health["lastSeasonStart"]>=1936
        player=request("/v1/nhl/search?q=Frank")["data"][0]
        assert request("/v1/nhl/player?id="+player["entity_id"])["data"]
        assert request("/v1/nhl/player-games?id="+player["entity_id"]+"&limit=2")["data"]
        team=request("/v1/nhl/search?kind=team&q=Boston")["data"][0]
        games=request("/v1/nhl/team?id="+team["entity_id"])["data"];assert games
        assert request("/v1/nhl/team-stats?id="+team["entity_id"])["data"]
        assert request("/v1/nhl/game?id="+games[0]["game_id"])["data"]["facts"]
        f=request("/v1/nhl/game?id=1917020035")["data"];assert not f["facts"] and f["game"]["coverage_status"]=="forfeit_not_played"
        assert len(request("/v1/nhl/leaders?limit=10")["data"])==10
        request("/v1/nhl/game?id=9999999999",404)
        request("/v1/nhl/player",400)
        request("/v1/nhl/search?q=Frank&q=Joe",400)
        request("/v1/nhl/search?q=Frank&unknown=1",400)
        request("/v1/nhl/player?id=1&gameType=99",400)
        request("/unknown",404)
        request("/v1/nhl/game?id=1917020035",405,"POST")
        assert request("/v1/nhl/search?q="+urllib.parse.quote("%' OR 1=1 --"))["data"]==[]
        assert request("/v1/nhl/search?q=Frank&limit=1000")["limit"]==100
        print("NHL_STAGING_HTTP_TEST",json.dumps({"databaseSeasonStarts":[health["firstSeasonStart"],health["lastSeasonStart"]],"passed":18,"routes":["health","search","player","team","game","leaders","team-stats","player-games"],"sourceGames":health["sourceGames"],"loopbackOnly":True,"productionDeployed":False}),flush=True)
    finally:server.shutdown();server.server_close();thread.join(timeout=5)
def main():
    ap=argparse.ArgumentParser();ap.add_argument("--db",type=pathlib.Path,default=contract.DEFAULT);ap.add_argument("--port",type=int,default=8765);ap.add_argument("--self-test",action="store_true");a=ap.parse_args()
    if a.self_test:tests(a.db)
    else:
        with Server(a.port,a.db) as s:s.serve_forever()
if __name__=="__main__":main()
