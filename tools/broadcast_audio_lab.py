"""Offline silent commentary lab. Local files only; never triggers production events."""
import argparse,json,re,time,math
from pathlib import Path

PATTERNS={
 "nba":{"basket":r"\b(?:makes|hits|drains|knocks down)\b.{0,45}\b(?:three(?:-pointer| pointer)?|two(?:-pointer| pointer)?|jumper|layup|basket|shot)\b","substitution":r"\b(?:checks in|enters the game|comes in for|substitution)\b"},
 "nfl":{"touchdown":r"\btouchdown\b","field_goal":r"\bfield goal\b.{0,25}\b(?:is good|good|through)\b","turnover":r"\b(?:intercepted|interception|fumble recovered)\b"},
 "nhl":{"goal":r"\b(?:he scores|she scores|they score|scores a goal|goal for)\b","penalty":r"\b(?:penalty called|two minutes for|five minutes for)\b"},
 "mlb":{"home_run":r"\b(?:home run|gone for a home run|grand slam)\b","strikeout":r"\b(?:strikes out|struck him out|strike three)\b","pitching_change":r"\b(?:pitching change|new pitcher)\b"}
}
PATTERNS["wnba"]=PATTERNS["nba"];PATTERNS["cbb"]=PATTERNS["nba"];PATTERNS["cfb"]=PATTERNS["nfl"]
EXCLUDE=re.compile(r"\b(?:replay|earlier|last game|last night|last season|almost|nearly|would have|could have|no goal|no touchdown|not a touchdown|misses|missed|overturned|called back|waved off|wide left|wide right|no good|if he|if she)\b",re.I)
def hints(league,segments):
    if league not in PATTERNS:raise ValueError("unsupported league")
    result=[]
    for s in segments:
        start,end=float(s["start"]),float(s["end"])
        if not all(map(math.isfinite,(start,end))) or start<0 or end<=start:continue
        text=str(s["text"]).strip()
        if float(s.get("avg_logprob",-99))<-.7 or float(s.get("no_speech_prob",1))>.35:continue
        if EXCLUDE.search(text):continue
        for kind,pattern in PATTERNS[league].items():
            if not re.search(pattern,text,re.I):continue
            if any(x["kind"]==kind and abs(x["start"]-start)<3 and x["text"].casefold()==text.casefold() for x in result):continue
            result.append({"kind":kind,"start":start,"end":end,"text":text,"requiresEventVerification":True,"source":"audio-commentary-hint"})
    return result
def transcribe(media,model_dir,league,threads):
    from faster_whisper import WhisperModel
    if not Path(media).is_file() or not Path(model_dir).is_dir():raise ValueError("Provide local media and local model directory")
    start=time.monotonic()
    model=WhisperModel(str(model_dir),device="cpu",compute_type="int8",cpu_threads=threads,num_workers=1,local_files_only=True)
    loaded=time.monotonic()
    segments,info=model.transcribe(str(media),language="en",beam_size=1,vad_filter=True,condition_on_previous_text=False,temperature=0)
    rows=[{"start":s.start,"end":s.end,"text":s.text.strip(),"avg_logprob":s.avg_logprob,"no_speech_prob":s.no_speech_prob} for s in segments]
    elapsed=time.monotonic()-loaded
    return {"league":league,"durationSeconds":info.duration,"modelLoadSeconds":round(loaded-start,3),"inferenceSeconds":round(elapsed,3),"offlineRealtimeFactor":round(elapsed/max(.001,info.duration),4),"segments":rows,"candidates":hints(league,rows),"caveat":"Offline timestamped hints only. Runtime excludes live ingestion and network delays; no player identity, score, or event confirmed."}
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("media");p.add_argument("--model-dir",required=True);p.add_argument("--league",choices=PATTERNS,required=True);p.add_argument("--threads",type=int,choices=range(1,9),default=2);p.add_argument("--output",required=True);a=p.parse_args()
    report=transcribe(a.media,a.model_dir,a.league,a.threads)
    Path(a.output).write_text(json.dumps(report,indent=2))
    print(json.dumps({k:v for k,v in report.items() if k!="segments"},indent=2))
