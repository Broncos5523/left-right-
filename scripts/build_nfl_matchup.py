#!/usr/bin/env python3
"""Build a small pregame snapshot from public nflverse releases (stdlib only)."""
import argparse, csv, datetime as dt, gzip, io, json, pathlib, urllib.request
from collections import defaultdict

BASE = 'https://github.com/nflverse/nflverse-data/releases/download/'
MIN_CELL = 20

def number(value):
    try:
        n = float(value)
        return n if n == n and abs(n) != float('inf') else None
    except (TypeError, ValueError):
        return None

def fetch(path, cache):
    target = cache / pathlib.Path(path).name
    if not target.exists():
        request = urllib.request.Request(BASE + path, headers={'User-Agent': 'ManCaveAnalytics/1.0'})
        with urllib.request.urlopen(request, timeout=90) as response:
            target.write_bytes(response.read())
    raw = target.read_bytes()
    if path.endswith('.gz'):
        raw = gzip.decompress(raw)
    return list(csv.DictReader(io.StringIO(raw.decode('utf-8-sig'))))

def rate(hits, total):
    return round(hits / total, 5) if total else None

def summarize(rows, ftn):
    cells = defaultdict(list)
    dropbacks, sacks, charted, five, five_epa = 0, 0, 0, 0, []
    rz, rztd = set(), set()
    third, converted, explosive = 0, 0, 0
    for r in rows:
        is_pass = number(r.get('qb_dropback')) == 1
        if is_pass:
            dropbacks += 1
            sacks += number(r.get('sack')) == 1
            chart = ftn.get((r['game_id'], str(int(float(r['play_id'])))), {})
            rushers = number(chart.get('n_pass_rushers'))
            if rushers is not None:
                charted += 1
                if rushers >= 5:
                    five += 1
                    five_epa.append(number(r['epa']))
        direction = r.get('pass_location') if is_pass else r.get('run_location')
        kind = r.get('pass_length') if is_pass else 'run'
        if direction in ('left', 'middle', 'right') and kind in ('short', 'deep', 'run'):
            cells[kind + '_' + direction].append(number(r['epa']))
        yards = number(r.get('yards_gained'))
        explosive += yards is not None and yards >= (20 if is_pass else 10)
        if number(r.get('down')) == 3 and (number(r.get('ydstogo')) or 0) >= 7:
            third += 1
            converted += number(r.get('first_down')) == 1 or number(r.get('touchdown')) == 1
        yardline = number(r.get('yardline_100'))
        drive = (r['game_id'], r.get('fixed_drive') or r.get('drive'))
        if drive[1] and yardline is not None and yardline <= 20:
            rz.add(drive)
        if number(r.get('touchdown')) == 1 and r.get('td_team') == r.get('posteam'):
            rztd.add(drive)
    n = len(rows)
    return dict(n=n, epa=round(sum(number(r['epa']) for r in rows) / n, 5) if n else None,
                success=rate(sum(number(r.get('success')) == 1 for r in rows), n),
                cells={k: dict(n=len(v), epa=round(sum(v)/len(v),5)) for k,v in cells.items()},
                dropbacks=dropbacks, sacks=sacks, sackRate=rate(sacks, dropbacks),
                chartedDropbacks=charted, fiveRushers=five, fiveRate=rate(five, charted),
                epaVsFive=round(sum(five_epa)/len(five_epa),5) if five_epa else None,
                explosive=rate(explosive,n), explosiveN=n,
                thirdLong=rate(converted,third), thirdLongN=third,
                redZone=rate(len(rz & rztd),len(rz)), redZoneN=len(rz))

def build(pbp, charting, season, before):
    ftn = {}
    for r in charting:
        p = number(r.get('nflverse_play_id'))
        if p is not None:
            ftn[(r.get('nflverse_game_id'),str(int(p)))] = r
    games = defaultdict(list)
    for r in pbp:
        if (r.get('season_type') != 'REG' or r.get('game_date','9999') >= before
            or r.get('play_type') not in ('run','pass') or not r.get('posteam')
            or number(r.get('epa')) is None or number(r.get('qb_kneel')) == 1
            or number(r.get('qb_spike')) == 1):
            continue
        games[(r['game_id'], r['posteam'])].append(r)
    # One row per play; never double count repeated upstream records.
    for key, rr in games.items():
        games[key] = list({r['play_id']:r for r in rr}.values())
    offense, defense, recent = defaultdict(list), defaultdict(list), defaultdict(list)
    for (gid, team), rows in games.items():
        opponent = rows[0]['defteam']
        offense[team].extend(rows)
        defense[opponent].extend(rows)
        recent[team].append(dict(game=gid,date=rows[0]['game_date'],opponent=opponent,
                                  offense=summarize(rows,ftn)))
    teams = {}
    for team, rows in offense.items():
        trends = sorted(recent[team], key=lambda x:(x['date'],x['game']))
        for g in trends:
            g['defense'] = summarize(games.get((g['game'],g['opponent']),[]),ftn)
        teams[team] = dict(offense=summarize(rows,ftn), defense=summarize(defense[team],ftn),
                           games=len(trends), recent=trends[-6:])
    dates = [r['game_date'] for rows in games.values() for r in rows]
    return dict(schema=1,season=season,before=before,through=max(dates) if dates else None,
                generated=dt.datetime.now(dt.timezone.utc).isoformat(),minCell=MIN_CELL,
                source='nflverse; FTN Data via nflverse',
                definitions={'plays':'Regular season run/pass plays with EPA; excludes spikes and kneels',
                'success':'EPA > 0 (nflverse success flag)',
                'five':'5+ pass rushers / charted dropbacks, not a pressure rate',
                'sacks':'Sacks / dropbacks; offensive allowed or defensive generated',
                'heatmap':'Descriptive EPA by direction/depth; no forecast or composite edge score',
                'explosive':'Run gain >=10 yards; dropback gain >=20 yards',
                'thirdLong':'3rd down with 7+ to go; first down or TD',
                'redZone':'TD drives / drives with a qualifying snap at opponent 20 or closer'},teams=teams)

def main():
    p=argparse.ArgumentParser(); p.add_argument('--season',type=int,required=True)
    p.add_argument('--before',default=dt.datetime.now(dt.timezone.utc).date().isoformat())
    p.add_argument('--cache',default='/tmp/mancave-nflverse')
    p.add_argument('--output',default='data/nfl-matchup-pregame.json'); a=p.parse_args()
    cache=pathlib.Path(a.cache); cache.mkdir(parents=True,exist_ok=True)
    pbp=fetch(f'pbp/play_by_play_{a.season}.csv.gz',cache)
    try:
        chart=fetch(f'ftn_charting/ftn_charting_{a.season}.csv',cache)
    except Exception as e:
        print('Charting unavailable; protection panel will disclose missing data:',e); chart=[]
    result=build(pbp,chart,a.season,a.before)
    if len(result['teams']) != 32:
        raise SystemExit('Expected 32 teams; refusing to replace snapshot')
    out=pathlib.Path(a.output);out.parent.mkdir(parents=True,exist_ok=True)
    temporary=out.with_suffix('.tmp');temporary.write_text(json.dumps(result,separators=(',',':'),allow_nan=False))
    temporary.replace(out)
    print(json.dumps({'teams':len(result['teams']),'through':result['through'],'bytes':out.stat().st_size}))

if __name__ == '__main__': main()
