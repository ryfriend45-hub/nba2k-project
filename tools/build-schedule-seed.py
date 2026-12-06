"""Builds seeds/schedule-<season>.json from ESPN's weekly NBA schedule pages saved as HTML
(https://www.espn.com/nba/schedule/_/date/YYYYMMDD). Keeps only the schedule: date, tip-off,
teams, national TV. Real-world scores and leaders are dropped: the owner's league plays its own.

MyNBA uses the real regular-season schedule. Dynamic in the league (owner, December 2026):
the playoffs (never taken from here) and the NBA Cup knockout rounds. Games on the Cup knockout
dates, and games ESPN lists as TBD, are marked tentative: they may not exist in the league.
Run: python3 tools/build-schedule-seed.py <folder of pages> <season label, e.g. 2026-27>"""
import json, os, re, sys, glob

src, season = sys.argv[1], sys.argv[2]
ABBR = {'UTAH': 'UTA', 'WSH': 'WAS', 'GSW': 'GS', 'NYK': 'NY', 'SAS': 'SA', 'NOP': 'NO'}
NAME_FIX = {'LA Clippers': 'Los Angeles Clippers'}
games = {}
for f in sorted(glob.glob(os.path.join(src, 'espn*.html'))):
    t = open(f, encoding='utf-8', errors='replace').read()
    m = re.search(r"window\['__espnfitt__'\]\s*=\s*(\{.*?\});\s*</script>", t, re.S)
    if not m: continue
    events = json.loads(m.group(1))['page']['content'].get('events', {})
    for day, evs in events.items():
        for e in evs:
            comp = {('home' if c.get('isHome') else 'away'): c for c in e.get('competitors', [])}
            if 'home' not in comp or 'away' not in comp: continue
            note = ' '.join(str(n.get('headline', n)) if isinstance(n, dict) else str(n) for n in (e.get('notes') or []))
            seasonType = (e.get('season') or {}).get('slug') or (e.get('season') or {}).get('type')
            if str(seasonType) in ('post-season', '3', 'preseason', '1') or re.search(r'pre-?season', note, re.I): continue
            team = lambda c: {'abbr': ABBR.get(c['abbrev'], c['abbrev']), 'name': NAME_FIX.get(c['displayName'], c['displayName'])}
            g = {'espnId': e['id'], 'date': f'{day[:4]}-{day[4:6]}-{day[6:]}', 'tipoffUtc': e.get('date'),
                 'away': team(comp['away']), 'home': team(comp['home']),
                 'nationalTv': [b['name'] for b in e.get('broadcasts', []) if b.get('market') == 'National'],
                 'note': note or None, 'neutral': bool(e.get('neutralSite')),
                 'tbd': bool(e.get('tbd')) or 'TBD' in (comp['away']['abbrev'], comp['home']['abbrev'])}
            games[e['id']] = g

out = sorted(games.values(), key=lambda g: (g['date'], g['tipoffUtc'] or '', g['home']['abbr']))
# NBA Cup knockout window: ESPN lists the Cup final as a neutral-site TBD game in December, with the
# knockout games in the days before it. Everything from four days before the final through the final is
# tentative (the league decides who plays), as is any game with a TBD team.
from datetime import date, timedelta
finals = [g['date'] for g in out if g['tbd'] and g['neutral'] and g['date'][5:7] == '12']
cup_to = max(finals) if finals else None
cup_from = (date.fromisoformat(cup_to) - timedelta(days=4)).isoformat() if cup_to else None
for g in out:
    g['tentative'] = g['tbd'] or bool(cup_from and cup_from <= g['date'] <= cup_to)
doc = {'season': season, 'source': 'ESPN NBA schedule pages, fetched December 2026; schedule only, no results',
       'dynamic': 'Playoffs and NBA Cup knockout rounds come from the league itself; tentative games may not exist there.',
       'cupKnockout': {'from': cup_from, 'to': cup_to}, 'games': out}
path = os.path.join(os.path.dirname(__file__), '..', 'seeds', f'schedule-{season}.json')
json.dump(doc, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
print(len(out), 'games', sum(g['tentative'] for g in out), 'tentative; cup knockout', cup_from, cup_to, '; last', out[-1]['date'] if out else None)
