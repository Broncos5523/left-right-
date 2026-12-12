"""Bounded silent media input diagnostic. CLI only, never a public URL-fetch service.
Only owned media or explicitly authorized direct unprotected HTTPS audio/video.
No credentials, provider extraction, DRM handling, recording, or production writes.
Reports signal availability, not broadcast identity or transcription.
"""
import argparse,array,json,math,subprocess,time,os,sys
from pathlib import Path
from urllib.parse import urlsplit
RATE=16000
def input_args(source,authorized_remote=False):
    if not authorized_remote:
        p=Path(source)
        if not p.is_file():raise ValueError("Local media file required; remote input requires explicit authorization")
        return ["-protocol_whitelist","file,pipe","-i",str(p.resolve())]
    u=urlsplit(source)
    if u.scheme!="https" or not u.hostname or u.username or u.password or u.fragment:
        raise ValueError("Only authorized direct HTTPS media URLs without embedded credentials")
    return ["-protocol_whitelist","https,tls,tcp","-tls_verify","1","-rw_timeout","5000000","-i",source]
def measure(raw):
    a=array.array("h");a.frombytes(raw[:len(raw)//2*2])
    if sys.byteorder!="little":a.byteswap()
    if not a:return {"samples":0,"rms":0,"peak":0}
    return {"samples":len(a),"rms":round(math.sqrt(sum(x*x for x in a)/len(a))),"peak":max(abs(x) for x in a)}
def probe(source,seconds=12,authorized_remote=False):
    if type(seconds)!=int or not 1<=seconds<=30:raise ValueError("duration must be 1–30 seconds")
    args=["ffmpeg","-nostdin","-hide_banner","-loglevel","error"]+input_args(source,authorized_remote)+["-map","0:a:0","-vn","-sn","-dn","-t",str(seconds),"-ac","1","-ar",str(RATE),"-c:a","pcm_s16le","-f","s16le","pipe:1"]
    t=time.monotonic()
    try:
        p=subprocess.run(args,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=seconds+15,check=False)
    except subprocess.TimeoutExpired:
        return {"status":"timeout","takeoverAuthorized":False}
    if p.returncode:return {"status":"decode-unavailable","takeoverAuthorized":False}
    data=p.stdout
    chunks=[measure(data[i:i+RATE*2]) for i in range(0,len(data),RATE*2)]
    return {"status":"audio-present" if any(x["rms"]>=10 for x in chunks) else "silent-or-empty",
            "decodedSeconds":round(len(data)/(RATE*2),3),"elapsedSeconds":round(time.monotonic()-t,3),
            "sampleRate":RATE,"chunks":chunks,"takeoverAuthorized":False,
            "note":"Finite diagnostic; no live latency measurement or audio output."}
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("source");p.add_argument("--seconds",type=int,default=12)
    p.add_argument("--authorized-remote",action="store_true",help="Confirm explicit permission to process this direct HTTPS source")
    a=p.parse_args()
    try:print(json.dumps(probe(a.source,a.seconds,a.authorized_remote),indent=2))
    except (ValueError,FileNotFoundError) as e:print(json.dumps({"status":"unavailable","reason":str(e)}));raise SystemExit(1)
