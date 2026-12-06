"""Builds seeds/nba-history.json (real NBA history before the owner's league) from
Wikipedia pages saved as HTML (CC BY-SA 4.0). Run: python3 tools/build-history-seed.py <folder of pages>
Pages: List_of_NBA_champions, NBA_Most_Valuable_Player_Award, Bill_Russell_NBA_Finals_Most_Valuable_Player_Award,
NBA_Rookie_of_the_Year_Award, NBA_Defensive_Player_of_the_Year_Award, NBA_Sixth_Man_of_the_Year_Award,
NBA_Most_Improved_Player_Award, NBA_Coach_of_the_Year_Award, All-NBA_Team (fetched via /api/rest_v1/page/html/<title>)."""
import io, json, re, sys, os
import pandas as pd

src = sys.argv[1]
page = lambda name: pd.read_html(io.StringIO(open(os.path.join(src, name + '.html'), encoding='utf-8').read()))

def clean(s):
    if s is None or (isinstance(s, float) and s != s): return None
    s = re.sub(r'\[[^\]]*\]', '', str(s))          # footnotes
    s = re.sub(r'\([^)]*\)', '', s)                 # (2), (3, 0–3)
    s = re.sub(r'[*†^‡#§+~]', '', s)                # Hall of Fame and other marks
    return re.sub(r'\s+', ' ', s).strip() or None

def label(season):
    """'2025–26' or 2026 (year the season ended) -> '2025-26'."""
    s = clean(season)
    if s is None: return None
    m = re.match(r'^(\d{4})[–-](\d{2})', s)
    if m: return f'{m.group(1)}-{m.group(2)}'
    m = re.match(r'^(\d{4})$', s)
    if m: y = int(m.group(1)); return f'{y-1}-{str(y)[-2:]}'
    return None

out = {'source': 'Wikipedia (CC BY-SA 4.0), fetched December 2026; checked against the owner\'s league where they overlap',
       'champions': [], 'awards': []}

champ = max(page('List_of_NBA_champions'), key=lambda t: t.shape[0] if 'Result' in t.columns else 0)
for _, r in champ.iterrows():
    season = label(r['Year'])
    res = re.match(r'^(\d)\D+(\d)$', str(r['Result']).strip())
    if not season or not res: continue
    w, e = int(res.group(1)), int(res.group(2))
    west, east = clean(r['Western champion']), clean(r['Eastern champion'])
    winner, loser = (west, east) if w > e else (east, west)
    fmvp = [c for c in champ.columns if str(c).startswith('Finals MVP')]
    out['champions'].append({'season': season, 'champion': winner, 'runnerUp': loser, 'series': f'{max(w, e)}-{min(w, e)}',
                             'finalsMvp': clean(r[fmvp[0]]) if fmvp else None})

def simple(name, award, who='Player'):
    t = max(page(name), key=lambda t: t.shape[0] if 'Season' in t.columns or 'Year' in t.columns else 0)
    col = 'Season' if 'Season' in t.columns else 'Year'
    for _, r in t.iterrows():
        season = label(r[col]); person = clean(r.get(who))
        if season and person: out['awards'].append({'season': season, 'award': award, 'name': person, 'team': clean(r.get('Team'))})

simple('NBA_Most_Valuable_Player_Award', 'MVP')
simple('Bill_Russell_NBA_Finals_Most_Valuable_Player_Award', 'FINALS_MVP')
simple('NBA_Rookie_of_the_Year_Award', 'ROY')
simple('NBA_Defensive_Player_of_the_Year_Award', 'DPOY')
simple('NBA_Sixth_Man_of_the_Year_Award', 'SIXMOY')
simple('NBA_Most_Improved_Player_Award', 'MIP')
simple('NBA_Coach_of_the_Year_Award', 'COY', who='Coach')

for t in page('All-NBA_Team'):
    cols = [c if isinstance(c, str) else ' '.join(dict.fromkeys(map(str, c))) if isinstance(c, tuple) else str(c) for c in t.columns]
    t.columns = cols
    if 'Season' not in cols: continue
    for n, team in enumerate(['First team', 'Second team', 'Third team'], 1):
        pc = next((c for c in cols if c.startswith(team) and c.endswith('Players')), None)
        tc = next((c for c in cols if c.startswith(team) and c.endswith('Teams')), None)
        if not pc: continue
        for _, r in t.iterrows():
            season = label(r['Season']); person = clean(r[pc])
            if season and person: out['awards'].append({'season': season, 'award': 'ALL_NBA', 'value': n, 'name': person, 'team': clean(r[tc]) if tc else None})

seen = set(); awards = []
for a in out['awards']:
    k = (a['season'], a['award'], a.get('value'), a['name'])
    if k not in seen: seen.add(k); awards.append(a)
out['awards'] = sorted(awards, key=lambda a: (a['season'], a['award'], a.get('value') or 0, a['name']))
out['champions'].sort(key=lambda c: c['season'])
json.dump(out, open(os.path.join(os.path.dirname(__file__), '..', 'seeds', 'nba-history.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
from collections import Counter
print(len(out['champions']), 'champions', Counter(a['award'] for a in out['awards']))
