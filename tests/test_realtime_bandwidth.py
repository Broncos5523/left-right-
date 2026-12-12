"""Synthetic transport and no-change tests. No live feeds or account data."""
import copy
import json
import sys
import threading
import time
import unittest
import urllib.request
import zlib
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/"tools"))
from realtime_engine import RealtimeJournal
from realtime_providers import ProviderRouter
from realtime_transport import accepts_gzip, pilot_key

EVENT = "401999128"


def fixture():
    return {"header":{"id":EVENT,"competitions":[{"status":{"type":{"state":"post"}}}]},
            "boxscore":{"players":[]}, "plays":[], "winprobability":[],
            "history":"Original synthetic game history. "*3000}


class BandwidthTests(unittest.TestCase):
    def test_identical_polls_keep_one_frozen_snapshot_and_revalidate_health(self):
        data = fixture()
        now = [100000]
        calls = []
        def fetch(url):
            calls.append(url)
            return data
        router = ProviderRouter(fetch, RealtimeJournal(clock=lambda:now[0]), clock=lambda:now[0], interval=0)
        for _ in range(50):
            router.poll("nba", EVENT)
            now[0] += 4000
        rows = router.snapshots("nba", EVENT, 1)
        self.assertEqual(len(rows), 1)
        self.assertEqual(len(calls), 50)
        self.assertEqual(rows[0]["releaseAt"]-rows[0]["seq"], 2000)
        self.assertGreater(router.poll("nba", EVENT)["lastSuccessAt"], rows[0]["seq"])
        original = copy.deepcopy(rows[0])
        data["boxscore"]["players"].append({"athlete":{"id":"700"},"points":3})
        self.assertEqual(rows[0], original)
        router.poll("nba", EVENT)
        changed = router.snapshots("nba", EVENT, original["seq"])
        self.assertEqual(len(changed), 1)
        self.assertEqual(changed[0]["summary"], data)
        self.assertEqual(changed[0]["releaseAt"]-changed[0]["seq"], 2000)

    def test_compression_negotiation_honors_explicit_opt_out(self):
        for header in ("gzip", "br, gzip", "*;q=1", "gzip;q=0.5"):
            self.assertTrue(accepts_gzip(header))
        for header in (None, "identity", "gzip;q=0, *;q=1", "gzip;q=no", "gzip;q=nan", "gzip;q=2"):
            self.assertFalse(accepts_gzip(header))

    def test_early_events_and_health_transitions_bypass_quiet_heartbeat(self):
        base = {"snapshots":[], "serverNow":100, "provider":{"mode":"primary","source":"espn-summary", "lastSuccessAt":100}}
        later = copy.deepcopy(base);later["serverNow"] = 200;later["provider"]["lastSuccessAt"] = 200
        self.assertEqual(pilot_key(base), pilot_key(later))
        later["provider"]["nbaCoreShadow"] = {"earlyBasketEvents":[{"id":"new-score"}]}
        self.assertNotEqual(pilot_key(base), pilot_key(later))
        later = copy.deepcopy(base);later["provider"]["mode"] = "degraded"
        self.assertNotEqual(pilot_key(base), pilot_key(later))

    def test_three_gzip_receivers_share_updates_without_repeated_full_history(self):
        spec = spec_from_file_location("bandwidth_relay", Path(__file__).resolve().parents[1]/"tools"/"nhl-preview-relay.py")
        relay = module_from_spec(spec);spec.loader.exec_module(relay)
        data = fixture()
        relay.REALTIME = RealtimeJournal()
        relay.REALTIME_ROUTER = ProviderRouter(lambda url:copy.deepcopy(data), relay.REALTIME, interval=.1)
        server = relay.ThreadingHTTPServer(("127.0.0.1",0), relay.Handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        clients = []
        def connect(cursor=None):
            headers = {"Accept-Encoding":"gzip"}
            if cursor is not None:headers["Last-Event-ID"] = str(cursor)
            response = urllib.request.urlopen(urllib.request.Request(
                f"http://127.0.0.1:{server.server_port}/realtime/v1/basketball/{EVENT}", headers=headers), timeout=7)
            self.assertEqual(response.headers.get("Content-Encoding"), "gzip")
            item = {"response":response,"decoder":zlib.decompressobj(31),"buffer":b"","wireBytes":0}
            clients.append(item)
            return item
        def packet(client):
            while b"\n\n" not in client["buffer"]:
                raw = client["response"].read1(4096)
                if not raw:raise EOFError("SSE ended before a complete packet")
                client["wireBytes"] += len(raw)
                client["buffer"] += client["decoder"].decompress(raw)
            row, client["buffer"] = client["buffer"].split(b"\n\n", 1)
            return json.loads(next(line[6:] for line in row.splitlines() if line.startswith(b"data: ")))
        try:
            live = [connect() for _ in range(3)]
            baselines = [packet(c) for c in live]
            self.assertEqual(len({p["snapshots"][0]["seq"] for p in baselines}), 1)
            self.assertTrue(all(p["baseline"] and p["snapshots"][0]["summary"] == data for p in baselines))
            self.assertTrue(all(c["wireBytes"] < len(json.dumps(data).encode())/5 for c in live))
            self.assertTrue(all(packet(c)["snapshots"] == [] for c in live))
            data["boxscore"]["players"].append({"athlete":{"id":"700"},"points":3})
            def changed(c):
                for _ in range(3):
                    p = packet(c)
                    if p["snapshots"]:return p["snapshots"][-1]
                raise AssertionError("changed data was not delivered")
            updates = [changed(c) for c in live]
            self.assertEqual(len({r["seq"] for r in updates}), 1)
            self.assertEqual(len({r["releaseAt"] for r in updates}), 1)
            self.assertTrue(all(r["summary"] == data and r["releaseAt"]-r["seq"] == 2000 for r in updates))
            resumed = packet(connect(updates[0]["seq"]))
            self.assertTrue(resumed["baseline"])
            self.assertEqual(resumed["snapshots"][0]["seq"], updates[0]["seq"])
            self.assertGreaterEqual(resumed["snapshotValidatedAt"], updates[0]["seq"])
        finally:
            for c in clients:c["response"].close()
            server.shutdown();server.server_close()
