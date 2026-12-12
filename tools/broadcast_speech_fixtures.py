"""Generate original TTS plus deterministic non-speech fixtures, without network I/O."""
import argparse
import array
import json
import random
import shutil
import subprocess
import sys
import wave
from pathlib import Path


def generate(manifest):
    p = Path(manifest).resolve()
    rows = json.loads(p.read_text())
    if not isinstance(rows, list) or not 1 <= len(rows) <= 100:
        raise ValueError("bounded fixture list required")
    engine = shutil.which("espeak-ng") or shutil.which("espeak")
    for f in rows:
        destination = (p.parent / f["file"]).resolve()
        if destination.parent != p.parent or destination.suffix != ".wav":
            raise ValueError("fixture path must be a WAV beside the manifest")
        kind = f.get("type", "speech")
        if kind == "speech":
            if not engine:
                raise RuntimeError("espeak-ng or espeak is required for original speech fixtures")
            if not isinstance(f["text"], str) or not 1 <= len(f["text"]) <= 1000:
                raise ValueError("bounded speech text required")
            subprocess.run([engine, "-s", "145", "-w", str(destination), f["text"]],
                           check=True, timeout=20)
        elif kind in ("silence", "noise"):
            seconds = f.get("durationSeconds", 3)
            if type(seconds) not in (int, float) or not 1 <= seconds <= 10:
                raise ValueError("bounded non-speech duration required")
            rng = random.Random(str(f["id"]))
            # Synthetic broadband noise is not a recording of a sports crowd.
            pcm = array.array("h", (0 if kind == "silence" else rng.randint(-1800, 1800)
                                     for _ in range(int(seconds * 16000))))
            if sys.byteorder != "little":
                pcm.byteswap()
            with wave.open(str(destination), "wb") as wav:
                wav.setnchannels(1)
                wav.setsampwidth(2)
                wav.setframerate(16000)
                wav.writeframes(pcm.tobytes())
        else:
            raise ValueError("unknown fixture type")
    return len(rows)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("manifest")
    a = p.parse_args()
    print(json.dumps({"generatedFixtureCount": generate(a.manifest)}))
