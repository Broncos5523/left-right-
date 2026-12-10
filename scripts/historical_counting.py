"""Explicit counting fields in ESPN season-stat tables; never average fields."""
import math,re
FIELDS={'points':'totalpoints','totalpoints':'totalpoints','rebounds':'totalrebounds','totalrebounds':'totalrebounds','assists':'totalassists','totalassists':'totalassists','steals':'totalsteals','totalsteals':'totalsteals','blocks':'totalblocks','totalblocks':'totalblocks','turnovers':'totalturnovers','totalturnovers':'totalturnovers','offensiverebounds':'offensiverebounds','defensiverebounds':'defensiverebounds','fouls':'fouls'}
PAIRS={'fieldgoalsmadefieldgoalsattempted':('fgm','fga'),'threepointfieldgoalsmadethreepointfieldgoalsattempted':('fg3m','fg3a'),'freethrowsmadefreethrowsattempted':('ftm','fta')}
def number(v):
    if v is None or isinstance(v,bool) or str(v).strip()=='':return None
    try:
        n=float(v)
        return int(n) if math.isfinite(n) and n.is_integer() else n if math.isfinite(n) else None
    except (ValueError,TypeError):return None
def extract(stats):
    out={}
    for key,value in stats.items():
        category,_,field=key.partition(':');field=re.sub('[^a-z]','',field.lower())
        if field=='gamesplayed':out['gamesplayed']=number(value);continue
        if category.lower()!='totals':continue
        if field in FIELDS:out[FIELDS[field]]=number(value)
        if field in PAIRS:
            match=re.fullmatch(r'\s*(\d+)\s*[-/]\s*(\d+)\s*',str(value or ''))
            made,attempts=PAIRS[field]
            if match and int(match[1])<=int(match[2]):out[made]=int(match[1]);out[attempts]=int(match[2])
            else:out[made]=out[attempts]=None
    return out
def combine(rows):
    keys=set().union(*(set(r) for r in rows)) if rows else set()
    return {k:sum(r[k] for r in rows) if all(number(r.get(k)) is not None for r in rows) else None for k in sorted(keys)}
