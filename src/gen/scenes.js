// The Locker Room (PressBox's gen/scenes.js and gen/room.js), for Ryan Friend.
// Stories start from what happens in the save: a teammate in a slump, a bench
// player who broke out, a streak, rivalry week, a teammate hurt, a contract
// year, the rookie race, a starter who lost his spot. Off the court it's the
// NBA: social media, nights out, endorsements, family, and those start on
// their own. Each chapter Ryan picks one of four choices or answers in his
// own words; the next chapter comes with the next paper's check and follows
// from what he chose and from what really happened. Pure arithmetic here: the
// desks write the scenes (src/gen/desks.js lockerRoom / meeting).

export const SCENE_LENGTH = { short: 3, long: 5 };

const avg = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);
const r1 = (x) => Math.round(x * 10) / 10;

// What the save gives the locker room to start from, strongest first.
export function sceneTriggers(archive, season, team, asOf, { players = [], focus = 'Ryan Friend', fromDate = null, rivals = [], editionNumber = 1 } = {}) {
  const games = archive.seasonGames(season).filter((g) => g.date <= asOf && (g.away.abbr === team || g.home.abbr === team));
  if (!games.length) return [];
  const ids = games.map((g) => g.id);
  const lines = archive.all(`SELECT * FROM player_game_lines WHERE team = ? AND game_id IN (${ids.map(() => '?').join(',')})`, [team, ...ids]);
  const order = new Map(games.map((g, i) => [g.id, i]));
  const byName = new Map();
  for (const l of lines) (byName.get(l.name) ?? byName.set(l.name, []).get(l.name)).push(l);
  for (const ls of byName.values()) ls.sort((a, b) => order.get(a.game_id) - order.get(b.game_id));
  const recentIds = new Set(games.filter((g) => !fromDate || g.date >= fromDate).map((g) => g.id));
  const out = [];
  const add = (t) => out.push(t);
  const seasonPpg = (ls) => avg(ls.map((l) => l.pts));
  const regulars = [...byName.entries()].filter(([, ls]) => ls.length >= 3 && avg(ls.map((l) => l.min ?? 0)) >= 15);

  // A teammate in a slump: his last three well under his season.
  for (const [name, ls] of regulars) {
    if (name === focus || ls.length < 5) continue;
    const last = ls.slice(-3), before = ls.slice(0, -3);
    const a = avg(last.map((l) => l.pts)), b = avg(before.map((l) => l.pts));
    const fga = last.reduce((s, l) => s + (l.fga ?? 0), 0), fgm = last.reduce((s, l) => s + (l.fgm ?? 0), 0);
    if (b >= 10 && a <= b * 0.65) add({ key: `slump:${name}`, kind: 'short', type: 'oncourt', weight: 8, players: [name], why: `${name} is in a slump: ${r1(a)} points a game over his last three (${fgm}-${fga} shooting) after ${r1(b)} before that.` });
  }
  // A bench player who broke out in this stretch.
  for (const [name, ls] of byName.entries()) {
    if (name === focus) continue;
    const big = ls.filter((l) => recentIds.has(l.game_id) && !l.starter && l.pts >= Math.max(18, seasonPpg(ls) + 10))[0];
    if (big) add({ key: `breakout:${name}`, kind: 'short', type: 'oncourt', weight: 7, players: [name], why: `${name} broke out off the bench: ${big.pts} points, ${big.reb} rebounds in ${big.min} minutes against ${big.opp}, against ${r1(seasonPpg(ls))} a game for the season.` });
  }
  // A starter who lost his spot: started his first games, then came off the bench.
  for (const [name, ls] of regulars) {
    if (name === focus || ls.length < 5) continue;
    const early = ls.slice(0, Math.ceil(ls.length / 2)), late = ls.slice(-2);
    if (early.every((l) => l.starter) && late.every((l) => !l.starter)) add({ key: `benched:${name}`, kind: 'long', type: 'oncourt', weight: 7, players: [name], why: `${name} started his first ${early.length} games and has come off the bench the last ${late.length}.` });
  }
  // Streaks.
  const results = games.map((g) => { const home = g.home.abbr === team; return (home ? g.home.pts > g.away.pts : g.away.pts > g.home.pts) ? 'W' : 'L'; });
  let n = 1; while (n < results.length && results.at(-1 - n) === results.at(-1)) n++;
  if (results.at(-1) === 'L' && n >= 3) add({ key: `skid:${season}:${games.at(-n).date}`, kind: 'short', type: 'oncourt', weight: 9, players: [], why: `The Hornets have lost ${n} straight.` });
  if (results.at(-1) === 'W' && n >= 4) add({ key: `run:${season}:${games.at(-n).date}`, kind: 'short', type: 'oncourt', weight: 5, players: [], why: `The Hornets have won ${n} straight.` });
  // Rivalry week: the next game is against a rival.
  const next = archive.upcoming(season, team, asOf, 1)[0];
  const nextOpp = next ? (next.away === team ? next.home : next.away) : null;
  if (nextOpp && rivals.includes(nextOpp)) add({ key: `rivalry:${nextOpp}:${next.date}`, kind: 'short', type: 'oncourt', weight: 6, players: [], why: `Rivalry week: the next game is ${next.date}, ${next.away === team ? 'at' : 'against'} ${nextOpp}.` });
  // A teammate hurt (the latest export).
  for (const p of players.filter((x) => x.team === team && (x.injuries ?? []).length && x.name !== focus)) {
    const i = p.injuries[0];
    add({ key: `hurt:${p.name}:${i.type}`, kind: (i.days ?? 0) >= 20 ? 'long' : 'short', type: 'oncourt', weight: (i.days ?? 0) >= 10 ? 8 : 4, players: [p.name], why: `${p.name} is hurt: ${i.type}${i.days ? `, about ${i.days} days` : ''}.` });
  }
  // A contract year (the export's contract and personality).
  for (const p of players.filter((x) => x.team === team && x.contract?.yearsLeft === 1 && x.name !== focus && (byName.get(x.name)?.length ?? 0) >= 2)) {
    add({ key: `contract:${p.name}:${season}`, kind: 'long', type: 'oncourt', weight: (p.personality?.financialSecurity ?? 50) >= 70 ? 5 : 3, players: [p.name], why: `${p.name} is in the last year of his contract${p.personality?.financialSecurity != null ? ` (financial security ${p.personality.financialSecurity}, loyalty ${p.personality.loyalty})` : ''}.` });
  }
  // Off the court: one comes up on its own every third paper, chosen by the paper's number.
  const OFF = [
    ['post', 'A post of Ryan\'s gets screenshotted and passed around'],
    ['night', 'A teammate wants Ryan out late the night before a game'],
    ['endorse', 'A local business wants Ryan for a commercial'],
    ['family', 'Family comes to town and wants his time and tickets'],
    ['vet', 'A veteran tells Ryan how things work here'],
    ['agent', "Ryan's agent calls about his role and his minutes"],
  ];
  if (editionNumber % 3 === 1) { const [k, why] = OFF[Math.floor(editionNumber / 3) % OFF.length]; add({ key: `off:${k}:${season}`, kind: 'short', type: 'offcourt', weight: 4, players: [], why: `${why}.` }); }
  return out.sort((a, b) => b.weight - a.weight);
}

// The paper's view of the locker room: public decisions only (PressBox's publicDecisions).
export function lockerFacts(scenes, season) {
  const rows = [];
  for (const x of scenes ?? []) {
    if (x.season !== season) continue;
    for (const c of x.chapters) {
      if (!c.answer?.public) continue;
      const said = c.answer.text || c.choices?.[c.answer.pick]?.text || '';
      if (said) rows.push(`${x.title} (chapter ${c.n}): Ryan ${c.answer.text ? 'said, in his own words' : 'chose'}: "${said}"`);
    }
  }
  return rows.length ? `FROM THE LOCKER ROOM (public: reporters know about these, and may ask or write about them)\n${rows.join('\n')}` : '';
}

// The room (PressBox's gen/room.js): a temperature and each teammate's confidence.
export const ROOM_START = 60;
export function applyMeeting(room, reactions, shift) {
  const r = { temperature: room?.temperature ?? ROOM_START, players: { ...(room?.players ?? {}) }, history: [...(room?.history ?? [])] };
  for (const x of reactions ?? []) {
    const d = Math.max(-15, Math.min(15, Math.round(Number(x.confidence) || 0)));
    const p = r.players[x.player] ?? { confidence: ROOM_START };
    r.players[x.player] = { confidence: Math.max(0, Math.min(100, p.confidence + d)), last: { note: x.reaction, delta: d } };
  }
  const s = Math.max(-10, Math.min(10, Math.round(Number(shift) || 0)));
  r.temperature = Math.max(0, Math.min(100, r.temperature + s));
  return { room: r, shift: s };
}
export const ROOM_LABEL = (t) => (t >= 75 ? 'Locked in' : t >= 60 ? 'Steady' : t >= 45 ? 'Uneasy' : t >= 30 ? 'Tense' : 'Fractured');
