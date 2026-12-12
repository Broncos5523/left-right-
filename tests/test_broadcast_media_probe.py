import sys,unittest,tempfile,wave,struct,math,shutil
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools"))
from broadcast_media_probe import probe,input_args,measure
class MediaProbe(unittest.TestCase):
    def test_permissions(self):
        for s in ["http://example.org/audio","https://user:pass@example.org/a","file:///tmp/a"]:
            with self.assertRaises(ValueError):input_args(s,True)
        with self.assertRaises(ValueError):input_args("https://example.org/a")
    def test_measure(self):
        self.assertEqual(measure(struct.pack("<hhh",100,-100,100))["rms"],100)
    @unittest.skipUnless(shutil.which("ffmpeg"),"ffmpeg unavailable")
    def test_synthetic_audio(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"fixture.wav"
            for loud in (True,False):
                with wave.open(str(p),"wb") as w:
                    w.setparams((1,2,16000,0,"NONE","not compressed"))
                    w.writeframes(b"".join(struct.pack("<h",int(2000*math.sin(i*.1)) if loud else 0) for i in range(32000)))
                r=probe(str(p),1)
                self.assertEqual(r["status"],"audio-present" if loud else "silent-or-empty")
                self.assertEqual(r["decodedSeconds"],1)
                self.assertFalse(r["takeoverAuthorized"])
if __name__=="__main__":unittest.main()
