"""Exercise the real HTTP/SSE endpoint with three independent simulated TVs.
No live upstream calls and no Firebase writes. All test events are synthetic.
"""
import json, sys, time, threading, unittest, urllib.request
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from importlib.util import spec_from_file_location, module_from_spec
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools"))
from realtime_engine import RealtimeJournal
from realtime_providers import ProviderRouter
spec=spec_from_file_location("relay_under_test",Path(__file__).resolve().parents[1]/"tools"/"nhl-preview-relay.py")
relay=module_from_spec(spec)
spec.loader.exec_module(relay)
EVENT="401873109"
def snapshot(plays):
    return {"header":{"id":EVENT,"competitions":[{"status":{"type":{"state":"in"}}}]},"plays":plays}

def read_packet(response):
    packet={}
    while True:
        line=response.readline()
        if not line:raise EOFError("stream closed before event")
        line=line.decode().rstrip("\r\n")
        if not line:
            if "data" in packet:return json.loads(packet["data"])
            continue
        if ": " in line:
            k,v=line.split(": ",1);packet[k]=v

class StreamTests(unittest.TestCase):
    def test_three_receivers_same_release_and_reconnect(self):
        source={"plays":[]}
        lock=threading.Lock()
        calls=[]
        def fake_fetch(url):
            with lock:
                calls.append(url)
                return snapshot(list(source["plays"]))
        relay.REALTIME=RealtimeJournal()
        relay.REALTIME_ROUTER=ProviderRouter(fake_fetch,relay.REALTIME,interval=0.15)
        server=relay.ThreadingHTTPServer(("127.0.0.1",0),relay.Handler)
        worker=threading.Thread(target=server.serve_forever,daemon=True)
        worker.start()
        base="http://127.0.0.1:"+str(server.server_port)+"/realtime/v1/nfl/"+EVENT
        def connect(cursor=None):
            req=urllib.request.Request(base,headers={} if cursor is None else {"Last-Event-ID":str(cursor)})
            return urllib.request.urlopen(req,timeout=6)
        clients=[]
        try:
            for _ in range(3):
                response=connect()
                clients.append(response)
                self.assertIn("text/event-stream",response.headers["Content-Type"])
            baseline=[read_packet(c) for c in clients]
            self.assertTrue(all(not b["events"] for b in baseline))
            with lock:
                source["plays"].append({"id":"int-1","type":{"text":"Pass Interception Return"},"text":"Pass intercepted by defender"})
            def next_event(c):
                for _ in range(5):
                    p=read_packet(c)
                    if p["events"]:return p
                raise AssertionError("No candidate received")
            with ThreadPoolExecutor(max_workers=3) as pool:
                packets=list(pool.map(next_event,clients))
            events=[p["events"][0] for p in packets]
            self.assertEqual(len({e["id"] for e in events}),1)
            self.assertEqual(len({e["releaseAt"] for e in events}),1)
            self.assertEqual(len({e["observedAt"] for e in events}),1)
            self.assertEqual(events[0]["kind"],"interception")
            self.assertTrue(all(e["verification"]=="candidate" for e in events))
            self.assertEqual(events[0]["releaseAt"]-events[0]["observedAt"],2000)
            with connect(baseline[0]["cursor"]) as resumed:
                replay=read_packet(resumed)
                self.assertEqual([e["id"] for e in replay["events"]],[events[0]["id"]])
            with connect(packets[0]["cursor"]) as current:
                self.assertEqual(read_packet(current)["events"],[])
            with connect() as newcomer:
                self.assertEqual(read_packet(newcomer)["events"],[])
            print("PASS actual SSE three clients: same play ID, same wall-clock release, reconnect recovery, no new-client replay",flush=True)
        finally:
            for c in clients:c.close()
            server.shutdown()
            server.server_close()

    def test_nfl_pilot_snapshots_shared_release(self):
        source={"plays":[]}
        def fake_fetch(url):return snapshot(list(source["plays"]))
        relay.REALTIME=RealtimeJournal()
        relay.REALTIME_ROUTER=ProviderRouter(fake_fetch,relay.REALTIME,interval=0.1)
        server=relay.ThreadingHTTPServer(("127.0.0.1",0),relay.Handler)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        url="http://127.0.0.1:"+str(server.server_port)+"/realtime/v1/football/"+EVENT
        clients=[]
        try:
            for i in range(3):
                clients.append(urllib.request.urlopen(url,timeout=6))
            baseline=[read_packet(c) for c in clients]
            self.assertTrue(all(p["snapshots"] for p in baseline))
            source["plays"].append({"id":"int2","type":{"text":"Pass Interception Return"}})
            def receive(c):
                for i in range(6):
                    p=read_packet(c)
                    for snap in p["snapshots"]:
                        if snap["summary"]["plays"]:return snap
                raise AssertionError("No new snapshot")
            with ThreadPoolExecutor(max_workers=3) as pool:
                records=list(pool.map(receive,clients))
            self.assertEqual(len({p["seq"] for p in records}),1)
            self.assertEqual(len({p["releaseAt"] for p in records}),1)
            self.assertEqual(records[0]["releaseAt"]-records[0]["seq"],2000)
            self.assertEqual(records[0]["summary"]["plays"][0]["id"],"int2")
        finally:
            for c in clients:c.close()
            server.shutdown();server.server_close()


    def test_nba_three_receivers_shared_snapshot(self):
        event="401999123"
        data={"header":{"id":event,"competitions":[{"status":{"type":{"state":"in"}}}]},"plays":[],"boxscore":{"players":[]},"winprobability":[{"homeWinPercentage":0.6}]}
        relay.REALTIME=RealtimeJournal()
        relay.REALTIME_ROUTER=ProviderRouter(lambda url:data,relay.REALTIME,interval=10)
        server=relay.ThreadingHTTPServer(("127.0.0.1",0),relay.Handler)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        url="http://127.0.0.1:"+str(server.server_port)+"/realtime/v1/basketball/"+event
        clients=[]
        try:
            for i in range(3):clients.append(urllib.request.urlopen(url,timeout=6))
            packets=[read_packet(c) for c in clients]
            snapshots=[p["snapshots"][0] for p in packets]
            self.assertEqual(len({s["seq"] for s in snapshots}),1)
            self.assertEqual(len({s["releaseAt"] for s in snapshots}),1)
            self.assertTrue(all(p["league"]=="nba" and p["event"]==event for p in packets))
            self.assertTrue(all(s["summary"]["winprobability"]==data["winprobability"] for s in snapshots))
        finally:
            for c in clients:c.close()
            server.shutdown();server.server_close()

    def test_cbb_three_receivers_shared_snapshot(self):
        event="401999124"
        data={"header":{"id":event,"competitions":[{"status":{"type":{"state":"in"}}}]},"plays":[],"boxscore":{"players":[]},"winprobability":[{"homeWinPercentage":0.6}]}
        relay.REALTIME=RealtimeJournal()
        relay.REALTIME_ROUTER=ProviderRouter(lambda url:data,relay.REALTIME,interval=10)
        server=relay.ThreadingHTTPServer(("127.0.0.1",0),relay.Handler)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        url="http://127.0.0.1:"+str(server.server_port)+"/realtime/v1/college-basketball/"+event
        clients=[]
        try:
            for i in range(3):clients.append(urllib.request.urlopen(url,timeout=6))
            packets=[read_packet(c) for c in clients]
            snapshots=[p["snapshots"][0] for p in packets]
            self.assertEqual(len({s["seq"] for s in snapshots}),1)
            self.assertEqual(len({s["releaseAt"] for s in snapshots}),1)
            self.assertTrue(all(p["league"]=="cbb" and p["event"]==event for p in packets))
            self.assertTrue(all(s["summary"]["winprobability"]==data["winprobability"] for s in snapshots))
        finally:
            for c in clients:c.close()
            server.shutdown();server.server_close()

    def test_wnba_three_receivers_shared_snapshot(self):
        event="401999125"
        data={"header":{"id":event,"competitions":[{"status":{"type":{"state":"in"}}}]},"plays":[],"boxscore":{"players":[]},"winprobability":[{"homeWinPercentage":0.6}]}
        relay.REALTIME=RealtimeJournal()
        relay.REALTIME_ROUTER=ProviderRouter(lambda url:data,relay.REALTIME,interval=10)
        server=relay.ThreadingHTTPServer(("127.0.0.1",0),relay.Handler)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        url="http://127.0.0.1:"+str(server.server_port)+"/realtime/v1/wnba/"+event
        clients=[]
        try:
            for i in range(3):clients.append(urllib.request.urlopen(url,timeout=6))
            packets=[read_packet(c) for c in clients]
            snapshots=[p["snapshots"][0] for p in packets]
            self.assertEqual(len({s["seq"] for s in snapshots}),1)
            self.assertEqual(len({s["releaseAt"] for s in snapshots}),1)
            self.assertTrue(all(p["league"]=="wnba" and p["event"]==event for p in packets))
            self.assertTrue(all(s["summary"]["winprobability"]==data["winprobability"] for s in snapshots))
        finally:
            for c in clients:c.close()
            server.shutdown();server.server_close()

    def test_cfb_three_receivers_shared_snapshot(self):
        event="401999126"
        data={"header":{"id":event,"competitions":[{"status":{"type":{"state":"in"}}}]},"plays":[],"boxscore":{"players":[]},"winprobability":[{"homeWinPercentage":0.6}]}
        relay.REALTIME=RealtimeJournal()
        relay.REALTIME_ROUTER=ProviderRouter(lambda url:data,relay.REALTIME,interval=10)
        server=relay.ThreadingHTTPServer(("127.0.0.1",0),relay.Handler)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        url="http://127.0.0.1:"+str(server.server_port)+"/realtime/v1/college-football/"+event
        clients=[]
        try:
            for i in range(3):clients.append(urllib.request.urlopen(url,timeout=6))
            packets=[read_packet(c) for c in clients]
            snapshots=[p["snapshots"][0] for p in packets]
            self.assertEqual(len({s["seq"] for s in snapshots}),1)
            self.assertEqual(len({s["releaseAt"] for s in snapshots}),1)
            self.assertTrue(all(p["league"]=="cfb" and p["event"]==event for p in packets))
            self.assertTrue(all(s["summary"]["winprobability"]==data["winprobability"] for s in snapshots))
        finally:
            for c in clients:c.close()
            server.shutdown();server.server_close()

    def test_mlb_three_receivers_shared_snapshot(self):
        event="401999127"
        data={"header":{"id":event,"competitions":[{"status":{"type":{"state":"in"}}}]},"plays":[],"boxscore":{"players":[]},"winprobability":[{"homeWinPercentage":0.6}]}
        relay.REALTIME=RealtimeJournal()
        relay.REALTIME_ROUTER=ProviderRouter(lambda url:data,relay.REALTIME,interval=10)
        server=relay.ThreadingHTTPServer(("127.0.0.1",0),relay.Handler)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        url="http://127.0.0.1:"+str(server.server_port)+"/realtime/v1/baseball/"+event
        clients=[]
        try:
            for i in range(3):clients.append(urllib.request.urlopen(url,timeout=6))
            packets=[read_packet(c) for c in clients]
            snapshots=[p["snapshots"][0] for p in packets]
            self.assertEqual(len({s["seq"] for s in snapshots}),1)
            self.assertEqual(len({s["releaseAt"] for s in snapshots}),1)
            self.assertTrue(all(p["league"]=="mlb" and p["event"]==event for p in packets))
            self.assertTrue(all(s["summary"]["winprobability"]==data["winprobability"] for s in snapshots))
        finally:
            for c in clients:c.close()
            server.shutdown();server.server_close()

if __name__=="__main__":unittest.main()
