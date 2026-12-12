"""Small transport helpers; no changes to play identity or release timing."""
import json
from math import isfinite


def accepts_gzip(header):
    qualities = {}
    for item in str(header or "").lower().split(","):
        parts = [s.strip() for s in item.split(";")]
        if parts[0] not in ("gzip", "*"):
            continue
        quality = 1.0
        for parameter in parts[1:]:
            if parameter.startswith("q="):
                try:
                    quality = float(parameter[2:])
                except ValueError:
                    quality = 0
        qualities[parts[0]] = quality if isfinite(quality) and 0 <= quality <= 1 else 0
    return qualities.get("gzip", qualities.get("*", 0)) > 0


def pilot_key(packet):
    """New snapshots, early events and source-health transitions send immediately.

    Poll counters and wall clocks alone do not require a new full packet.
    A separate heartbeat keeps connection health observable.
    """
    health = packet.get("provider", {})
    shadow = health.get("nbaCoreShadow", {})
    return json.dumps([[(r["seq"], r["releaseAt"]) for r in packet.get("snapshots", [])],
                       health.get("mode"), health.get("source"), health.get("errors"),
                       shadow.get("earlyBasketEvents"), shadow.get("earlySubstitutionEvents")],
                      sort_keys=True, separators=(",", ":"))
