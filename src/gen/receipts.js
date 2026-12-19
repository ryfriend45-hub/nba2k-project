// Receipts (PressBox's stances): the cast's takes and how they held up,
// settled by the archive's own numbers. The Ten-Day's locks are game picks
// against the real slate; The Rebuttal and The Night Shift each name a few
// checkable takes (a game winner, a team's wins over its next games, a
// player's average). Pure arithmetic: nothing here is written by a model.

// "Thunder 118, Rockets 109 — why; ..." (the Ten-Day desk writes the locks as one note).
export function parseLocks(note, teamOf) {
  const out = [];
  // Each lock is "Winner 118, Loser 112 — why", one after another, split by
  // semicolons or by sentences: a lock's why runs to the next lock.
  const text = String(note ?? '');
  const name = "(?:[A-Z]|76)[\\w']*(?: [A-Z0-9][\\w']*)*"; // capitalized words only (and the 76ers), so a name never starts mid-sentence
  const re = new RegExp(`(${name}) (\\d{2,3}), (${name}) (\\d{2,3})\\s*[—–-]+\\s*`, 'g');
  const heads = [...text.matchAll(re)];
  heads.forEach((m, i) => {
    const why = text.slice(m.index + m[0].length, heads[i + 1]?.index ?? text.length).trim().replace(/[;.\s]+$/, '');
    out.push({ winner: m[1].trim(), ws: +m[2], loser: m[3].trim(), ls: +m[4], why, wa: teamOf(m[1]), la: teamOf(m[3]) });
  });
  return out;
}

// Every take in one edition, with the test the numbers can settle.
export function stancesOf(edition, number, asOf, teamOf) {
  const out = [];
  const locks = parseLocks(edition?.shows?.tenDay?.locks?.note, teamOf);
  locks.forEach((l, i) => {
    if (!l.wa || !l.la) return;
    out.push({ id: `${number}:tenDay:${i}`, edition: number, source: 'tenDay', name: edition.shows.tenDay.host ?? 'Jace Rudd', claim: `${l.winner} ${l.ws}, ${l.loser} ${l.ls}: ${l.why}.`, test: { kind: 'game_winner', team: l.wa, opponent: l.la, after: asOf } });
  });
  for (const src of ['rebuttal', 'nightShift']) {
    (edition?.shows?.[src]?.takes ?? []).forEach((t, i) => {
      const team = teamOf(t.team) ?? (String(t.team ?? '').length === 3 ? t.team.toUpperCase() : null);
      const opponent = teamOf(t.opponent) ?? (String(t.opponent ?? '').length === 3 ? t.opponent.toUpperCase() : null);
      const test = t.kind === 'game_winner' && team && opponent ? { kind: 'game_winner', team, opponent, after: asOf }
        : t.kind === 'team_wins' && team && t.games > 0 ? { kind: 'team_wins', team, value: t.value, games: Math.min(10, t.games), after: asOf }
        : t.kind === 'player_avg' && t.player && ['pts', 'reb', 'ast'].includes(t.stat) && t.games > 0 ? { kind: 'player_avg', player: t.player, stat: t.stat, value: t.value, games: Math.min(10, t.games), after: asOf }
        : null;
      const claim = t.claim?.trim() || takeLine(t);
      if (test && claim) out.push({ id: `${number}:${src}:${i}`, edition: number, source: src, name: t.by, claim, test });
    });
  }
  return out;
}

const STAT = { pts: 'points', reb: 'rebounds', ast: 'assists' };

// A take whose sentence came back empty (the fact gate can cut a line it
// couldn't place) still made its call on air: say it from its own fields.
export function takeLine(t) {
  if (t.kind === 'player_avg' && t.player) return `${t.player} averages ${t.value} ${STAT[t.stat] ?? t.stat} a game over the next ${t.games} games.`;
  if (t.kind === 'team_wins' && t.team) return `${t.team} wins ${t.value} of its next ${t.games} games.`;
  if (t.kind === 'game_winner' && t.team && t.opponent) return `${t.team} beats ${t.opponent} the next time they meet.`;
  return '';
}
export function fillTakes(show) {
  for (const t of show?.takes ?? []) if (!String(t.claim ?? '').trim()) t.claim = takeLine(t);
  if (show?.takes) show.takes = show.takes.filter((t) => t.claim);
  return show;
}
const won = (g, abbr) => (g.home.abbr === abbr ? g.home.pts > g.away.pts : g.away.pts > g.home.pts);
const final = (g) => `${g.away.abbr} ${g.away.pts}, ${g.home.abbr} ${g.home.pts} on ${g.date}`;

// Settle each take against the games played since it was made.
export function settle(stances, archive, season) {
  const games = archive.seasonGames(season);
  const linesFor = (name, ids) => (ids.length ? archive.all(`SELECT * FROM player_game_lines WHERE name = ? AND game_id IN (${ids.map(() => '?').join(',')})`, [name, ...ids]) : []);
  return stances.map((s) => {
    const t = s.test, after = games.filter((g) => g.date > t.after);
    if (t.kind === 'game_winner') {
      const g = after.find((x) => (x.home.abbr === t.team && x.away.abbr === t.opponent) || (x.home.abbr === t.opponent && x.away.abbr === t.team));
      if (!g) return { ...s, status: 'open', progress: 'The game hasn\'t been played yet.' };
      return { ...s, status: won(g, t.team) ? 'right' : 'wrong', ruling: { date: g.date, why: `Final: ${final(g)}.` } };
    }
    if (t.kind === 'team_wins') {
      const mine = after.filter((g) => g.home.abbr === t.team || g.away.abbr === t.team).slice(0, t.games);
      const w = mine.filter((g) => won(g, t.team)).length;
      if (mine.length < t.games) return { ...s, status: w >= t.value ? 'right' : mine.length - w > t.games - t.value ? 'wrong' : 'open', progress: `${w}-${mine.length - w} through ${mine.length} of ${t.games}.`, ...(w >= t.value || mine.length - w > t.games - t.value ? { ruling: { date: mine.at(-1)?.date, why: `${t.team} went ${w}-${mine.length - w} in those games.` } } : {}) };
      return { ...s, status: w >= t.value ? 'right' : 'wrong', ruling: { date: mine.at(-1).date, why: `${t.team} went ${w}-${t.games - w} over its next ${t.games}.` } };
    }
    if (t.kind === 'player_avg') {
      const ls = linesFor(t.player, after.map((g) => g.id));
      const order = new Map(after.map((g, i) => [g.id, i]));
      const mine = ls.sort((a, b) => order.get(a.game_id) - order.get(b.game_id)).slice(0, t.games);
      const avg = mine.length ? Math.round((mine.reduce((x, l) => x + (l[t.stat] ?? 0), 0) / mine.length) * 10) / 10 : 0;
      if (mine.length < t.games) return { ...s, status: 'open', progress: mine.length ? `${avg} ${STAT[t.stat]} a game through ${mine.length} of ${t.games}.` : 'No games yet.' };
      return { ...s, status: avg >= t.value ? 'right' : 'wrong', ruling: { date: after[order.get(mine.at(-1).game_id)]?.date, why: `${t.player} averaged ${avg} ${STAT[t.stat]} over the next ${t.games}.` } };
    }
    return { ...s, status: 'open' };
  });
}

// Each cast member's record, plus the owner's "who actually won?" calls.
export function castRecord(stances, verdicts = []) {
  const by = new Map();
  const row = (name) => by.get(name) ?? by.set(name, { name, right: 0, wrong: 0, open: 0, viewerWins: 0 }).get(name);
  for (const s of stances) row(s.name)[s.status === 'right' ? 'right' : s.status === 'wrong' ? 'wrong' : 'open']++;
  for (const v of verdicts) row(v).viewerWins++;
  return [...by.values()].map((p) => ({ ...p, rate: p.right + p.wrong ? Math.round((p.right / (p.right + p.wrong)) * 100) : null })).sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1) || b.right - a.right);
}

// The cast hears its own record (PressBox's stances in the show's facts).
export function receiptsFacts(stances, verdict) {
  const settled = stances.filter((s) => s.ruling);
  const rows = settled.map((s) => `${s.name} said: "${s.claim}" ${s.status === 'right' ? 'CALLED IT' : 'BUSTED'}: ${s.ruling.why}`);
  return [rows.length ? `RECEIPTS (last paper's takes, settled by the numbers; the cast may bring these up)\n${rows.join('\n')}` : '', verdict ? `THE OWNER'S CALL ON LAST EPISODE: he said ${verdict} won it.` : ''].filter(Boolean).join('\n\n');
}
