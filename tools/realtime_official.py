"""Official feed discovery and identity validation for shadow benchmarks only."""
from datetime import datetime,timedelta,timezone
import re
from realtime_providers import SPORTS,urls,verified

ALIASES={"nhl":{"SJ":"SJS","LA":"LAK","NJ":"NJD","TB":"TBL","MON":"MTL","WAS":"WSH","VEG":"VGK","UTAH":"UTA"},
         "nba":{"NY":"NYK","GS":"GSW","NO":"NOP","SA":"SAS","UTAH":"UTA","WSH":"WAS","BKN":"BKN","BRK":"BKN"},
         "mlb":{"WSH":"WSN","WAS":"WSN","CHW":"CWS","KC":"KCR","SD":"SDP","SF":"SFG","TB":"TBR"}}
def team(league,value):
    value=str(value or "").strip().upper()
    return ALIASES.get(league,{}).get(value,value)
def instant(value):
    dt=datetime.fromisoformat(str(value).replace("Z","+00:00"))
    if dt.tzinfo is None:raise ValueError("missing timezone")
    return dt.astimezone(timezone.utc)
def identity(league,summary):
    h=summary["header"]; c=h["competitions"][0]
    sides={x["homeAway"]:team(league,x["team"]["abbreviation"]) for x in c["competitors"]}
    if not sides.get("away") or not sides.get("home"):raise ValueError("missing teams")
    return sides["away"],sides["home"],instant(c.get("date") or h.get("date"))
def matches(league,expected,rows):
    away,home,start=expected
    candidates=set()
    for gid,a,h,stamp in rows:
        if team(league,a)!=away or team(league,h)!=home:continue
        try:delta=abs((instant(stamp)-start).total_seconds())
        except (ValueError,TypeError):continue
        if delta<=3*3600 and re.fullmatch(r"\d{5,15}",str(gid)):candidates.add(str(gid))
    # Never guess among doubleheaders, postponed games, or duplicate schedules.
    return next(iter(candidates)) if len(candidates)==1 else None
def official_id(league,summary,fetch):
    expected=identity(league,summary);start=expected[2]
    if league=="nhl":
        d=fetch("https://api-web.nhle.com/v1/schedule/"+(start-timedelta(days=1)).date().isoformat())
        rows=[(g.get("id"),g.get("awayTeam",{}).get("abbrev"),g.get("homeTeam",{}).get("abbrev"),g.get("startTimeUTC")) for w in d.get("gameWeek",[]) for g in w.get("games",[])]
    elif league in ("nba","wnba"):
        # Today's scoreboard only; historical and out-of-window matches safely fail.
        d=fetch("https://cdn."+league+".com/static/json/liveData/scoreboard/todaysScoreboard_00.json")
        rows=[(g.get("gameId"),g.get("awayTeam",{}).get("teamTricode"),g.get("homeTeam",{}).get("teamTricode"),g.get("gameTimeUTC")) for g in d.get("scoreboard",{}).get("games",[])]
    elif league=="mlb":
        from urllib.parse import urlencode
        q=urlencode({"sportId":1,"startDate":(start-timedelta(days=1)).date().isoformat(),"endDate":start.date().isoformat(),"hydrate":"team"})
        d=fetch("https://statsapi.mlb.com/api/v1/schedule?"+q)
        rows=[(g.get("gamePk"),g.get("teams",{}).get("away",{}).get("team",{}).get("abbreviation"),g.get("teams",{}).get("home",{}).get("team",{}).get("abbreviation"),g.get("gameDate")) for day in d.get("dates",[]) for g in day.get("games",[])]
    else:return None
    return matches(league,expected,rows)
def official_url(league,gid):
    if league in ("nba","wnba") and re.fullmatch(r"\d{10}",gid):
        return "https://cdn."+league+".com/static/json/liveData/playbyplay/playbyplay_"+gid+".json"
    if league=="nhl" and re.fullmatch(r"20\d{8}",gid):
        return "https://api-web.nhle.com/v1/gamecenter/"+gid+"/play-by-play"
    if league=="mlb" and re.fullmatch(r"\d{5,10}",gid):
        return "https://statsapi.mlb.com/api/v1.1/game/"+gid+"/feed/live"
    raise ValueError("unsupported official ID")
def official_plays(league,gid,data):
    if league in ("nba","wnba"):
        g=data.get("game") or {}
        if str(g.get("gameId"))!=gid:raise ValueError("wrong official game")
        return g.get("actions",[])
    if league=="nhl":
        if str(data.get("id"))!=gid:raise ValueError("wrong official game")
        return data.get("plays",[])
    if league=="mlb":
        if str(data.get("gamePk"))!=gid:raise ValueError("wrong official game")
        return data.get("liveData",{}).get("plays",{}).get("allPlays",[])
    raise ValueError("unsupported league")
def espn_scoreboard(league,fetch,date=None):
    suffix="?dates="+date if date and re.fullmatch(r"\d{8}",date) else ""
    d=fetch("https://site.api.espn.com/apis/site/v2/sports/"+SPORTS[league]+"/scoreboard"+suffix)
    events=d.get("events",[])
    return sorted([e for e in events if str(e.get("id","")).isdigit()],key=lambda e:{"in":0,"pre":2,"post":1}.get(e.get("status",{}).get("type",{}).get("state"),3))
def discover(league,fetch,date=None):
    for event in espn_scoreboard(league,fetch,date)[:3]:
        eid=str(event["id"])
        summary=verified("espn-summary",fetch(urls(league,eid)["espn-summary"]),eid)
        gid=official_id(league,summary,fetch)
        if gid:
            data=fetch(official_url(league,gid))
            plays=official_plays(league,gid,data)
            return {"league":league,"espnId":eid,"officialId":gid,"status":event.get("status",{}).get("type",{}).get("state"),"plays":len(plays),"matchup":identity(league,summary)[:2]}
    return None
