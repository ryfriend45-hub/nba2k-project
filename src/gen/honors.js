// Awards data for PressBox's honorsHtml() ("Program honors") and awardsHtml()
// ("The awards"), cfb-ref web/index.html. Pure lookups over the archive's
// two award tables: history_awards (the league's record book, seeds/
// nba-history.json) and awards (each player's career honors, from the save's
// own records). No desk, no model call.

// A franchise's lineage by the team names it played under. The NBA counts
// the 1988-2002 Charlotte Hornets and the 2004-14 Bobcats as today's
// Hornets; the 2002-13 New Orleans Hornets belong to the Pelicans.
const FRANCHISE_NAMES = { CHA: ['Charlotte Hornets', 'Charlotte Bobcats'] };

const ORD = { 1: 'first', 2: 'second', 3: 'third' };
const NAMES = {
  MVP: 'Most Valuable Player', FINALS_MVP: 'Finals MVP', ROY: 'Rookie of the Year', DPOY: 'Defensive Player of the Year',
  SIXMOY: 'Sixth Man of the Year', MIP: 'Most Improved Player', COY: 'Coach of the Year', CLUTCH: 'Clutch Player of the Year',
  ALL_STAR_START: 'All-Star starter', ALL_STAR_RES: 'All-Star reserve', CHAMPION: 'NBA champion', NBA_CUP: 'NBA Cup winner',
};
const TEAMS = { ALL_NBA: 'All-NBA', ALL_DEFENSE: 'All-Defensive', ALL_ROOKIE: 'All-Rookie' };
/** 'All-NBA second team', 'Rookie of the Year', ... */
export function awardLabel(award, value) {
  if (TEAMS[award]) return ORD[value] ? `${TEAMS[award]} ${ORD[value]} team` : TEAMS[award];
  return NAMES[award] ?? award;
}
// PressBox's "big" award (its Heisman): the honor card turns gold.
export const BIG_AWARDS = new Set(['MVP', 'FINALS_MVP']);

/**
 * Every honor won while playing for `team`'s franchise: the record book's,
 * plus the save's own (All-Star and All-Rookie picks the record book doesn't
 * keep), one row per season/award/player. Newest season first.
 * roster: names on the team now (to tag "Still on the roster").
 * positions: Map name -> position, where the roster snapshot knows it.
 */
export function franchiseHonors(archive, team, { roster = [], positions = new Map() } = {}) {
  const names = FRANCHISE_NAMES[team] ?? [archive.one('SELECT home_name AS n FROM games WHERE home = ? LIMIT 1', [team])?.n].filter(Boolean);
  const rows = [
    ...(names.length ? archive.all(`SELECT season, award, value, name FROM history_awards WHERE team IN (${names.map(() => '?').join(',')})`, names) : []),
    ...archive.all('SELECT season, award, value, name FROM awards WHERE team = ?', [team]),
  ];
  const seen = new Set(), onRoster = new Set(roster);
  const out = [];
  for (const r of rows) {
    const key = `${r.season}|${r.award}|${r.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ season: r.season, award: r.award, label: awardLabel(r.award, r.value), name: r.name,
      position: positions.get(r.name) ?? null, onRoster: onRoster.has(r.name), big: BIG_AWARDS.has(r.award) });
  }
  return out.sort((a, b) => b.season.localeCompare(a.season) || a.name.localeCompare(b.name));
}

/**
 * PressBox's snapshot.awards, for the NBA: this season's honors once the save
 * has handed them out (the awards table fills in as the game announces them).
 * Individual awards first, then `team`'s players on the All-NBA/All-Star teams.
 */
export function seasonAwards(archive, season, team, { positions = new Map() } = {}) {
  const rows = archive.all('SELECT award, value, name, team FROM awards WHERE season = ?', [season]);
  if (!rows.length) return null;
  const national = rows.filter((r) => NAMES[r.award] && r.award !== 'CHAMPION')
    .map((r) => ({ label: awardLabel(r.award, r.value), name: r.name, position: positions.get(r.name) ?? null, team: r.team, ours: r.team === team }));
  const groups = (award) => [1, 2, 3].map((v) => ({ label: awardLabel(award, v), players: rows.filter((r) => r.award === award && r.value === v && r.team === team).map((r) => ({ name: r.name, position: positions.get(r.name) ?? null })) }))
    .filter((g) => g.players.length);
  return { national, teams: [...groups('ALL_NBA'), ...groups('ALL_DEFENSE'), ...groups('ALL_ROOKIE')] };
}
