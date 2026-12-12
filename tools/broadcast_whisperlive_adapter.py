"""WhisperLive completed-segment adapter. No network or production writes.
Roster context is vocabulary, never proof of player identity. Input must be
owned/authorized commentary. Call reset on a new source, game or reconnect.
"""
import math,re,unicodedata
from collections import deque
from broadcast_audio_lab import PATTERNS,EXCLUDE
TERMS={
"nba":"three-pointer, layup, dunk, free throw, substitution, timeout, rebound",
"wnba":"three-pointer, layup, dunk, free throw, substitution, timeout, rebound",
"cbb":"three-pointer, layup, free throw, substitution, timeout, rebound",
"nfl":"touchdown, field goal, interception, fumble, sack, safety, fourth down",
"cfb":"touchdown, field goal, interception, fumble, sack, safety, fourth down",
"nhl":"goal, save, power play, penalty, icing, offside, faceoff",
"mlb":"home run, strikeout, pitching change, walk, stolen base, grand slam"}
def norm(s):
    s=unicodedata.normalize("NFKD",s.casefold())
    return " ".join(re.findall(r"[a-z0-9]+","".join(ch for ch in s if not unicodedata.combining(ch))))
def roster_context(league,roster):
    if league not in TERMS:raise ValueError("unsupported league")
    if not isinstance(roster,list) or len(roster)>200:raise ValueError("invalid roster")
    players={}
    for p in roster:
        if not isinstance(p,dict):continue
        name=p.get("name");pid=p.get("id")
        if not isinstance(name,str) or not isinstance(pid,str) or not pid or not 2<=len(name)<=70:continue
        if not all(ch.isalpha() or ch in " .-'’" for ch in name):continue
        if len(norm(name).split())<2:continue
        players[pid]=name.strip()
    names=list(dict.fromkeys(players.values()))
    vocab=", ".join(names)
    # Prefer full names; bound model context. No fabricated identities.
    prompt=("Live sports commentary. Vocabulary: "+TERMS[league]+". Players: "+vocab)[:1500]
    return {"initial_prompt":prompt,"hotwords":(TERMS[league]+", "+vocab)[:1500],
            "players":players}
class TranscriptAdapter:
    def __init__(self,league,event_id,roster):
        if not isinstance(event_id,str) or not event_id:raise ValueError("game required")
        self.league=league;self.event_id=event_id;self.context=roster_context(league,roster);self.reset()
    def reset(self):
        self.session=None;self.last_end=-1;self.seen=deque(maxlen=256)
    def client_options(self):
        # Compatible with TranscriptionClient (not StreamingTranscriptionClient).
        return {k:self.context[k] for k in ("initial_prompt","hotwords")} | {
            "lang":"en","mute_audio_playback":True,"save_output_recording":False,
            "log_transcription":False,"use_vad":True,"no_speech_thresh":.35,"avg_logprob_thresh":-.7}
    def ingest(self,segments,*,session,observed_at,live_verified=False):
        if (not live_verified or not isinstance(session,str) or not session or
            type(observed_at) not in (int,float) or not math.isfinite(observed_at) or
            not isinstance(segments,list)):
            self.reset();return []
        parsed=[]
        for s in segments[:100]:
            if not isinstance(s,dict) or s.get("completed") is not True:continue
            try:a,b=float(s["start"]),float(s["end"])
            except (KeyError,ValueError,TypeError):continue
            t=s.get("text")
            if not all(map(math.isfinite,(a,b))) or a<0 or b<=a or not isinstance(t,str) or not 0<len(t.strip())<=1000:continue
            parsed.append((a,b,t.strip()))
        parsed.sort(key=lambda x:(x[0],x[1]))
        if session!=self.session:
            self.reset();self.session=session
            # Suppress history on first callback/reconnect.
            self.last_end=max((b for a,b,t in parsed),default=-1);return []
        result=[]
        for a,b,t in parsed:
            key=(a,b,norm(t))
            if key in self.seen or b<=self.last_end or a<self.last_end-.1:continue
            self.seen.append(key);self.last_end=b
            if EXCLUDE.search(t):continue
            n=" "+norm(t)+" "
            matches=[pid for pid,name in self.context["players"].items() if " "+norm(name)+" " in n]
            for kind,pattern in PATTERNS[self.league].items():
                if not re.search(pattern,t,re.I):continue
                result.append({"kind":kind,"eventId":self.event_id,"league":self.league,
                    "source":"whisperlive-completed-segment","sourceSession":session,
                    "mediaStartSeconds":a,"mediaEndSeconds":b,"observedAt":observed_at,
                    "text":t,"playerCandidateId":matches[0] if len(matches)==1 else None,
                    "confidence":None,"requiresEventVerification":True,"takeoverAuthorized":False})
        return result
