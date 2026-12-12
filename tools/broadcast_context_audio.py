"""Bounded silent replay with overlapping audio context. No production transport.

Use owned/authorized local media and local models. Private clips require verified
OS network isolation in addition to runtime telemetry opt-out. Repeated decodes
are one audio source, never independent event corroboration or scorer identity.
"""
import argparse
import json
import math
import queue
import re
import subprocess
import threading
import time
from pathlib import Path

from broadcast_audio_lab import PATTERNS, event_kinds, hints

RATE = 16000


class RollingPCM:
    def __init__(self, context_seconds=12, rate=RATE):
        if type(rate) is not int or rate < 1 or type(context_seconds) is not int or not 1 <= context_seconds <= 24:
            raise ValueError("bounded integer rate and context required")
        self.rate = rate
        self.limit = context_seconds * rate * 2
        self.data = bytearray()
        self.end_sample = None

    def append(self, data, start_sample):
        if not isinstance(data, bytes) or not data or len(data) % 2 or type(start_sample) is not int or start_sample < 0:
            raise ValueError("aligned PCM bytes and nonnegative sample offset required")
        reset = self.end_sample is not None and start_sample != self.end_sample
        if reset:
            self.data.clear()
        self.data.extend(data)
        if len(self.data) > self.limit:
            del self.data[:-self.limit]
        self.end_sample = start_sample + len(data) // 2
        return {"start": (self.end_sample - len(self.data) // 2) / self.rate,
                "end": self.end_sample / self.rate, "pcm": bytes(self.data), "discontinuity": reset}


def valid_segments(segments, window_start, window_end):
    """Reject timestamps outside actual audio; never clamp hallucinated tails."""
    result = []
    rejected = 0
    for row in segments:
        try:
            a, b = float(row["start"]), float(row["end"])
            quality = (float(row["avg_logprob"]), float(row["no_speech_prob"]), float(row["compression_ratio"]))
            valid = (all(map(math.isfinite, (a, b, *quality))) and window_start <= a < b <= window_end + 1e-6
                     and quality[0] <= 0 and 0 <= quality[1] <= 1 and quality[2] >= 0)
        except (KeyError, TypeError, ValueError):
            valid = False
        if not valid:
            rejected += 1
            continue
        words = []
        for word in row.get("words", []):
            try:
                x, y = float(word["start"]), float(word["end"])
                if not all(map(math.isfinite, (x, y))) or not window_start <= x < y <= window_end + 1e-6:
                    continue
                if not isinstance(word["word"], str) or not word["word"].strip():
                    continue
                words.append({**word, "start": x, "end": y})
            except (KeyError, TypeError, ValueError):
                continue
        result.append({**row, "words": words})
    return result, rejected


def window_hypotheses(league, segments):
    """Find wording in contiguous segments, preserving the original quality gate.

    Diagnostics can explain a rejected event phrase. Only qualityPassed rows are
    eligible audio hints, and even those still require independent verification.
    """
    if league not in PATTERNS:
        raise ValueError("unsupported league")
    if not segments:
        return []
    groups = []
    group = []
    for segment in sorted(segments, key=lambda s: (s["start"], s["end"])):
        if group and segment["start"] - group[-1]["end"] > 1.25:
            groups.append(group)
            group = []
        group.append(segment)
    if group:
        groups.append(group)
    results = []
    for group in groups:
        if any(not isinstance(s.get("text"), str) for s in group):
            continue
        text = " ".join(s["text"].strip() for s in group)
        allowed = event_kinds(league, text)
        if not allowed:
            continue
        words = []
        for index, segment in enumerate(group):
            for word in segment.get("words", []):
                words.append({**word, "segmentIndex": index})
        word_text = ""
        mapped = []
        for word in words:
            token = word["word"].strip()
            start_char = len(word_text) + bool(word_text)
            word_text += (" " if word_text else "") + token
            mapped.append({**word, "charStart": start_char, "charEnd": len(word_text)})
        # Segments without complete word alignment retain broad segment timestamps.
        use_words = bool(mapped) and set(allowed).issubset(event_kinds(league, word_text))
        match_text = word_text if use_words else text
        for kind in allowed:
            matches = list(re.finditer(PATTERNS[league][kind], match_text, re.I))
            if not matches:
                matches = [None]  # normalized variants can lack an exact raw-text match
            for match in matches:
                selected = [w for w in mapped if match and w["charEnd"] > match.start() and w["charStart"] < match.end()] if use_words else []
                involved = [group[i] for i in sorted({w["segmentIndex"] for w in selected})] if selected else group
                sample = {"start": min(s["start"] for s in involved), "end": max(s["end"] for s in involved),
                          "text": text, "avg_logprob": min(s.get("avg_logprob", -99) for s in involved),
                          "no_speech_prob": max(s.get("no_speech_prob", 1) for s in involved),
                          "compression_ratio": max(s.get("compression_ratio", 0) for s in involved)}
                passed = kind in {h["kind"] for h in hints(league, [sample])}
                a = min(w["start"] for w in selected) if selected else sample["start"]
                b = max(w["end"] for w in selected) if selected else sample["end"]
                results.append({"kind": kind, "start": a, "end": b, "text": text,
                                "matchedText": match.group(0) if match else text,
                                "timestampPrecision": "word-span" if selected else "segment-span",
                                "qualityPassed": passed, "avg_logprob": sample["avg_logprob"],
                                "no_speech_prob": sample["no_speech_prob"],
                                "requiresEventVerification": True, "takeoverAuthorized": False})
    return results


class HintLedger:
    """Overlap deduplication only; repeated passes are not independent evidence."""
    def __init__(self):
        self.items = []

    def add(self, hypothesis, *, window_end, observed_at):
        old = next((x for x in self.items if x["kind"] == hypothesis["kind"]
                    and x["timestampPrecision"] == hypothesis["timestampPrecision"] == "word-span"
                    and abs(x["end"] - hypothesis["end"]) <= 1.25
                    and max(x["start"], hypothesis["start"]) <= min(x["end"], hypothesis["end"]) + .25), None)
        if old:
            if window_end not in old["seenWindowEnds"]:
                old["seenWindowEnds"].append(window_end)
            if hypothesis["qualityPassed"] and not old["qualityPassed"]:
                old.update(hypothesis)
                old["firstEligibleAt"] = observed_at
            return old["hypothesisId"], False
        if len(self.items) >= 500:
            raise ValueError("bounded hypothesis limit")
        item = {**hypothesis, "hypothesisId": f"audio-{len(self.items) + 1:04d}",
                "firstObservedAt": observed_at, "firstEligibleAt": observed_at if hypothesis["qualityPassed"] else None,
                "seenWindowEnds": [window_end], "independentEvidenceSources": 1}
        self.items.append(item)
        return item["hypothesisId"], True


def benchmark(media, model_dir, league, *, step=3, context=12, seconds=24, threads=2, beam=3, profile="guarded", roster=None):
    if not Path(media).is_file() or not Path(model_dir).is_dir() or league not in PATTERNS:
        raise ValueError("local media, model and supported league required")
    if any(type(x) is not int for x in (step, context, seconds, threads, beam)) or not 1 <= step <= 5 or not step <= context <= 24 or not 3 <= seconds <= 60 or not 1 <= threads <= 8 or beam not in (1, 3, 5):
        raise ValueError("bounded replay parameters required")
    if profile not in ("guarded", "roster"):
        raise ValueError("guarded or roster profile required")
    from broadcast_whisperlive_adapter import roster_context
    vocabulary = roster_context(league, [] if roster is None else roster)
    from broadcast_speech_config import prepare_local_inference, decode_options
    prepare_local_inference()
    import numpy as np
    from faster_whisper import WhisperModel
    model = WhisperModel(str(model_dir), device="cpu", compute_type="int8", cpu_threads=threads,
                         num_workers=1, local_files_only=True)
    options = decode_options(profile, league, [] if roster is None else roster)
    options["word_timestamps"] = True
    options["beam_size"] = beam
    buffer = RollingPCM(context)
    pending = queue.Queue(maxsize=2)
    stop = threading.Event()
    stats = {"supersededWindows": 0, "readerError": False, "outOfWindowSegments": 0}
    start = time.monotonic()
    decoder = subprocess.Popen(["ffmpeg", "-nostdin", "-v", "error", "-re", "-protocol_whitelist", "file,pipe",
                                "-i", str(Path(media).resolve()), "-t", str(seconds), "-vn", "-sn", "-dn",
                                "-ac", "1", "-ar", str(RATE), "-f", "s16le", "pipe:1"],
                               stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)

    def reader():
        offset = 0
        try:
            while not stop.is_set():
                data = decoder.stdout.read(step * RATE * 2)
                if not data:
                    break
                frame = buffer.append(data, offset)
                offset += len(data) // 2
                frame["receivedAt"] = time.monotonic() - start
                try:
                    pending.put_nowait(frame)
                except queue.Full:
                    try:
                        pending.get_nowait()  # keep recent audio; do not accumulate stale work
                        stats["supersededWindows"] += 1
                    except queue.Empty:
                        pass  # the consumer freed the slot in the meantime
                    pending.put_nowait(frame)
        except Exception:
            stats["readerError"] = True

    thread = threading.Thread(target=reader, daemon=True)
    thread.start()
    rows = []
    ledger = HintLedger()
    try:
        while thread.is_alive() or not pending.empty():
            if time.monotonic() - start > seconds + 45:
                raise TimeoutError("bounded replay deadline exceeded")
            try:
                frame = pending.get(timeout=.25)
            except queue.Empty:
                continue
            if frame["discontinuity"]:
                ledger = HintLedger()
            samples = np.frombuffer(frame["pcm"], dtype="<i2").astype(np.float32) / 32768
            inference_start = time.monotonic()
            segments, _ = model.transcribe(samples, **options)
            decoded = []
            for segment in segments:
                decoded.append({"start": frame["start"] + segment.start, "end": frame["start"] + segment.end,
                                "text": segment.text.strip(), "avg_logprob": segment.avg_logprob,
                                "no_speech_prob": segment.no_speech_prob, "compression_ratio": segment.compression_ratio,
                                "words": [{"start": frame["start"] + w.start, "end": frame["start"] + w.end,
                                           "word": w.word, "probability": w.probability} for w in segment.words or []]})
            decoded, rejected = valid_segments(decoded, frame["start"], frame["end"])
            stats["outOfWindowSegments"] += rejected
            completed = time.monotonic() - start
            hypotheses = window_hypotheses(league, decoded)
            references = [ledger.add(h, window_end=frame["end"], observed_at=completed)[0] for h in hypotheses]
            rows.append({"start": frame["start"], "end": frame["end"], "receivedAt": frame["receivedAt"],
                         "completedAt": completed, "inferenceSeconds": time.monotonic() - inference_start,
                         "processingAfterReceiptSeconds": completed - frame["receivedAt"],
                         "segments": decoded, "hypothesisIds": references,
                         "eligibleHypothesesInWindow": sum(h["qualityPassed"] for h in hypotheses)})
    finally:
        stop.set()
        if decoder.poll() is None:
            decoder.terminate()
        try:
            decoder.wait(timeout=3)
        except subprocess.TimeoutExpired:
            decoder.kill()
            decoder.wait()
        thread.join(timeout=2)
        decoder.stdout.close()
    return {"source": "paced local recording replay", "league": league, "stepSeconds": step,
            "contextSeconds": context, "beamSize": beam, "decoderProfile": profile + " with word timestamps",
            "rosterPlayerCount": len(vocabulary["players"]) if profile == "roster" else 0,
            "windows": rows, "hypotheses": ledger.items,
            "uniqueEligibleHints": sum(h["qualityPassed"] for h in ledger.items),
            "uniqueDiagnosticHypotheses": len(ledger.items), "decoderExit": decoder.returncode, **stats,
            "maxProcessingAfterReceiptSeconds": max((r["processingAfterReceiptSeconds"] for r in rows), default=None),
            "takeoverAuthorized": False,
            "limitations": "Paced recording only. Context retains past audio without waiting for future audio. Overlap stability is not independent verification; no scorer identity or live TV latency established."}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("media")
    parser.add_argument("--model-dir", required=True)
    parser.add_argument("--league", choices=PATTERNS, default="nba")
    parser.add_argument("--step", type=int, default=3)
    parser.add_argument("--context", type=int, default=12)
    parser.add_argument("--seconds", type=int, default=24)
    parser.add_argument("--beam", type=int, choices=(1, 3, 5), default=3)
    parser.add_argument("--profile", choices=("guarded", "roster"), default="guarded")
    parser.add_argument("--roster")
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    roster = None
    if args.roster:
        roster_path = Path(args.roster)
        if not roster_path.is_file() or roster_path.stat().st_size > 100_000:
            raise ValueError("local roster JSON up to 100 KB required")
        roster = json.loads(roster_path.read_text())
    result = benchmark(args.media, args.model_dir, args.league, step=args.step, context=args.context, seconds=args.seconds, beam=args.beam, profile=args.profile, roster=roster)
    Path(args.output).write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps({k: v for k, v in result.items() if k != "windows"}, indent=2))
    if not result["windows"] or result["readerError"] or result["decoderExit"] != 0:
        raise SystemExit(1)
