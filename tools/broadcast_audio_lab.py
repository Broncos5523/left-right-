"""Offline silent commentary lab. Local files only; never triggers production events."""
import argparse,json,re,time,math
from pathlib import Path

PATTERNS={
 "nba":{"basket":r"\b(?:makes|hits|drains|knocks down)\b.{0,45}?\b(?:three(?:[ -]pointer)?|3(?:[ -]pointer)?|two(?:[ -]pointer)?|jumper|lay[ -]?up|dunk|free throw|basket|shot)\b","substitution":r"\b(?:checks in|enters the game|comes in for|substitution)\b"},
 "nfl":{"touchdown":r"\btouchdown\b","field_goal":r"\bfield goal\b.{0,25}\b(?:is good|good|through)\b","turnover":r"\b(?:intercepted|interception|fumble recovered)\b"},
 "nhl":{"goal":r"\b(?:he scores|she scores|they score|scores a goal|goal for)\b","penalty":r"\b(?:penalty called|two minutes for|five minutes for)\b"},
 "mlb":{"home_run":r"\b(?:home run|gone for a home run|grand slam)\b","strikeout":r"\b(?:strikes out|struck him out|strike three)\b","pitching_change":r"\b(?:pitching change|new pitcher)\b"}
}
PATTERNS["wnba"]=PATTERNS["nba"];PATTERNS["cbb"]=PATTERNS["nba"];PATTERNS["cfb"]=PATTERNS["nfl"]
PATTERNS["nba"]["basket"] += r"|\b(?:shot|three(?:[ -]pointer)?|3(?:[ -]pointer)?|jumper|lay[ -]?up|dunk|free throw)\b.{0,70}?\b(?:makes it(?= from\b|[.!?,]|$)|knocks it down\b|puts it in\b)"
EXCLUDE=re.compile(r"\b(?:replay|earlier|last game|last night|last season|almost|nearly|would have|could have|no goal|no touchdown|no basket|no score|not a touchdown|not a goal|not a home run|foul ball|misses|missed|overturned|called back|waved off|wide left|wide right|no good|if he|if she|if they)\b|\b(?:did not|does not|didn't|doesn't|has not|hasn't)\b.{0,45}\b(?:score|make|hit|enter|check|strike|touchdown|home run)\b",re.I)
def event_kinds(league,text):
    """Conservative text hints shared by audio, streaming callbacks and captions."""
    if league not in PATTERNS:raise ValueError("unsupported league")
    if not isinstance(text,str) or not text.strip() or len(text)>4000:return []
    text=" ".join(text.replace("’","'").split())
    text=re.sub(r"\btouch[ -]+down\b","touchdown",text,flags=re.I)
    if re.search(r"\b(?:looks like|ball is foul|call back|points come off|wav(?:e[sd]?|ing) (?:it )?off)\b",text,re.I):return []
    if EXCLUDE.search(text) or re.search(r"\b(?:no|not|isn't|wasn't)\s+(?:(?:a|an|the)\s+)?(?:touchdown|basket|goal|home run|score|strikeout|substitution)\b",text,re.I):return []
    return [kind for kind,pattern in PATTERNS[league].items() if re.search(pattern,text,re.I)]
def hints(league,segments):
    if league not in PATTERNS:raise ValueError("unsupported league")
    result=[]
    for s in segments:
        if not isinstance(s,dict):continue
        try:
            start,end=float(s["start"]),float(s["end"])
            logprob=float(s.get("avg_logprob",-99));no_speech=float(s.get("no_speech_prob",1))
            compression=float(s.get("compression_ratio",0))
        except (KeyError,TypeError,ValueError):continue
        if not all(map(math.isfinite,(start,end,logprob,no_speech,compression))) or start<0 or end<=start:continue
        text=s.get("text")
        if not isinstance(text,str):continue
        text=text.strip()
        if logprob<-.7 or not 0<=no_speech<=.35 or not 0<=compression<=2.4:continue
        for kind in event_kinds(league,text):
            if any(x["kind"]==kind and abs(x["start"]-start)<3 and x["text"].casefold()==text.casefold() for x in result):continue
            result.append({"kind":kind,"start":start,"end":end,"text":text,"requiresEventVerification":True,"source":"audio-commentary-hint"})
    return result
def transcribe(media,model_dir,league,threads,roster=None,profile="roster"):
    from broadcast_speech_config import decode_options,prepare_local_inference
    prepare_local_inference()
    from faster_whisper import WhisperModel
    if not Path(media).is_file() or not Path(model_dir).is_dir():raise ValueError("Provide local media and local model directory")
    start=time.monotonic()
    model=WhisperModel(str(model_dir),device="cpu",compute_type="int8",cpu_threads=threads,num_workers=1,local_files_only=True)
    loaded=time.monotonic()
    segments,info=model.transcribe(str(media),**decode_options(profile,league,roster or []))
    rows=[{"start":s.start,"end":s.end,"text":s.text.strip(),"avg_logprob":s.avg_logprob,"no_speech_prob":s.no_speech_prob,"compression_ratio":s.compression_ratio} for s in segments]
    elapsed=time.monotonic()-loaded
    return {"league":league,"profile":profile,"durationSeconds":info.duration,"modelLoadSeconds":round(loaded-start,3),"inferenceSeconds":round(elapsed,3),"offlineRealtimeFactor":round(elapsed/max(.001,info.duration),4),"segments":rows,"candidates":hints(league,rows),"takeoverAuthorized":False,"caveat":"Offline timestamped hints only. Runtime excludes live ingestion and network delays; no player identity, score, or event confirmed."}
if __name__=="__main__":
    from broadcast_speech_config import PROFILES
    p=argparse.ArgumentParser();p.add_argument("media");p.add_argument("--model-dir",required=True);p.add_argument("--league",choices=PATTERNS,required=True);p.add_argument("--threads",type=int,choices=range(1,9),default=2);p.add_argument("--output",required=True);p.add_argument("--profile",choices=PROFILES,default="roster");p.add_argument("--roster");a=p.parse_args()
    roster=[]
    if a.roster:
        roster_file=Path(a.roster)
        if not roster_file.is_file() or roster_file.stat().st_size>100_000:raise ValueError("Local roster JSON up to 100 KB required")
        roster=json.loads(roster_file.read_text())
    report=transcribe(a.media,a.model_dir,a.league,a.threads,roster=roster,profile=a.profile)
    Path(a.output).write_text(json.dumps(report,indent=2))
    print(json.dumps({k:v for k,v in report.items() if k!="segments"},indent=2))
