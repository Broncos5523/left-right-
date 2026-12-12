"""Bounded real-time-paced local audio experiment. Not a live provider adapter.
Original or expressly authorized local fixture only. No audio playback or storage.
"""
import argparse,json,subprocess,time,threading,queue,math
from pathlib import Path
from broadcast_audio_lab import hints
RATE=16000
def benchmark(media,model_dir,league,window=3,seconds=15,threads=2):
    from broadcast_speech_config import prepare_local_inference
    prepare_local_inference()
    import numpy as np
    from faster_whisper import WhisperModel
    if not Path(media).is_file() or not Path(model_dir).is_dir():raise ValueError("Local fixture and model required")
    if not 1<=window<=5 or not 3<=seconds<=30:raise ValueError("bounded experiment only")
    model=WhisperModel(str(model_dir),device="cpu",compute_type="int8",cpu_threads=threads,num_workers=1,local_files_only=True)
    q=queue.Queue(maxsize=4);stats={"droppedWindows":0,"readerError":False};start=time.monotonic()
    p=subprocess.Popen(["ffmpeg","-nostdin","-v","error","-re","-protocol_whitelist","file,pipe","-i",str(Path(media).resolve()),"-t",str(seconds),"-vn","-sn","-ac","1","-ar",str(RATE),"-f","s16le","pipe:1"],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
    stop=threading.Event()
    def reader():
        n=window*RATE*2;offset=0
        try:
            while not stop.is_set():
                b=p.stdout.read(n)
                if not b:break
                row=(offset,b,time.monotonic()-start);offset+=len(b)/(RATE*2)
                try:q.put_nowait(row)
                except queue.Full:stats["droppedWindows"]+=1
        except Exception:stats["readerError"]=True
    t=threading.Thread(target=reader,daemon=True);t.start();rows=[]
    try:
        while t.is_alive() or not q.empty():
            if time.monotonic()-start>seconds+25:raise TimeoutError("benchmark exceeded deadline")
            try:offset,b,received=q.get(timeout=.25)
            except queue.Empty:continue
            samples=np.frombuffer(b,dtype="<i2").astype(np.float32)/32768
            ts=time.monotonic()
            segments,_=model.transcribe(samples,language="en",beam_size=1,vad_filter=False,condition_on_previous_text=False,temperature=0)
            seg=[{"start":offset+s.start,"end":offset+s.end,"text":s.text.strip(),"avg_logprob":s.avg_logprob,"no_speech_prob":s.no_speech_prob,"compression_ratio":s.compression_ratio} for s in segments]
            finish=time.monotonic()-start
            rows.append({"offset":offset,"duration":len(samples)/RATE,"receivedSeconds":round(received,3),"completedSeconds":round(finish,3),"inferenceSeconds":round(time.monotonic()-ts,3),"lagAfterWindowSeconds":round(finish-offset-len(samples)/RATE,3),"segments":seg,"candidates":hints(league,seg)})
    finally:
        stop.set()
        if p.poll() is None:p.terminate()
        try:p.wait(timeout=3)
        except subprocess.TimeoutExpired:p.kill();p.wait()
        t.join(timeout=2)
        p.stdout.close()
    return {"source":"real-time-paced original local fixture","windows":rows,**stats,"decoderExit":p.returncode,"maxLagAfterWindowSeconds":max((r["lagAfterWindowSeconds"] for r in rows),default=None),"takeoverAuthorized":False,"limitations":"Simulated arrival, non-overlapping windows may split words; not a real broadcast latency test."}
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("media");p.add_argument("--model-dir",required=True);p.add_argument("--league",default="nba");p.add_argument("--output",required=True);a=p.parse_args()
    r=benchmark(a.media,a.model_dir,a.league);Path(a.output).write_text(json.dumps(r,indent=2));print(json.dumps(r,indent=2))
    if not r["windows"] or r["readerError"] or r["decoderExit"]!=0:raise SystemExit(1)
