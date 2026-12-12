# Speech recognition comparison

The first 11 original synthetic clips produced 5/11 exact event-kind sets for tiny.en and 8/11 for base.en (run 48925752656). Base WER was 1.50 because a short "No goal" clip produced a long repetitive transcript. These figures do not measure player identification or real broadcast accuracy.

The next comparison uses 32 original fixtures: 14 positive cases, 11 spoken negatives (including replay, negation and overturned calls), and seven silence or deterministic broadband-noise cases. Each league has a non-speech case. Noise is not a recording or simulation validated against a real stadium crowd. Longer speech supplies context; the original 11 cases remain.

Two actual CPU int8 models, base.en and small.en, each decode the same audio in three profiles:

| Profile | Changed decoder behavior |
| --- | --- |
| baseline | Previous beam-3, no-VAD configuration |
| guarded | VAD, bounded decoding, no repeated trigrams, stricter decoder thresholds |
| roster | Same guarded settings, plus league vocabulary and fixture roster names |

Roster context never includes the expected transcript or event labels. Silence/noise fixtures have a roster too, to test whether prompting introduces words. Full roster names appearing in the transcript but absent from the known reference are counted separately; this is a text insertion metric, not scorer verification.

Reports contain positive-case accuracy, false hints on negatives, event-kind precision/recall, WER on speech only, transcripts on non-speech, per-case decoder diagnostics and offline real-time factor. Correct negative cases cannot inflate recall. WER can exceed 1 when insertion errors exceed the reference length. Real-time factor excludes model download/load and is not end-to-end streaming or TV latency.

The audio/caption/WhisperLive adapters share conservative event text rules, including `lay up` / `lay-up`, negated calls and reversals within the same segment. Offline audio rejects non-finite confidence values and repetitive output. Negation split across separate streaming segments remains unresolved; no textual filter guarantees removal of replay or hallucination errors. Decoder confidence is a heuristic, not a calibrated probability.

Run unit checks with `python -m unittest discover -s tests -p 'test_broadcast_*.py'`. To reproduce the actual comparison, generate clips with `python tools/broadcast_speech_fixtures.py tests/fixtures/broadcast-speech-manifest.json`, then run `tools/broadcast_model_benchmark.py` with a local model directory and `--profiles baseline guarded roster`. The workflow pins faster-whisper 1.2.1. Models execute in GitHub Actions; the selected development workspace has no speech model installed.

This is an isolated experiment. No commercial stream access, private recordings, production event writes or TV triggers are enabled. A playable live source and a measured test against the TV remain necessary before any deployment.
