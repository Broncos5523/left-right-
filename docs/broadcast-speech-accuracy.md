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

## Actual model comparison, run 48927577664

Raw transcripts, segment confidence diagnostics, metrics and the inference commit are retained in `broadcast-speech-results/run-48927577664.json`.

| Model / profile | Positive cases detected | False hints / 18 negative cases | Non-speech transcripts / 7 cases | Speech WER | Offline CPU RTF |
| --- | --- | --- | --- | --- | --- |
| Base / baseline | 9/14 | 1 | 7 | 0.1325 | 0.1121 |
| Base / guarded | 12/14 | 1 | 0 | 0.1457 | 0.0925 |
| Base / vocabulary | 13/14 | 1 | 0 | 0.1093 | 0.0930 |
| Small / baseline | 12/14 | 2 | 6 | 0.0828 | 0.2905 |
| Small / guarded | 12/14 | 2 | 0 | 0.0927 | 0.2321 |
| Small / vocabulary | 13/14 | 0 | 0 | 0.0596 | 0.2364 |

In this first comparison, Small vocabulary produced the cleanest transcripts and no false event hints. Its remaining miss was a short substitution clip transcribed as `SmithCax in.` No fuzzy name or verb correction is used to invent the missing event. These results are not a percentage estimate for real broadcasts.

Observed output also exposed `touch down`, `call back`, `waves it off`, and tentative `looks like a home run` phrases. Text rules now handle these conservatively. These are post-observation regression fixes on the same dataset, so their subsequent score is not independent validation. Repeated decoding is used to verify the final pipeline; the first result remains intact.

The silent local runner now uses the same decoder configuration as the comparison. Example: `python tools/broadcast_audio_lab.py commentary.wav --model-dir model-small.en --league nfl --profile roster --roster roster.json --output report.json`. Roster JSON is an optional local list of `{"id":"...","name":"..."}` entries; vocabulary does not verify identity. The default profile is vocabulary (`roster`); no model or live stream is downloaded by this runner. The streaming WhisperLive client remains a separately tested callback adapter; these results do not benchmark its actual server runtime.

## Final pipeline verification, run 48928253954

Actual decoding was rerun at commit `7a127cf6adf27f00c1e5d97445f6619851308c91`. Full results are retained in `broadcast-speech-results/run-48928253954.json`.

| Model with vocabulary | Positive cases detected | False hints / 18 negative cases | Non-speech transcripts / 7 cases | Speech WER | Offline CPU RTF |
| --- | --- | --- | --- | --- | --- |
| Base | 14/14 | 0 | 0 | 0.1093 | 0.0949 |
| Small | 13/14 | 0 | 0 | 0.0563 | 0.3229 |

Base is now the faster event-hint candidate on these fixtures; Small produces a lower word error rate. Neither is selected for production or verified player recognition. The same examples were used to develop the text rules, so perfect event-kind recall here is regression coverage rather than evidence of perfect broadcast accuracy. The independent local-runner smoke check using the Small model passed in run 48928253862, and all 44 broadcast unit/regression tests passed in run 48928253886. The earlier paced Tiny experiment passed its buffering/decoder checks with zero dropped windows but produced zero usable event hints; its timing does not establish live sync.

## Live input check

The official Devils page linked `https://radio.njdevils.red/`; the official Ducks page embedded `https://tunein.com/embed/player/s320793`. Both player pages loaded, but pressing Play returned `Unable to play media.` in the cloud browser. No usable audio input or live game identity was verified. This observation does not identify the failure cause or establish that either service is unavailable to the user. No IP changes or alternate authenticated routes were attempted.

Next required evidence is a playable live audio input and a short labeled test against the selected TV broadcast. Radio and television can have different delays, and actual WhisperLive chunking/reconnect behavior still needs measurement. Current recognition remains read-only and cannot send celebrations to production TVs.

## Local media runtime

Install `pip install -r tools/requirements-broadcast-speech.txt`. PyAV is pinned to 18.1.1 because faster-whisper 1.2.1 passes the `metadata_errors` parameter removed by PyAV 19. All inference entry points now set `ORT_DISABLE_TELEMETRY=1` and `HF_HUB_OFFLINE=1` before importing inference libraries, then call ONNX Runtime's telemetry opt-out. These controls are separate from OS network isolation; they do not by themselves prove all network traffic is blocked.

For private Linux clip tests, download public model weights beforehand, then run inference inside an isolated network namespace, for example `ORT_DISABLE_TELEMETRY=1 HF_HUB_OFFLINE=1 unshare --user --map-root-user --net python tools/broadcast_audio_lab.py sample.mp4 --model-dir model-small.en --league nba --output private-report.json`. Verify that only loopback remains, no external routes exist, and IPv4/IPv6 test connections fail before reading private media. If isolation cannot be verified, stop private processing. Private recordings, transcripts and per-recording reports do not belong in this public repository or its workflow artifacts.

The shared basketball text detector now also accepts explicit shot confirmation following a shot description, such as `a jumper ... knocks it down` and `a shot ... makes it from the corner`. Replay, negation and existing audio confidence gates still apply. A text match is an unverified event hint; it does not identify the scorer or authorize a television trigger.

Runtime privacy reference: https://github.com/microsoft/onnxruntime/blob/main/docs/Privacy.md and https://onnxruntime.ai/docs/api/python/api_summary.html .

Rolling-context replay and independent score corroboration are now implemented as separate read-only lab modules. See `broadcast-context-audio.md` for timing, confidence, overlap and provider-verification semantics. Private-media observations and transcripts are retained separately from this public project.
