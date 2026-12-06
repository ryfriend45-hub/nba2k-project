// The snapshot: what one sync of the owner's exports says, and what changed since the last one.
import { checkExport, standings, CONFERENCE } from './sigil.js';

export function buildSnapshot(ex, { userTeam = null, syncedAt = new Date().toISOString() } = {}) {
  const games = [...ex.games].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  return {
    syncedAt,
    exportHash: ex.hash ?? null,
    season: ex.season ?? games[0]?.season ?? null,
    asOf: games.at(-1)?.date ?? null, // the last date with a final in the export
    userTeam,
    games,
    players: ex.players?.players ?? [],
    playersWritten: ex.players?.written ?? null,
    draftClass: ex.draftClass?.players ?? [],
    standings: standings(games, (a) => CONFERENCE[a] ?? 'Other'),
    problems: checkExport(ex),
  };
}

const salaryKey = (p) => p.contract.salaries.join(',') + '|' + p.contract.yearsLeft;
const injuryKey = (p) => p.injuries.map((i) => i.type).join(',');

/** What changed between two snapshots. prev may be null (first sync). */
export function diffSnapshots(prev, next) {
  const before = new Map((prev?.games ?? []).map((g) => [g.id, g]));
  const newGames = next.games.filter((g) => !before.has(g.id));
  // A game id seen before with a different final: a different league, or a changed result. Never merged silently.
  const conflicts = next.games.filter((g) => {
    const o = before.get(g.id);
    return o && (o.home.pts !== g.home.pts || o.away.pts !== g.away.pts || o.home.abbr !== g.home.abbr);
  }).map((g) => ({ id: g.id, was: `${before.get(g.id).away.pts}-${before.get(g.id).home.pts}`, now: `${g.away.pts}-${g.home.pts}` }));

  const old = new Map((prev?.players ?? []).map((p) => [p.id, p]));
  const rosterMoves = [], injuries = [], contracts = [];
  const havePlayers = (prev?.players?.length ?? 0) > 0 && next.players.length > 0;
  if (havePlayers) {
    for (const p of next.players) {
      const o = old.get(p.id);
      if (!o) { if (p.team) rosterMoves.push({ id: p.id, name: p.name, from: null, to: p.team, kind: 'new' }); continue; }
      if (o.team !== p.team) rosterMoves.push({ id: p.id, name: p.name, from: o.team, to: p.team, kind: !o.team ? 'signed' : !p.team ? 'released' : 'moved' });
      if (injuryKey(o) !== injuryKey(p)) injuries.push({ id: p.id, name: p.name, team: p.team, was: o.injuries, now: p.injuries });
      if (salaryKey(o) !== salaryKey(p) && p.contract.salaries.length) contracts.push({ id: p.id, name: p.name, team: p.team, was: o.contract, now: p.contract });
    }
    const now = new Set(next.players.map((p) => p.id));
    for (const o of prev.players) if (!now.has(o.id) && o.team) rosterMoves.push({ id: o.id, name: o.name, from: o.team, to: null, kind: 'gone' });
  }
  return { first: !prev, newGames: newGames.map((g) => g.id), conflicts, rosterMoves, injuries, contracts,
    from: prev?.asOf ?? null, to: next.asOf };
}
