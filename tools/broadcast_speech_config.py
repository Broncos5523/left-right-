"""Shared decoder profiles for the silent audio runner and comparison experiment."""
PROFILES = ("baseline", "guarded", "roster")


def prepare_local_inference():
    """Opt out before loading inference libraries. OS network isolation is separate."""
    import os
    os.environ["ORT_DISABLE_TELEMETRY"] = "1"
    os.environ["HF_HUB_OFFLINE"] = "1"
    import onnxruntime
    onnxruntime.disable_telemetry_events()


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
        from broadcast_whisperlive_adapter import roster_context
        context = roster_context(league, roster)
        options.update(initial_prompt=context["initial_prompt"], hotwords=context["hotwords"])
    return options
