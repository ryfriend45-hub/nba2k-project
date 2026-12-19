// The fact gate for generated prose: parses a desk's actual sentences and checks
// every number, score, record, streak, seed and split against the archive - no
// claims sidecar, because a model can't reliably hand one back for its own
// prose. Ported from PressBox's real src/gen/verify.js (CFB, ~930 lines) for
// basketball: same architecture (an index of every real number an entity owns,
// built once per edition; sentence-level regex checks against that index;
// surgical removal of sentences that fail), but the checks themselves are
// rebuilt for NBA box scores, standings and streaks - PressBox's football-only
// machinery (polls, CFP, recruiting, grades, Heisman, the Chaos Meter) has no
// basketball equivalent and isn't ported.
//
// The hand-authored edition 001 uses the older claims-sidecar gate instead
// (src/gen/verify-claims.js); this module is for pieces a desk (the model)
// writes, starting with edition 002.
import { standings, CONFERENCE } from '../ingest/sigil.js';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// ---- Number words ----
// "one" is deliberately left out of the bare word-replace below (not out of
// toNumber/compounds): "no one", "someone", "anyone" would otherwise read as
// "no 1", which is exactly the kind of bug this file exists to catch, not
// cause.
const WORDS = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const ONES = 'one|two|three|four|five|six|seven|eight|nine';
const ORD = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15 };

export function normalizeNumbers(text) {
  return String(text)
    .replace(/\b(\d{1,3}),(\d{3})\b/g, '$1$2')
    .replace(/\b(ranked|No\.|seed|seeded)\s+(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth)\b/gi, (m, a, b) => `${a} ${ORD[b.toLowerCase()]}`)
    .replace(new RegExp(`\\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[-\\s](${ONES})\\b`, 'gi'), (m, a, b) => String(WORDS[a.toLowerCase()] + WORDS[b.toLowerCase()]))
    .replace(/\b(zero|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)\b/gi, (m) => String(WORDS[m.toLowerCase()]))
    .replace(/\b(\d+)(?:st|nd|rd|th)\b/g, '$1');
}

const add = (set, ...xs) => { for (const x of xs) if (Number.isFinite(x)) set.add(Math.round(x * 10) / 10); };

// ---- The index: every real number an entity (team or player) owns ----
// season: '2026-27'. asOf: a date - games after it are never seen (protects
// the future, per docs/STYLE-GUIDE.md section 5 / the owner's December 2026
// continuity rule).
export function buildIndex(archive, { season, asOf } = {}) {
  const ent = new Map();
  const get = (name, kind) => {
    let e = ent.get(name);
    if (!e) { e = { name, kind, nums: new Set(), stat: {}, splits: [], winStreaks: new Set(), lossStreaks: new Set(), seeds: new Set(), tripleDoubles: new Set() }; ent.set(name, e); }
    return e;
  };
  const games = archive.seasonGames(season).filter((g) => !asOf || g.date <= asOf);
  const fullName = new Map();
  for (const g of games) { fullName.set(g.away.abbr, g.away.name); fullName.set(g.home.abbr, g.home.name); get(g.away.abbr, 'team'); get(g.home.abbr, 'team'); }

  const periods = [];             // every quarter, half and overtime of every game, per side
  const pairScores = new Map();   // "A|B" -> [[a,b],...] finals
  const pairRunning = new Map();  // "A|B" -> [[a,b],...] running/quarter scores
  for (const g of games) {
    const key = [g.away.abbr, g.home.abbr].sort().join('|');
    (pairScores.get(key) ?? pairScores.set(key, []).get(key)).push([g.away.pts, g.home.pts]);
    const run = pairRunning.get(key) ?? pairRunning.set(key, []).get(key);
    if (g.away.quarters?.length) {
      let as = 0, hs = 0;
      g.away.quarters.forEach((x, i) => {
        const y = g.home.quarters[i] ?? 0;
        as += x; hs += y;
        run.push([x, y], [as, hs]);
      });
    }
    if (g.away.quarters?.length) {
      const aq = g.away.quarters, hq = g.home.quarters ?? [];
      const sum = (l) => l.reduce((x, y) => x + (y ?? 0), 0);
      const push = (p, a, h) => periods.push({ id: g.id, date: g.date, p, away: g.away.abbr, home: g.home.abbr, [g.away.abbr]: a, [g.home.abbr]: h });
      aq.slice(0, 4).forEach((x, i) => push(i + 1, x, hq[i] ?? 0));
      push('h1', sum(aq.slice(0, 2)), sum(hq.slice(0, 2)));
      push('h2', sum(aq.slice(2, 4)), sum(hq.slice(2, 4)));
      if (g.overtimes > 0) push('ot', g.away.pts - sum(aq.slice(0, 4)), g.home.pts - sum(hq.slice(0, 4)));
    }
    for (const [me, them] of [['away', 'home'], ['home', 'away']]) {
      const e = get(g[me].abbr, 'team');
      e.for ??= { points: new Set() }; e.against ??= { points: new Set() };
      add(e.for.points, g[me].pts); add(e.against.points, g[them].pts);
      add(e.nums, g[me].pts, g[them].pts, Math.abs(g.away.pts - g.home.pts), g.away.pts + g.home.pts);
    }
    for (const [k, v] of Object.entries(g.teamStats ?? {})) {
      const m = /^(Away|Home)\s+(.+)$/.exec(k);
      if (!m) continue;
      const abbr = (m[1] === 'Away' ? g.away : g.home).abbr;
      const e = get(abbr, 'team');
      const cat = m[2].toLowerCase();
      add((e.stat[cat] ??= new Set()), Number(v));
      add(e.nums, Number(v));
    }
  }

  // Records and streaks, at every point in time through the season - the
  // record/streak a team had coming into any of its games, and its current
  // one, are all fair to quote.
  const records = new Map();
  for (const abbr of ent.keys()) records.set(abbr, []);
  const w = new Map(), l = new Map(), results = new Map();
  for (const g of [...games].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))) {
    const homeWon = g.home.pts > g.away.pts;
    for (const [abbr, won] of [[g.away.abbr, !homeWon], [g.home.abbr, homeWon]]) {
      const streakNow = () => { const r = results.get(abbr) ?? []; let n = 0; for (let i = r.length - 1; i >= 0 && r[i] === r.at(-1); i--) n++; return { kind: r.at(-1) ?? null, n }; };
      const before = { record: [w.get(abbr) ?? 0, l.get(abbr) ?? 0], streak: streakNow() };
      records.get(abbr).push([w.get(abbr) ?? 0, l.get(abbr) ?? 0]); // coming in
      w.set(abbr, (w.get(abbr) ?? 0) + (won ? 1 : 0));
      l.set(abbr, (l.get(abbr) ?? 0) + (won ? 0 : 1));
      records.get(abbr).push([w.get(abbr), l.get(abbr)]); // after this game
      const res = results.get(abbr) ?? [];
      res.push(won ? 'W' : 'L');
      results.set(abbr, res);
      let n = 0;
      for (let i = res.length - 1; i >= 0 && res[i] === res.at(-1); i--) n++;
      add((res.at(-1) === 'W' ? get(abbr, 'team').winStreaks : get(abbr, 'team').lossStreaks), n);
      (get(abbr, 'team').timeline ??= []).push({ date: g.date, id: g.id, before, after: { record: [w.get(abbr), l.get(abbr)], streak: { kind: res.at(-1), n } } });
    }
  }
  for (const [abbr, list] of records) { const e = get(abbr, 'team'); e.records = list; for (const [rw, rl] of list) add(e.nums, rw, rl); }

  // Standings "now" (asOf): conference rank/seed and games back.
  const table = standings(games, (abbr) => CONFERENCE[abbr] ?? 'League');
  for (const list of Object.values(table)) {
    list.forEach((t, i) => {
      const e = get(t.abbr, 'team');
      add(e.seeds, i + 1); add(e.nums, i + 1, t.gb, Math.round(t.gb));
    });
  }

  // Players, from every logged line through asOf.
  const gameIds = games.map((g) => g.id);
  const lines = gameIds.length ? archive.all(`SELECT * FROM player_game_lines WHERE game_id IN (${gameIds.map(() => '?').join(',')})`, gameIds) : [];
  for (const l of lines) {
    const e = get(l.name, 'player');
    e.team = l.team; e.playerId = l.player_id;
    for (const k of ['min', 'pts', 'reb', 'ast', 'stl', 'blk', 'tov', 'orb', 'drb', 'pf']) {
      if (l[k] == null) continue;
      add((e.stat[k] ??= new Set()), l[k]); add(e.nums, l[k]);
    }
    if (l.pm != null) { add((e.stat.pm ??= new Set()), l.pm); add(e.nums, l.pm); }
    if (l.fga) { e.splits.push([l.fgm, l.fga]); add(e.nums, l.fgm, l.fga); }
    if (l.tpa) { e.splits.push([l.tpm, l.tpa]); add(e.nums, l.tpm, l.tpa); }
    if (l.fta) { e.splits.push([l.ftm, l.fta]); add(e.nums, l.ftm, l.fta); }
    const tens = ['pts', 'reb', 'ast', 'stl', 'blk'].filter((k) => (l[k] ?? 0) >= 10).length;
    if (tens >= 3) e.tripleDoubles.add(l.game_id);
  }

  // Aliases: full team names, nicknames (the name's last word: "Hornets" -> CHA), and
  // unambiguous player surnames.
  const aliases = new Map();
  for (const [abbr, name] of fullName) {
    aliases.set(name, abbr);
    const nick = name.split(' ').at(-1);
    if (nick.length > 3 && !ent.has(nick)) aliases.set(nick, abbr);
  }
  // The short names the writers use ("the Sixers", "the Cavs").
  const SHORT = { PHI: ['Sixers'], CLE: ['Cavs'], DAL: ['Mavs'], MIN: ['Wolves'], POR: ['Blazers'], NO: ['Pels'] };
  for (const [abbr, list] of Object.entries(SHORT)) for (const n of list) if (fullName.has(abbr) && !ent.has(n) && !aliases.has(n)) aliases.set(n, abbr);
  // The city on its own ("Charlotte", "Washington", "Oklahoma City"), unless two
  // teams share it (Los Angeles). Kept apart from the aliases: a city is often
  // just a place ("against Phoenix", "go into Detroit"), so only the who-outscored-
  // whom check reads it as a team. But it does block a player's surname:
  // "Washington beat Charlotte" is never P.J. Washington.
  const cityOf = (name) => name.replace(/\s+(Trail Blazers|\S+)$/, '');
  const cityTeams = new Map();
  for (const [abbr, name] of fullName) { const c = cityOf(name); cityTeams.set(c, [...(cityTeams.get(c) ?? []), abbr]); }
  const cities = new Map();
  for (const [c, list] of cityTeams) if (c.length > 3 && list.length === 1 && !ent.has(c)) cities.set(c, list[0]);
  const last = new Map();
  const surname = (n) => n.split(' ').filter((w) => !/^(jr|sr|ii|iii|iv)\.?$/i.test(w)).at(-1);
  for (const [n, e] of ent) if (e.kind === 'player') { const s = surname(n); if (s && s.length > 3) last.set(s, last.has(s) ? null : n); }
  for (const [s, n] of last) if (n && !ent.has(s) && !aliases.has(s) && !cities.has(s)) aliases.set(s, n);

  const general = new Set();
  const [y1] = String(season ?? '').split('-').map(Number);
  if (Number.isFinite(y1)) add(general, y1, y1 + 1);
  add(general, 4, 2, 1, 0);

  return { ent, aliases, cities, pairScores, pairRunning, periods, games, general, season };
}

// ---- Name matching (generic string work, not basketball-specific) ----
function scanNames(text, idx) {
  if (!idx.byPrefix) {
    idx.byPrefix = new Map();
    for (const n of [...idx.ent.keys(), ...idx.aliases.keys()]) {
      if (n.length < 3) continue;
      const k = n.slice(0, 3);
      if (!idx.byPrefix.has(k)) idx.byPrefix.set(k, []);
      idx.byPrefix.get(k).push(n);
    }
    for (const list of idx.byPrefix.values()) list.sort((a, b) => b.length - a.length);
  }
  const hits = [];
  for (let i = 0; i < text.length - 2; i++) {
    if (i > 0 && /[A-Za-z]/.test(text[i - 1])) continue;
    const cands = idx.byPrefix.get(text.slice(i, i + 3));
    if (!cands) continue;
    const n = cands.find((c) => text.startsWith(c, i) && !/[A-Za-z]/.test(text[i + c.length] ?? ''));
    if (!n) continue;
    hits.push({ n, name: idx.aliases.get(n) ?? n, start: i, end: i + n.length });
    i += n.length - 1;
  }
  return hits;
}
const entitiesIn = (text, idx) => [...new Set(scanNames(text, idx).map((h) => h.name))];
const nameAtStart = (text, idx) => { const h = scanNames(text.trimStart(), idx)[0]; return h && h.start === 0 ? h.name : null; };

// The subject a claim at `at` belongs to: the last name of the right kind
// named before it in its clause ("the Hornets put up 118", "Friend scored 40
// while Flemings had 7"), else the first in the sentence.
function subjectBefore(sentence, at, idx, kind, { last = false } = {}) {
  const start = Math.max(...[...sentence.slice(0, at).matchAll(/[;:—–,()]|\b(?:while|whereas|but)\b/g)].map((x) => x.index + x[0].length), 0);
  const clause = sentence.slice(start, at);
  const object = (h) => /\b(beat|beats|beating|over|against|vs\.?|versus|to|at|from|on|past|defeated|defeating|topped|edged|routed|stunned|upset|into|with|of|by|hosts|hosting|visits|visiting)\s+(?:No\.\s*\d+\s+|#\d+\s+|the\s+)?$/i.test(clause.slice(Math.max(0, h.start - 30), h.start));
  let inClause = scanNames(clause, idx).filter((h) => idx.ent.get(h.name)?.kind === kind);
  if (kind === 'team' && inClause.some((h) => !object(h))) inClause = inClause.filter((h) => !object(h));
  if (!inClause.length) return null;
  return (last ? inClause.at(-1) : inClause[0]).name;
}

const PLAYER_CATS = {
  points: 'pts', point: 'pts', pts: 'pts',
  rebounds: 'reb', rebound: 'reb', boards: 'reb', reb: 'reb',
  assists: 'ast', assist: 'ast', ast: 'ast',
  steals: 'stl', steal: 'stl', stl: 'stl',
  blocks: 'blk', block: 'blk', blk: 'blk',
  turnovers: 'tov', turnover: 'tov', tov: 'tov',
  minutes: 'min', minute: 'min',
  'offensive rebounds': 'orb', 'defensive rebounds': 'drb', fouls: 'pf',
};
function categoryOf(unit) {
  const u = unit.toLowerCase().trim();
  return PLAYER_CATS[u] ?? null;
}

// Check one sentence. context: the sentences before it (for "he", "they", a
// headline sitting over a blurb with no subject of its own). opts.gameDate: the
// date of the one game the piece is about (a game story): a record, streak or
// ".500" claim about a team that played that night must be true of that night,
// not of any point in the season (edition 1's lead, about Oct 23, borrowed the
// streak Charlotte had on Oct 30).
export function checkSentence(raw, idx, context = '', subject = '', opts = {}) {
  const sentence = normalizeNumbers(raw);
  const flags = [];
  let own = entitiesIn(sentence, idx);
  if (subject && /^\s*(scored|had|posted|went|shot|finished|dropped|drops|falls|fell|slides|climbed|moved|stays|remains|new|holds?)\b/i.test(sentence)) {
    own = [...new Set([...entitiesIn(normalizeNumbers(subject), idx).filter((n) => idx.ent.get(n)?.kind === 'player').slice(0, 1), ...own])];
  }
  const ents = own.length ? own : entitiesIn(normalizeNumbers(context), idx);
  const scope = new Set(ents);
  for (const n of ents) { const e = idx.ent.get(n); if (e?.team) scope.add(e.team); }
  const pool = new Set(idx.general);
  for (const n of scope) for (const v of idx.ent.get(n)?.nums ?? []) pool.add(v);
  const known = (v) => pool.has(v) || (!own.length && [...idx.ent.values()].some((e) => e.nums.has(v)));
  const teams = ents.filter((n) => idx.ent.get(n)?.kind === 'team');
  const players = ents.filter((n) => idx.ent.get(n)?.kind === 'player');
  const label = ents.join(', ') || 'anyone mentioned';
  const past = /\b(was|were|had been|entered|came in|began|started|finished|final|previous|before|coming in)\b/i.test(sentence);
  const stateOn = (t) => (opts.gameDate ? idx.ent.get(t)?.timeline?.find((x) => x.date === opts.gameDate) ?? null : null);
  const contextTeams = () => entitiesIn(normalizeNumbers(context), idx).filter((n) => idx.ent.get(n)?.kind === 'team');
  const teamHits = (text) => {
    const hits = scanNames(text, idx).filter((h) => idx.ent.get(h.name)?.kind === 'team');
    for (const [c, abbr] of idx.cities ?? []) for (const x of text.matchAll(new RegExp(`\\b${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g'))) hits.push({ n: c, name: abbr, start: x.index, end: x.index + c.length });
    return hits.sort((p, q) => p.start - q.start);
  };
  // For scores only: when no team is named by nickname, a city is one ("Washington beat Charlotte 143-129").
  const scoreTeams = teams.length ? teams : [...new Set(teamHits(sentence).map((h) => h.name))];
  // Whose streak or form a claim at `at` is: the team named last before it in
  // its clause, a city counting ("a Philadelphia team that just dropped
  // back-to-back games", "Miami's third straight defeat"), never the one in the
  // object spot ("beat the Wizards"); after "their"/"its", the sentence's own
  // subject ("The Hornets beat the Wizards, their second straight win").
  const objectSpot = (text, h) => /\b(beat|beats|beating|over|against|vs\.?|versus|to|at|from|on|past|defeated|defeating|topped|edged|routed|stunned|upset|into|with|of|by|hosts|hosting|visits|visiting|outlasted|handled)\s+(?:No\.\s*\d+\s+|#\d+\s+|the\s+)?$/i.test(text.slice(Math.max(0, h.start - 30), h.start));
  const teamSubject = (at) => {
    const all = teamHits(sentence);
    const start = Math.max(...[...sentence.slice(0, at).matchAll(/[;:—–,()]|\b(?:while|whereas|but|after)\b/g)].map((x) => x.index + x[0].length), 0);
    const before = sentence.slice(start, at);
    const inClause = all.filter((h) => h.start >= start && h.end <= at && !objectSpot(sentence, h));
    if (inClause.length && !/\b(?:their|its)\s+(?:\S+\s+){0,2}$/i.test(before.slice(inClause.at(-1).end - start))) return inClause.at(-1).name;
    return all.find((h) => h.start < at && !objectSpot(sentence, h))?.name ?? null;
  };
  // A final score before the claim pins the game it's about ("a 141-133 loss
  // to Atlanta, Miami's third straight defeat" is about that night; a score
  // after it, "...after routing Charlotte 143-129", is another game).
  const pinnedGame = (t, at = sentence.length) => {
    for (const m of [...sentence.slice(0, at).matchAll(/\b(\d{2,3})-(\d{2,3})\b/g)].reverse()) {
      const [a, b] = [Number(m[1]), Number(m[2])];
      const g = idx.games.find((x) => (x.home.abbr === t || x.away.abbr === t) && ((x.home.pts === a && x.away.pts === b) || (x.home.pts === b && x.away.pts === a)));
      if (g) return idx.ent.get(t)?.timeline?.find((x) => x.id === g.id) ?? null;
    }
    return null;
  };

  // Scores, records, and running/quarter splits: "118-113", "stays 7-0", "led 38-17".
  for (const m of sentence.matchAll(/\b(\d{1,3})\s*(?:-|–|to)\s*(\d{1,3})\b/g)) {
    const a = Number(m[1]), b = Number(m[2]);
    const before = sentence.slice(Math.max(0, m.index - 6), m.index).toLowerCase();
    const after = sentence.slice(m.index + m[0].length, m.index + m[0].length + 8).toLowerCase();
    if (/from\s*$/.test(before) || /^\s*(of|for|range)\b/.test(after)) continue;
    // "outscored the Bears 3-1 in overtime" is a period split; the quarter check below owns it.
    if (/\boutscor(?:e|es|ed|ing)\b[^.;,]{0,40}$/i.test(sentence.slice(Math.max(0, m.index - 60), m.index))) continue;
    const lead = sentence.slice(Math.max(0, m.index - 30), m.index).toLowerCase();
    const tail = sentence.slice(m.index + m[0].length, m.index + m[0].length + 25).toLowerCase();
    const isFinal = /^\s*(?:[a-z]+\s+)?(win|victory|loss|defeat|final|thriller|rout|blowout|decision|triumph|upset|result|score|in (?:double |triple )?overtime|ot|nailbiter|classic)\b/.test(tail);
    const runningLead = /\b(made it|makes it|led|leading|trail(?:ed|ing)?|up|down|cut it to|pulled within|within|extending|extended)\s*(?:a\s+|it\s+(?:to\s+)?)?$/.test(lead);
    const isRunning = runningLead || /^\s*(lead|deficit|halftime|at the half|at the break|in the (?:first|second|third|fourth)|quarter)\b/.test(tail);
    const isRecord = !isFinal && !runningLead && a <= 82 && b <= 82 && (/^\s*(record|start|mark|overall|conference|this season|now|team|or \d)\b/.test(tail) || /\b(is|are|stays?|stayed|remains?|sits?|improved to|fell to|dropped to|moved to|still|now|went|finished|were|started|undefeated|a|an)\s*$/.test(lead));
    const match = (list) => list.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
    const pairsFor = (map, ts) => {
      const entries = (need) => [...map.entries()].filter(([k]) => ts.filter((t) => k.split('|').includes(t)).length >= need);
      const both = ts.length >= 2 ? entries(2) : [];
      return (both.length ? both : entries(1)).flatMap(([, l]) => l);
    };
    const splitsFor = () => ents.flatMap((n) => idx.ent.get(n)?.splits ?? []).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
    const recSubject = isRecord ? subjectBefore(sentence, m.index, idx, 'team', { last: true }) : null;
    const pairTeams = recSubject ? [recSubject] : teams.length ? teams : [];
    const shown = pairTeams.length ? pairTeams : scoreTeams;
    let ok;
    if (isRecord) {
      if (!pairTeams.length) continue;
      ok = pairTeams.some((t) => { const st = stateOn(t); return st ? match([st.before.record, st.after.record]) : match(idx.ent.get(t)?.records ?? []); });
    } else {
      const finals = pairsFor(idx.pairScores, scoreTeams);
      const running = pairsFor(idx.pairRunning, scoreTeams);
      ok = scoreTeams.length ? (isFinal ? match(finals) : isRunning ? match(running) || match(finals) : match(finals) || match(running) || match(splitsFor())) : match(splitsFor());
    }
    if (!ok) flags.push({ kind: isRecord ? 'stat' : 'result', claim: m[0], why: `no ${isRecord ? 'record' : isFinal ? 'final score' : isRunning ? 'running score' : 'score or split'} ${a}-${b} for ${shown.join(', ') || label} in the archive` });
  }

  // Shooting splits: "17-of-31", "9 for 16".
  for (const m of sentence.matchAll(/\b(\d{1,2})\s*-?\s*(?:of|for)\s*-?\s*(\d{1,2})\b/g)) {
    const a = Number(m[1]), b = Number(m[2]);
    if (a > b || b > 50) continue;
    const splits = players.flatMap((n) => idx.ent.get(n)?.splits ?? []);
    const ok = splits.length ? splits.some(([x, y]) => x === a && y === b) : (known(a) && known(b));
    if (!ok) flags.push({ kind: 'stat', claim: m[0], why: `${a}-of-${b} isn't a shooting split in the archive for ${label}` });
  }

  // Stat units: "40 points", "7 rebounds", "8 assists", "3 steals", "2 blocks", "6 turnovers",
  // and an arbitrary team stat with a qualifier ("49 bench points", "12 second-chance points").
  const unitRe = /\b(\d{1,3})\s+((?:[a-z]+[-\s]){0,2})(points?|pts|rebounds?|boards?|reb|assists?|ast|steals?|stl|blocks?|blk|turnovers?|tov|minutes?|offensive rebounds?|defensive rebounds?|fouls?)\b/gi;
  for (const m of sentence.matchAll(unitRe)) {
    const v = Number(m[1]), qualifier = (m[2] ?? '').trim(), unit = m[3];
    const phrase = (qualifier ? `${qualifier} ${unit}` : unit).toLowerCase().replace(/-/g, ' ');
    const hedge = sentence.slice(Math.max(0, m.index - 20), m.index).toLowerCase();
    if (/\b(would|could|might|will|needs?|projects? to|on pace for)\b[^.;,]{0,30}$/i.test(hedge)) continue;
    const cat = categoryOf(unit);
    // A qualified phrase ("bench points") is a team stat, not a player's own category, even
    // when it shares a base unit word with one.
    if (!qualifier && cat && (players.length || !teams.length)) {
      const nearest = players.length > 1 ? subjectBefore(sentence, m.index, idx, 'player', { last: true }) : null;
      const who = nearest ? [nearest] : players;
      if (who.length) {
        if (!who.some((n) => idx.ent.get(n)?.stat?.[cat]?.has(v))) flags.push({ kind: 'stat', claim: m[0], why: `${who.join(', ')} had no ${unit.toLowerCase()} figure of ${v} in the archive` });
        continue;
      }
    }
    // A team total: its own points/allowed points, or a team stat whose name contains the phrase.
    if (teams.length) {
      const statHit = teams.some((t) => [...Object.keys(idx.ent.get(t)?.stat ?? {})].some((k) => phrase.includes(k) && idx.ent.get(t).stat[k].has(v)));
      const pointsHit = !qualifier && cat === 'pts' && teams.some((t) => idx.ent.get(t)?.for?.points.has(v) || idx.ent.get(t)?.against?.points.has(v));
      if (!statHit && !pointsHit) flags.push({ kind: 'stat', claim: m[0], why: `${teams.join(', ')}: no ${phrase} figure of ${v} in the archive` });
      continue;
    }
    if (!cat) continue;
    if (!known(v)) flags.push({ kind: 'stat', claim: m[0], why: `${v} ${unit.toLowerCase()} isn't in the archive for ${label}` });
  }

  // Plus-minus: "a plus-7 night", "plus-minus of -2", "finished at minus 4".
  for (const m of sentence.matchAll(/\bplus[-\s](\d{1,2})\b|\bplus-minus\s+of\s+(-?\d{1,2})\b|\bminus[-\s](\d{1,2})\b/gi)) {
    const v = m[1] != null ? Number(m[1]) : m[2] != null ? Number(m[2]) : -Number(m[3]);
    const nearest = players.length > 1 ? subjectBefore(sentence, m.index, idx, 'player', { last: true }) : null;
    const who = nearest ? [nearest] : players;
    if (who.length && !who.some((n) => idx.ent.get(n)?.stat?.pm?.has(v))) flags.push({ kind: 'stat', claim: m[0], why: `${who.join(', ')}: no plus-minus of ${v} in the archive` });
  }

  // Margins: "a 7-point win", "won by 7", "up by 10".
  for (const m of sentence.matchAll(/\b(\d{1,2})-point\s+(lead|cushion|deficit|hole|margin|win|loss|victory|defeat|comeback)\b|\b(?:won|win|wins|winning|lost|lose|loses|losing|beat \w+|fell|falls|led|leading|up|down|trailed|trailing)\s+by\s+(\d{1,2})\b/gi)) {
    const v = Number(m[1] ?? m[3]);
    const ts = teams.length ? teams : [];
    if (!ts.length) continue;
    const running = /lead|cushion|deficit|hole|comeback|led|up by|down by|trailed/i.test(m[0]);
    const entries = [...idx.pairScores.entries(), ...(running ? idx.pairRunning.entries() : [])];
    const both = ts.length >= 2 ? entries.filter(([k]) => ts.filter((t) => k.split('|').includes(t)).length >= 2) : [];
    const lists = (both.length ? both : entries.filter(([k]) => ts.some((t) => k.split('|').includes(t)))).flatMap(([, l]) => l);
    const margins = new Set(lists.map(([a, b]) => Math.abs(a - b)));
    if (!margins.has(v) && !idx.general.has(v)) flags.push({ kind: 'result', claim: m[0], why: `no ${running ? 'in-game margin' : 'final margin'} of ${v} for ${ts.join(', ')} in the archive` });
  }

  // Who beat who: "Hornets beat Hawks", "Hawks lost to Hornets".
  const hits = scanNames(sentence, idx).filter((h) => idx.ent.get(h.name)?.kind === 'team');
  for (let i = 0; i + 1 < hits.length; i++) {
    const [x, y] = [hits[i], hits[i + 1]];
    if (x.name === y.name) continue;
    const between = sentence.slice(x.end, y.start);
    const won = /^\s*(?:'s\s+\w+\s+)?(beat|beats|defeated|defeats|topped|tops|edged|edges|routed|routs|stunned|stuns|upset|upsets|knocked off|held off|outlasted|handled|blew out|over|past|dispatched|took down)\s+(?:the\s+)?(?:No\.\s*\d+\s+|#\d+\s+)?$/i.test(between);
    const lost = /^\s*(lost to|loses to|fell to|falls to|was upset by|were upset by|was beaten by)\s+(?:the\s+)?(?:No\.\s*\d+\s+|#\d+\s+)?$/i.test(between);
    if (!won && !lost) continue;
    if (/\b(will|would|could|if|next|upcoming|this week|must|needs? to)\b/i.test(sentence.slice(0, y.end + 20))) continue;
    const meetings = idx.games.filter((g) => (g.home.abbr === x.name && g.away.abbr === y.name) || (g.home.abbr === y.name && g.away.abbr === x.name));
    if (!meetings.length) continue;
    const xWon = (g) => (g.home.abbr === x.name ? g.home.pts > g.away.pts : g.away.pts > g.home.pts);
    if (!meetings.some((g) => (won ? xWon(g) : !xWon(g)))) flags.push({ kind: 'result', claim: sentence.slice(x.start, y.end), why: `${won ? y.name : x.name} won their meeting, per the archive` });
  }

  // Streaks: "a 3-game winning streak", "won 3 straight", "lost 2 in a row",
  // "extends the winning streak to 2 games", "a second straight win", "back-to-back wins".
  const ORDS = 'second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth';
  const ordVal = (x) => (/^\d+$/.test(x) ? Number(x) : ORD[String(x).toLowerCase()]);
  const winRe = [/\b(\d{1,2})[-\s]game\s+(?:winning\s+)?(?:streak|run)\b/gi, /\bwon\s+(\d{1,2})\s+(?:straight|in a row|consecutive)/gi, /\b(\d{1,2})\s+(?:straight|consecutive)\s+(?:wins|victories)/gi,
    /\bwinning\s+streak\s+(?:to|at|of)\s+(\d{1,2})\b/gi, new RegExp(`\\b(${ORDS})\\s+(?:straight|consecutive)\\s+(?:win|victory)\\b`, 'gi'),
    new RegExp(`\\b(?:win|wins|won|winning)\\s+(?:a\\s+|its\\s+|their\\s+)?(${ORDS})\\s+(?:straight|consecutive|in a row)\\b`, 'gi'), /\bback-to-back\s+(?:wins|victories)\b()/gi, /\b(?:won|wins|win|winning)\s+back-to-back(?:\s+games)?\b()/gi];
  const lossRe = [/\b(\d{1,2})[-\s]game\s+losing\s+(?:streak|skid)\b/gi, /\blost\s+(\d{1,2})\s+(?:straight|in a row|consecutive)/gi, /\b(\d{1,2})\s+(?:straight|consecutive)\s+losses/gi,
    /\blosing\s+(?:streak|skid)\s+(?:to|at|of)\s+(\d{1,2})\b/gi, new RegExp(`\\b(${ORDS})\\s+(?:straight|consecutive)\\s+(?:loss|defeat)\\b`, 'gi'),
    new RegExp(`\\b(?:lose|loses|lost|losing)\\s+(?:a\\s+|its\\s+|their\\s+)?(${ORDS})\\s+(?:straight|consecutive|in a row)\\b`, 'gi'), /\bback-to-back\s+(?:losses|defeats)\b()/gi, /\b(?:dropped|drops|drop|dropping|lost|loses|lose|losing)\s+back-to-back(?:\s+games)?\b()/gi];
  for (const [res, key, kind] of [[winRe, 'winStreaks', 'W'], [lossRe, 'lossStreaks', 'L']]) for (const re of res) for (const m of sentence.matchAll(re)) {
    let v = m[1] === '' ? 2 : ordVal(m[1]);
    if (!Number.isFinite(v)) continue;
    // Whose streak: the team the clause is about ("The Hornets won their third
    // straight, beating Washington" is Charlotte's), else anyone named.
    const subj = teamSubject(m.index) ?? (teams.length > 1 ? subjectBefore(sentence, m.index, idx, 'team') : null);
    const whose = subj ? [subj] : teams.length ? teams : contextTeams();
    if (!whose.length) continue;
    // "will look to push the streak to 3": a claim that the streak is 2 now.
    const ahead = /\b(look(?:s|ing)? to|try(?:ing)? to|tries to|will|would|could|can|chance to|bid to|aim(?:s|ing)? to|hop(?:e|es|ing) to|seek(?:s|ing)? to)\b[^.;]{0,40}$/i.test(sentence.slice(Math.max(0, m.index - 60), m.index));
    if (ahead) v -= 1;
    if (v < 1) continue;
    const states = whose.map((t) => stateOn(t) ?? pinnedGame(t, m.index)).filter(Boolean);
    const had = (st) => [st.before.streak, st.after.streak].filter((x) => x.kind === kind).map((x) => x.n);
    const vals = states.length ? new Set(states.flatMap((st) => (ahead ? [st.after.streak].filter((x) => x.kind === kind).map((x) => x.n) : had(st)))) : new Set(whose.flatMap((t) => [...(idx.ent.get(t)?.[key] ?? [])]));
    const label = kind === 'W' ? 'winning' : 'losing';
    if (!vals.has(v)) flags.push({ kind: 'stat', claim: m[0], why: states.length
      ? `${whose.join(', ')}: ${ahead ? `going into the next game the ${label} streak was` : `around that game (${opts.gameDate ?? states[0].date}) the ${label} streak was`} ${[...vals].join(' or ') || 'none'}, not ${v}`
      : `${whose.join(', ')}: no ${label} streak of ${v} in the archive (had: ${[...vals].join(', ') || 'none'})` });
  }

  // Recent form and the start: "dropped two of its last three", "won 4 of their
  // last 5", "lost its first three games". True now, or on the night of the game
  // the sentence is about.
  const resultsOf = (t, upto) => { const tl = idx.ent.get(t)?.timeline ?? []; const i = upto ? tl.indexOf(upto) : tl.length - 1; return tl.slice(0, i + 1).map((x) => x.after.streak.kind); };
  const hedged = (at) => /\b(will|would|could|if|needs? to|must|chance to|look(?:s|ing)? to|try(?:ing)? to)\b[^.;]{0,40}$/i.test(sentence.slice(Math.max(0, at - 60), at));
  for (const m of sentence.matchAll(/\b(won|wins|win|winning|took|takes|lost|loses|lose|losing|dropped|drops|dropping)\s+(\d{1,2})\s+of\s+(?:its|their|the|his)\s+last\s+(\d{1,2})\b/gi)) {
    if (hedged(m.index)) continue;
    const kind = /^(won|wins|win|winning|took|takes)$/i.test(m[1]) ? 'W' : 'L';
    const [n, of] = [Number(m[2]), Number(m[3])];
    const t = teamSubject(m.index) ?? (teams.length === 1 ? teams[0] : contextTeams()[0]);
    if (!t || !(idx.ent.get(t)?.timeline ?? []).length) continue;
    const at = [stateOn(t), pinnedGame(t, m.index), null].filter((x, i) => x || i === 2);
    const counts = at.map((st) => { const r = resultsOf(t, st); return r.length >= of ? r.slice(-of).filter((x) => x === kind).length : null; });
    if (!counts.includes(n)) flags.push({ kind: 'stat', claim: m[0], why: `${t}: ${counts.filter((x) => x != null).map((c) => `${kind === 'W' ? 'won' : 'lost'} ${c} of its last ${of}`).join(', or ') || `fewer than ${of} games played`}, not ${n}` });
  }
  for (const m of sentence.matchAll(/\b(won|lost|dropped)\s+(?:its|their)\s+first\s+(\d{1,2})\b/gi)) {
    if (hedged(m.index)) continue;
    const kind = /^won$/i.test(m[1]) ? 'W' : 'L', n = Number(m[2]);
    const t = teamSubject(m.index) ?? (teams.length === 1 ? teams[0] : contextTeams()[0]);
    const r = t ? resultsOf(t, null) : [];
    if (r.length < n) continue;
    if (!r.slice(0, n).every((x) => x === kind)) flags.push({ kind: 'stat', claim: m[0], why: `${t} opened ${r.slice(0, n).join('-')}, not ${n} straight ${kind === 'W' ? 'wins' : 'losses'}` });
  }

  // Which side won a named final: "a 134-109 win over Sacramento" (the Kings won
  // that one), "lost to Boston 135-108". The score being real isn't enough.
  for (const h of teamHits(sentence)) {
    const before = sentence.slice(0, h.start);
    let score = before.match(/\b(\d{2,3})-(\d{2,3})\s+(?:[\w-]+\s+){0,2}?(win|victory|rout|blowout|loss|defeat)\s+(over|against|past|vs\.?|versus|to|at|in|from)\s+(?:the\s+)?(?:No\.\s*\d+\s+)?$/i);
    let oppLost, claim;
    if (score) { oppLost = /^(win|victory|rout|blowout)$/i.test(score[3]); claim = sentence.slice(score.index, h.end); }
    else {
      const verb = before.match(/\b(beat|beats|beating|topped|tops|defeated|defeats|routed|routing|edged|handled|held off|outlasted|lost to|loses to|losing to|fell to|falls to|falling to)\s+(?:the\s+)?(?:No\.\s*\d+\s+)?$/i);
      const after = verb && sentence.slice(h.end).match(/^\s*,?\s*(\d{2,3})-(\d{2,3})\b/);
      if (!after) continue;
      score = after; oppLost = !/^(lost|loses|losing|fell|falls|falling)/i.test(verb[1]); claim = sentence.slice(verb.index, h.end + after[0].length);
    }
    if (hedged(h.start)) continue;
    const [a, b] = [Number(score[1]), Number(score[2])];
    const games = idx.games.filter((g) => (g.home.abbr === h.name || g.away.abbr === h.name) && ((g.home.pts === a && g.away.pts === b) || (g.home.pts === b && g.away.pts === a)));
    if (!games.length) continue; // a wrong score is the score check's to flag
    const lostIt = (g) => (g.home.abbr === h.name ? g.home.pts < g.away.pts : g.away.pts < g.home.pts);
    if (!games.some((g) => lostIt(g) === oppLost)) flags.push({ kind: 'result', claim: claim.trim(), why: `${h.name} ${oppLost ? 'won' : 'lost'} that ${a}-${b} game, per the archive` });
  }

  // ".500": "climbs to .500", "under .500", "2 games over .500", "a game from .500".
  for (const m of sentence.matchAll(/\b(?:(\d{1,2}|a|one)\s+games?\s+)?(at|to|back to|reach(?:es|ed)?|even(?:ed)? at|above|over|below|under|from|of)\s+\.500\b/gi)) {
    const whose = teams.length ? teams : contextTeams();
    if (!whose.length) continue;
    const n = m[1] == null ? null : /^\d+$/.test(m[1]) ? Number(m[1]) : 1;
    const rel = m[2].toLowerCase();
    const test = ([rw, rl]) => {
      const d = rw - rl;
      if (/^(above|over)$/.test(rel)) return n == null ? d > 0 : d === n;
      if (/^(below|under)$/.test(rel)) return n == null ? d < 0 : -d === n;
      if (rel === 'from' || rel === 'of') return n == null ? d !== 0 : Math.abs(d) === n;
      return d === 0;
    };
    const ok = whose.some((t) => {
      const st = stateOn(t);
      if (st) return test(past ? st.before.record : st.after.record) || test(st.after.record);
      return (idx.ent.get(t)?.records ?? []).some(test);
    });
    if (!ok) flags.push({ kind: 'stat', claim: m[0].trim(), why: `${whose.join(', ')}: ${opts.gameDate ? `after that game (${opts.gameDate}) the record was ${whose.map((t) => stateOn(t)?.after.record.join('-')).filter(Boolean).join(', ') || 'unknown'}` : 'never at that mark this season'}` });
  }

  // Days of the week: "Thursday night" in a game story must be the night of its
  // game; any other day named must be a day the teams in the sentence played.
  // Edition 1's lead called a Friday game "Thursday night".
  // Only game-day phrasing ("on Friday", "Friday night", "Friday's win"), never
  // an idiom ("that's just Tuesday for him").
  for (const m of sentence.matchAll(/\b(?:(on)\s+)?(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)(?:(?:'s)?\s+(night|afternoon|evening|morning|matinee)|('s)\s+(?:game|win|loss|victory|defeat|matchup|meeting|overtime|ot))?\b/g)) {
    if (!m[1] && !m[3] && !m[4]) continue;
    if (/\b(next|will|upcoming|tomorrow|coming|until|ahead|tonight)\b/i.test(sentence)) break;
    const day = m[2];
    const whose = teams.length ? teams : contextTeams();
    const dayOf = (d) => DAYS[new Date(`${d}T12:00:00Z`).getUTCDay()];
    if (opts.gameDate && (m[3] || m[4] || !whose.length)) {
      if (dayOf(opts.gameDate) !== day) flags.push({ kind: 'result', claim: m[0], why: `the game was on ${dayOf(opts.gameDate)} (${opts.gameDate}), not ${day}` });
      continue;
    }
    if (!whose.length) continue;
    const played = new Set(idx.games.filter((g) => whose.includes(g.away.abbr) || whose.includes(g.home.abbr)).map((g) => dayOf(g.date)));
    if (played.size && !played.has(day)) flags.push({ kind: 'result', claim: m[0], why: `${whose.join(', ')} didn't play on a ${day} (played: ${[...played].join(', ')})` });
  }

  // Who won a quarter or half: "outscored the Hornets 34-20 in the fourth",
  // "outscoring Atlanta 30-18", "outscored Charlotte by 14". The first number is
  // the outscorer's, and it must be a real period of a game between the two.
  for (const m of sentence.matchAll(/\boutscor(?:e|es|ed|ing)\s+(?:the\s+)?/gi)) {
    const at = m.index + m[0].length;
    const obj = teamHits(sentence.slice(at)).find((h) => h.start === 0);
    if (!obj) continue;
    const rest = sentence.slice(at + obj.end);
    const sm = /^\s*(?:(\d{1,3})\s*[-–]\s*(\d{1,3})|by\s+(\d{1,2}))\b/.exec(rest);
    if (!sm) continue;
    const before = teamHits(sentence.slice(0, m.index)).filter((h) => h.name !== obj.name);
    const subj = before.at(-1)?.name ?? contextTeams().find((t) => t !== obj.name);
    if (!subj) continue;
    const named = [...sentence.matchAll(/\b(first|second|third|fourth|1|2|3|4)\s+(?:quarter|period)\b|\bin\s+the\s+(first|second|third|fourth)\b(?!\s+(?:half|game|meeting|time|place|round))|\b(first|second)\s+half\b|\b(overtime|extra period|OT)\b/gi)]
      .map((x) => (x[1] ?? x[2]) ? (ORD[String(x[1] ?? x[2]).toLowerCase()] ?? Number(x[1])) : x[3] ? `h${ORD[x[3].toLowerCase()]}` : 'ot');
    const games = idx.periods.filter((p) => p[subj] != null && p[obj.name] != null && (!opts.gameDate || !idx.periods.some((q) => q[subj] != null && q[obj.name] != null && q.date === opts.gameDate) || p.date === opts.gameDate));
    const inPeriod = games.filter((p) => !named.length || named.includes(p.p));
    const claim = `${sm[0].trim()}`;
    if (sm[3] != null) {
      const v = Number(sm[3]);
      if (!inPeriod.some((p) => p[subj] - p[obj.name] === v)) flags.push({ kind: 'result', claim: `outscored ${obj.n} ${claim}`, why: `${subj} never outscored ${obj.name} by ${v} in ${named.length ? 'that period' : 'a quarter or half'} of their games` });
      continue;
    }
    const a = Number(sm[1]), b = Number(sm[2]);
    if (a <= b) { flags.push({ kind: 'result', claim: `outscoring ${obj.n} ${claim}`, why: `outscoring means more points, but ${a}-${b} has ${subj} scoring fewer` }); continue; }
    if (!inPeriod.some((p) => p[subj] === a && p[obj.name] === b)) {
      const real = inPeriod.map((p) => `${typeof p.p === 'number' ? `Q${p.p}` : p.p.toUpperCase()} ${subj} ${p[subj]}-${p[obj.name]}`).slice(0, 6).join(', ');
      flags.push({ kind: 'result', claim: `outscored ${obj.n} ${claim}`, why: `${subj} didn't outscore ${obj.name} ${a}-${b}${named.length ? ' in that period' : ' in any quarter or half'} (archive: ${real || 'no period data'})` });
    }
  }

  // Seeds and conference rank: "the No. 3 seed", "seventh in the East", "the East's No. 2 team".
  for (const m of sentence.matchAll(/(?:\bNo\.\s*|#)(\d{1,2})\s+seed\b|\bthe\s+(\d{1,2})\s+seed\b/gi)) {
    const v = Number(m[1] ?? m[2]);
    const subj = teams.length ? teams : entitiesIn(normalizeNumbers(context), idx).filter((n) => idx.ent.get(n)?.kind === 'team');
    if (subj.length && !subj.some((t) => idx.ent.get(t)?.seeds?.has(v))) flags.push({ kind: 'stat', claim: m[0], why: `${subj.join(', ')}: not the #${v} seed in the archive's current standings` });
  }

  // Triple-doubles: the named player must have actually logged one this season.
  if (/triple-double/i.test(sentence) && players.length) {
    const nearest = subjectBefore(sentence, sentence.search(/triple-double/i), idx, 'player', { last: true });
    const who = nearest ? [nearest] : players;
    if (!who.some((n) => (idx.ent.get(n)?.tripleDoubles?.size ?? 0) > 0)) flags.push({ kind: 'stat', claim: 'triple-double', why: `${who.join(', ')}: no triple-double in the archive` });
  }

  // Overtime: "in overtime", "in double overtime" for a named matchup.
  const otM = sentence.match(/\bin\s+(double\s+|triple\s+)?overtime\b|\(\s*(\d)?OT\s*\)/i);
  if (otM && teams.length >= 1) {
    const need = /double/i.test(otM[1] ?? '') ? 2 : /triple/i.test(otM[1] ?? '') ? 3 : Number(otM[2] ?? 1);
    const meetings = teams.length >= 2
      ? idx.games.filter((g) => teams.every((t) => g.home.abbr === t || g.away.abbr === t))
      : idx.games.filter((g) => g.home.abbr === teams[0] || g.away.abbr === teams[0]);
    if (!meetings.some((g) => g.overtimes >= need)) flags.push({ kind: 'result', claim: otM[0], why: `${teams.join(', ')}: no game with ${need} overtime(s) in the archive` });
  }

  return flags;
}

// Sentences, without breaking on "No.", "St.", "Jr." or initials.
const INITIAL = /(^|[\s.("“․])([A-Z])\.(?=\s?[A-Z])/g;
export function splitSentences(text) {
  const guarded = String(text).replace(/\b(No|St|Jr|Sr|Mr|Dr|vs)\.(?=\s)/g, '$1․').replace(/(\d)\.(\d)/g, '$1․$2')
    .replace(INITIAL, '$1$2․').replace(INITIAL, '$1$2․');
  return (guarded.match(/[^.!?]+(?:[.!?]+["”’]?|$)/g) ?? [guarded]).map((x) => x.replace(/․/g, '.'));
}

// Walk every string in a piece; return flagged sentences with their path.
export function verifySection(section, idx, opts = {}) {
  const out = [];
  let checked = 0;
  const labelsOf = (o) => Object.values(o).filter((x) => typeof x === 'string' && x.length <= 120).join('. ');
  const walk = (v, path, parent = '') => {
    if (typeof v === 'string') {
      if (v.length < 12) return;
      const sentences = splitSentences(v);
      sentences.forEach((s, i) => {
        checked++;
        const flags = checkSentence(s, idx, [parent, ...sentences.slice(Math.max(0, i - 2), i)].join(' '), parent, opts);
        if (flags.length) out.push({ path, sentence: s.trim(), flags });
      });
    } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`, parent));
    else if (v && typeof v === 'object') {
      const here = [parent, labelsOf(v)].filter(Boolean).join('. ').slice(-600);
      for (const [k, x] of Object.entries(v)) { if (['handle', 'displayName', 'id', 'kind', 'type'].includes(k)) continue; walk(x, path ? `${path}.${k}` : k, here); }
    }
  };
  walk(section, '');
  return { checked, flagged: out };
}

// Last resort: take out sentences that still fail; the rest of the piece stays.
const TITLE_KEYS = /^(headline|title|dek|name|label|question)$/;
export function cutSentences(section, flagged) {
  const bad = new Set(flagged.map((f) => f.sentence));
  const kept = [];
  const walk = (v, key = '', path = '') => {
    if (typeof v === 'string') {
      const sentences = splitSentences(v);
      const left = sentences.filter((s) => !bad.has(s.trim()));
      if (left.length === sentences.length) return v;
      if (!left.length && TITLE_KEYS.test(key)) { kept.push(v); return v; }
      return left.join('').trim();
    }
    if (Array.isArray(v)) {
      return v.map((x, i) => [x, walk(x, key, `${path}[${i}]`)]).filter(([x, y]) => {
        if (typeof x === 'string') return !(x && y === '');
        if (x && typeof x === 'object' && !Array.isArray(x)) return y === x || !['text', 'body', 'blurb', 'line', 'a', 'answer'].some((k) => typeof x[k] === 'string' && x[k] && y[k] === '');
        return true;
      }).map(([, y]) => y);
    }
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k, path ? `${path}.${k}` : k)]));
    return v;
  };
  return { section: walk(section), unverified: kept };
}

// House style code can apply safely: "#3 Hornets" -> "No. 3 Hornets" in prose
// (not headlines/tickers). Stock phrases are counted, not rewritten.
const PROSE_KEYS = /^(paragraphs|body|column|blurb|summary|text|dek)$/;
const STOCK = ['statement win', 'make no mistake', 'at the end of the day', 'on the other side of the ball', 'firing on all cylinders', 'when the dust settled', 'the rest is history', 'a tale of two halves', 'left it all on the field', 'did what they had to do'];
export function houseStyle(section) {
  let fixes = 0;
  const stock = [];
  const walk = (v, key = '') => {
    if (typeof v === 'string') {
      for (const p of STOCK) if (v.toLowerCase().includes(p)) stock.push(p);
      if (!PROSE_KEYS.test(key)) return v;
      return v.replace(/(^|[^\w&])#(\d{1,2})\s+(?=[A-Z])/g, (m, pre, n) => { fixes++; return `${pre}No. ${n} `; });
    }
    if (Array.isArray(v)) return v.map((x) => walk(x, key));
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]));
    return v;
  };
  return { section: walk(section), fixes, stock: [...new Set(stock)] };
}
