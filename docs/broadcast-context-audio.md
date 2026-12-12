# Rolling audio context and score corroboration

`tools/broadcast_context_audio.py` keeps a bounded PCM history and re-decodes available past audio at a fixed step. The default is a 12-second context refreshed every three seconds. Startup uses the audio already received; the reader does not wait for future audio to fill a window. The comparison mode `--context 3 --step 3` uses the same decoder settings without overlap.

Example with a local recording and an already downloaded model:

```sh
python tools/broadcast_context_audio.py sample.wav --model-dir model-small.en --context 12 --step 3 --seconds 24 --output private-context-report.json
```

This is a finite, silent replay experiment, not a live provider connector. For private media, first follow the verified network isolation procedure in `broadcast-speech-accuracy.md`. Private recordings, transcripts and per-recording results must remain outside this public repository and its workflow artifacts. CI uses only original generated speech fixtures.

The decoder uses the guarded profile, word timestamps, no vocabulary prompt and a configurable beam of 1, 3 or 5. Model confidence gates remain unchanged: average log probability at least -0.7, no-speech probability at most 0.35 and compression ratio at most 2.4. A broader context may improve wording while requiring more CPU work. The queue keeps recent windows instead of building an unbounded backlog; reports expose any superseded windows. No performance guarantee follows from a short replay.

## Output semantics

- `windows` contain audio bounds, local receipt/completion times, decoded text and estimated word times.
- `hypotheses` contain event wording found in contiguous text. `qualityPassed: false` is a rejected diagnostic hypothesis, not an eligible hint.
- Word spans are ASR estimates, not independently measured video-event timestamps. Segments outside actual input bounds are rejected rather than clamped to the audio edge.
- Overlapping decodes of the same kind at the same word span are grouped in a bounded ledger. `seenWindowEnds` reports repeat observations; `independentEvidenceSources` remains 1.
- The text matcher uses the first applicable confirmation in a phrase so separate baskets in the same context can remain separate hypotheses. Replay and negative-call exclusions still apply and can conservatively suppress an entire contiguous context.
- `processingAfterReceiptSeconds` includes local queue delay plus inference. It is not TV or network latency.
- Every result keeps `takeoverAuthorized: false`; ASR text does not establish a verified scorer.

## Corroboration

`tools/broadcast_audio_score_match.py` correlates an `AudioEvidence` object with an independently obtained `ScoreObservation`. The caller must provide the same game, session, league, period, score order and explicitly aligned clock. The gate checks that the proposed event kind fits the score delta and that the estimated audio event and score update are within a bounded interval.

For recorded-frame checks (`ScoreObservation.live=False`), the result can be `recorded-evidence-consistent`. It never claims authoritative play verification or a scorer, even if a play list is supplied. Manually reviewed video frames must be identified as such by the caller; they must not be substituted for an automated live feed.

For live evidence, a unique normalized provider `Play` must match the exact game, period and score transition using the existing score matcher. Ambiguous IDs, conflicting identities, unsupported provider kinds and stale or mismatched evidence are withheld. Scorer identity, when available, comes from the provider record. Low-quality audio remains `audio-quality-withheld` even if the provider play is verified. `corroborated-in-lab` also does not authorize a production TV trigger.

This scoring gate covers basketball baskets, football touchdowns/field goals, hockey goals and baseball home runs across the seven league profiles. Substitutions, penalties and other non-scoring events need their own independent evidence; they cannot be inferred from a score change.

Run `python -m unittest discover -s tests -p 'test_broadcast_*.py'`. Tests cover context bounds and gaps, decoder padding, cross-segment confirmations and negations, overlap deduplication, separate scoring calls, source/clock/session mismatches, recorded versus authoritative evidence, provider conflicts and confidence withholding.
