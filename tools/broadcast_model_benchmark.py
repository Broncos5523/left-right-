"""Original synthetic fixture benchmark: model accuracy and speed, not live latency.
Local audio and models only. No production trigger or private recording upload.
"""
import argparse,json,re,time,math
from pathlib import Path
from broadcast_audio_lab import hints
def tokens(s):
    return re.findall(r"[a-z0-9]+",s.lower().replace("3-pointer","three pointer").replace("three-pointer","three pointer"))
def distance(a,b):
    row=list(range(len(b)+1))
    for i,x in enumerate(a,1):
        nxt=[i]
        for j,y in enumerate(b,1):
            nxt.append(min(nxt[-1]+1,row[j]+1,row[j-1]+(x!=y)))
        row=nxt
    return row[-1]
def evaluate(expected,actual,kinds,detected):
    a,b=tokens(expected),tokens(actual)
    missing=sorted(set(kinds)-set(detected));extra=sorted(set(detected)-set(kinds))
    return {"wordErrors":distance(a,b),"referenceWords":len(a),"missingKinds":missing,
            "unexpectedKinds":extra,"exactEventSet":not missing and not extra}
def benchmark(fixtures,model_dir,threads=2):
    from faster_whisper import WhisperModel
    p=Path(fixtures)
    if not p.is_file() or not Path(model_dir).is_dir():raise ValueError("Local manifest and model required")
    data=json.loads(p.read_text());start=time.monotonic()
    model=WhisperModel(str(model_dir),device="cpu",compute_type="int8",cpu_threads=threads,num_workers=1,local_files_only=True)
    load=time.monotonic()-start;rows=[]
    for f in data:
        media=p.parent/f["file"]
        if not media.is_file():raise ValueError("Missing fixture")
        t=time.monotonic()
        seg,info=model.transcribe(str(media),language="en",beam_size=3,vad_filter=False,condition_on_previous_text=False,temperature=0)
        segments=[{"start":s.start,"end":s.end,"text":s.text.strip(),"avg_logprob":s.avg_logprob,"no_speech_prob":s.no_speech_prob} for s in seg]
        elapsed=time.monotonic()-t;actual=" ".join(s["text"] for s in segments)
        detected=[s["kind"] for s in hints(f["league"],segments)]
        rows.append({"id":f["id"],"league":f["league"],"expected":f["text"],"actual":actual,
            "expectedKinds":f["kinds"],"detectedKinds":detected,"durationSeconds":info.duration,
            "inferenceSeconds":elapsed,**evaluate(f["text"],actual,f["kinds"],detected)})
    duration=sum(r["durationSeconds"] for r in rows)
    return {"fixtureCount":len(rows),"modelLoadSeconds":load,"durationSeconds":duration,
        "offlineRealtimeFactor":sum(r["inferenceSeconds"] for r in rows)/max(.001,duration),
        "wordErrorRate":sum(r["wordErrors"] for r in rows)/max(1,sum(r["referenceWords"] for r in rows)),
        "exactEventSetCount":sum(r["exactEventSet"] for r in rows),"cases":rows,
        "takeoverAuthorized":False,"limitations":"Original synthetic speech, offline full clips, event kinds only; no player identity or live latency verification."}
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("fixtures");p.add_argument("--model-dir",required=True);p.add_argument("--output",required=True);a=p.parse_args()
    r=benchmark(a.fixtures,a.model_dir);Path(a.output).write_text(json.dumps(r,indent=2));print(json.dumps(r,indent=2))
