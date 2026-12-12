import os
import sys
import types
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from broadcast_speech_config import prepare_local_inference


class SpeechPrivacyTests(unittest.TestCase):
    def test_opt_out_precedes_runtime_import(self):
        # Observe the flags at the exact import, before any runtime initialization.
        events = []
        runtime = types.ModuleType("onnxruntime")
        runtime.disable_telemetry_events = lambda: events.append("disabled")
        original_import = __import__

        def observed_import(name, *args, **kwargs):
            if name == "onnxruntime":
                self.assertEqual(os.environ["ORT_DISABLE_TELEMETRY"], "1")
                self.assertEqual(os.environ["HF_HUB_OFFLINE"], "1")
                events.append("import")
                return runtime
            return original_import(name, *args, **kwargs)

        with patch.dict(os.environ, {"ORT_DISABLE_TELEMETRY":"0", "HF_HUB_OFFLINE":"0"}):
            with patch("builtins.__import__", side_effect=observed_import):
                prepare_local_inference()
        self.assertEqual(events, ["import", "disabled"])


if __name__ == "__main__":
    unittest.main()
