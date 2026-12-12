"""Compare actual ASR on original synthetic speech, silence and noise.

Full clips are decoded offline. Results measure unverified event-kind hints,
not player identity, event counts, broadcast accuracy or television latency.
"""
import argparse
import json
import re
import time
from pathlib import Path

from broadcast_audio_lab import hints, event_kinds
from broadcast_whisperlive_adapter import roster_context, norm

PROFILES = ("baseline", "guarded", "roster")


def tokens(s):
    return re.findall(r"[a-z0-9]+", s.lower().replace("3-pointer", "three pointer").replace("three-pointer", "three pointer"))


def distance(a, b):
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        nxt = [i]
        for j, y in enumerate(b, 1):
            nxt.append(min(nxt[-1] + 1, row[j] + 1, row[j - 1] + (x != y)))
        row = nxt
    return row[-1]


def evaluate(expected, actual, kinds, detected):
    a, b = tokens(expected), tokens(actual)
    expected_set, detected_set = set(kinds), set(detected)
    missing = sorted(expected_set - detected_set)
    extra = sorted(detected_set - expected_set)
    return {
        "wordErrors": distance(a, b), "referenceWords": len(a),
        "missingKinds": missing, "unexpectedKinds": extra,
        "truePositiveKinds": len(expected_set & detected_set),
        "exactEventSet": not missing and not extra,
    }


def summarize(rows):
    tp = sum(r["truePositiveKinds"] for r in rows)
    fp = sum(len(r["unexpectedKinds"]) for r in rows)
    fn = sum(len(r["missingKinds"]) for r in rows)
    speech = [r for r in rows if r["referenceWords"]]
    positive = [r for r in rows if r["expectedKinds"]]
    negative = [r for r in rows if not r["expectedKinds"]]
    non_speech = [r for r in rows if r["fixtureType"] in ("silence", "noise")]
    duration = sum(r["durationSeconds"] for r in rows)
    words = sum(r["referenceWords"] for r in speech)
    return {
        "fixtureCount": len(rows), "durationSeconds": duration,
        "offlineRealtimeFactor": sum(r["inferenceSeconds"] for r in rows) / max(.001, duration),
        "wordErrorRate": sum(r["wordErrors"] for r in speech) / words if words else None,
        "exactEventSetCount": sum(r["exactEventSet"] for r in rows),
        "positiveCaseCount": len(positive),
        "exactPositiveCaseCount": sum(r["exactEventSet"] for r in positive),
        "negativeCaseCount": len(negative),
        "falseHintCaseCount": sum(bool(r["unexpectedKinds"]) for r in negative),
        "truePositiveKinds": tp, "falsePositiveKinds": fp, "falseNegativeKinds": fn,
        "hintPrecision": tp / (tp + fp) if tp + fp else None,
        "hintRecall": tp / (tp + fn) if tp + fn else None,
        "nonSpeechCaseCount": len(non_speech),
        "nonSpeechTranscriptCaseCount": sum(bool(r["actual"].strip()) for r in non_speech),
        "unexpectedRosterNameCaseCount": sum(bool(r["unexpectedRosterNames"]) for r in rows),
    }


def decode_options(profile, league, roster):
    if profile not in PROFILES:
        raise ValueError("unsupported decoder profile")
    options = dict(language="en", beam_size=3, vad_filter=False,
                   condition_on_previous_text=False, temperature=0)
    if profile != "baseline":
        options.update(vad_filter=True, vad_parameters=dict(min_silence_duration_ms=250, speech_pad_ms=200),
                       no_speech_threshold=.35, log_prob_threshold=-.7,
                       compression_ratio_threshold=2.4, max_new_tokens=128,
                       repetition_penalty=1.1, no_repeat_ngram_size=3)
    if profile == "roster":
        context = roster_context(league, roster)
        options.update(initial_prompt=context["initial_prompt"], hotwords=context["hotwords"])
    return options


def benchmark(fixtures, model_dir, threads=2, profiles=("baseline",)):
    from faster_whisper import WhisperModel

    p = Path(fixtures).resolve()
    if not p.is_file() or not Path(model_dir).is_dir():
        raise ValueError("Local manifest and model required")
    data = json.loads(p.read_text())
    if not isinstance(data, list) or not 1 <= len(data) <= 100:
        raise ValueError("bounded fixture list required")
    if not profiles or any(profile not in PROFILES for profile in profiles):
        raise ValueError("unsupported decoder profile")
    for f in data:
        media = (p.parent / f["file"]).resolve()
        if media.parent != p.parent or not media.is_file():
            raise ValueError("Missing or out-of-directory fixture")
        # Every label must be detectable from the reference; do not tune to ASR output.
        if set(event_kinds(f["league"], f["text"])) != set(f["kinds"]):
            raise ValueError("Fixture labels disagree with reference text: " + str(f["id"]))
    start = time.monotonic()
    model = WhisperModel(str(model_dir), device="cpu", compute_type="int8", cpu_threads=threads,
                         num_workers=1, local_files_only=True)
    load = time.monotonic() - start
    runs = []
    for profile in profiles:
        rows = []
        for f in data:
            t = time.monotonic()
            seg, info = model.transcribe(str(p.parent / f["file"]),
                                        **decode_options(profile, f["league"], f.get("roster", [])))
            segments = [{"start":s.start, "end":s.end, "text":s.text.strip(),
                         "avg_logprob":s.avg_logprob, "no_speech_prob":s.no_speech_prob,
                         "compression_ratio":s.compression_ratio} for s in seg]
            elapsed = time.monotonic() - t
            actual = " ".join(s["text"] for s in segments)
            detected = [s["kind"] for s in hints(f["league"], segments)]
            actual_names = " " + norm(actual) + " "
            reference_names = " " + norm(f["text"]) + " "
            unexpected_names = [name for name in roster_context(f["league"], f.get("roster", []))["players"].values()
                                if " " + norm(name) + " " in actual_names
                                and " " + norm(name) + " " not in reference_names]
            rows.append({"id":f["id"], "league":f["league"], "fixtureType":f.get("type", "speech"),
                         "expected":f["text"], "actual":actual, "expectedKinds":f["kinds"],
                         "detectedKinds":detected, "durationSeconds":info.duration,
                         "inferenceSeconds":elapsed, "segments":segments,
                         "unexpectedRosterNames":unexpected_names,
                         **evaluate(f["text"], actual, f["kinds"], detected)})
        runs.append({"profile":profile, **summarize(rows), "cases":rows})
    return {"model":Path(model_dir).name, "modelLoadSeconds":load, "runs":runs,
            "takeoverAuthorized":False,
            "limitations":"Original synthetic speech and deterministic silence/noise, offline full clips; event-kind sets only. No live feed, scorer verification or live latency measurement. WER excludes non-speech cases, which are reported separately."}


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("fixtures")
    p.add_argument("--model-dir", required=True)
    p.add_argument("--profiles", nargs="+", choices=PROFILES, default=["baseline"])
    p.add_argument("--output", required=True)
    a = p.parse_args()
    r = benchmark(a.fixtures, a.model_dir, profiles=a.profiles)
    Path(a.output).write_text(json.dumps(r, indent=2))
    print(json.dumps(r, indent=2))
