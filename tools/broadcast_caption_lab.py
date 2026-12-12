"""Read-only adapter for CCExtractor SRT/WebVTT output and authorized caption files.
No protected media access, network fetch, or live timing inference. Cues are hints.
"""
import argparse,html,json,re
from pathlib import Path
from broadcast_audio_lab import PATTERNS,EXCLUDE
TIME=r"(?:(\d{2,}):)?([0-5]\d):([0-5]\d)[,.](\d{3})"
LINE=re.compile(r"^("+TIME+r")\s+-->\s+("+TIME+r")(?:\s+.*)?$")
def timestamp(s):
    h,m,sec,ms=re.fullmatch(TIME,s).groups()
    return int(h or 0)*3600+int(m)*60+int(sec)+int(ms)/1000
def cues(raw):
    raw=raw.lstrip("\ufeff").replace("\r\n","\n").replace("\r","\n")
    for block in re.split(r"\n[ \t]*\n",raw.strip()):
        lines=block.splitlines()
        if not lines or lines[0].startswith(("WEBVTT","NOTE","STYLE","REGION")):continue
        for i,line in enumerate(lines[:2]):
            m=LINE.fullmatch(line.strip())
            if not m:continue
            start,end=timestamp(m.group(1)),timestamp(m.group(6))
            text=html.unescape(re.sub(r"<[^>]*>",""," ".join(lines[i+1:])))
            text=" ".join(text.split())
            if end>start and text:yield {"start":start,"end":end,"text":text}
            break
def caption_hints(raw,league):
    if league not in PATTERNS:raise ValueError("unsupported league")
    result=[];seen={}
    for c in cues(raw):
        s=c["start"];e=c["end"];t=c["text"]
        if EXCLUDE.search(t) or re.search(r"\b(?:no basket|not a goal|not a home run|foul ball|on the replay)\b",t,re.I):continue
        for kind,p in PATTERNS[league].items():
            match=re.search(p,t,re.I)
            if not match:continue
            # Rolling captions often repeat the same phrase. Conservative suppression
            # may miss a genuinely repeated event; only produce unverified hints.
            fingerprint=re.sub(r"[^\w ]","",t.casefold())
            key=(kind,fingerprint)
            if key in seen and abs(s-seen[key])<4:continue
            seen[key]=s
            result.append({"kind":kind,"mediaStartSeconds":s,"mediaEndSeconds":e,
                 "text":t,"source":"caption-hint","requiresEventVerification":True,
                 "takeoverAuthorized":False})
    return result
def report(path,league):
    p=Path(path)
    if p.suffix.lower() not in (".srt",".vtt") or p.stat().st_size>2_000_000:
        raise ValueError("Provide a local SRT or VTT file no larger than 2 MB")
    raw=p.read_text(encoding="utf-8-sig")
    return {"league":league,"cues":len(list(cues(raw))),"candidates":caption_hints(raw,league),
            "timebase":"relative-media-cue; not observed arrival or broadcast clock",
            "takeoverAuthorized":False}
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("captions");p.add_argument("--league",required=True,choices=PATTERNS);a=p.parse_args()
    print(json.dumps(report(a.captions,a.league),indent=2))
