// The generation pipeline: decides when an edition is ready, calls each desk,
// and runs every draft through the fact gate before it can publish. Ported
// from PressBox's two-stage prepareEdition/publishEdition contract (CFB
// src/pipeline.js, 1835 lines) at the scope that actually applies here - most
// of that file is CFB-only machinery (coach pressers, recruiting mailbag,
// rivalry-week scheduling, the playoff model, lore picks) with no NBA
// equivalent, so only the two functions that matter are ported: gateSection
// (verify -> copy-desk retry -> cut, PressBox's "fact gate's second chance")
// and the shape of prepareEdition/publishEdition itself.
import { generate } from './gen/claude.js';
import { buildIndex, verifySection, cutSentences, houseStyle } from './gen/verify.js';
import { DESKS } from './gen/desks.js';
import { gameFacts, standingsLines, rookiesLine, upcomingLines, slateLines } from './gen/boxfacts.js';
import { playerTracker } from './gen/tracker.js';
import { playerCard, playerCards, leagueLeaders, teamLeaders } from './gen/players.js';
import { franchiseHonors, seasonAwards } from './gen/honors.js';
import { loreFacts } from './lore.js';
import { computeRecords, recordsFacts } from './gen/records.js';
import { scoreboard } from './gen/scores.js';
import { standings, CONFERENCE } from './ingest/sigil.js';
import { leagueTeams } from './gen/teams.js';
import { keyPlayerVoices, voicesFacts } from './gen/voices.js';
import { lockerFacts, SCENE_LENGTH } from './gen/scenes.js';
import { stancesOf, settle, receiptsFacts, fillTakes } from './gen/receipts.js';
import { seasonFacts, finalistsFacts, tallyVote, leagueFacts } from './gen/season.js';
import { pickFeatured, featuredFacts } from './gen/featured.js';

// MVP/Rookie ladders start once there's enough of the season to rank
// (docs/STYLE-GUIDE.md section 2: "every edition from the 3rd on").
const LADDER_START_EDITION = 3;

const str = (d) => ({ type: 'string', ...(d && { description: d }) });
const arr = (items, d, bounds = {}) => ({ type: 'array', items, ...(d && { description: d }), ...(bounds.min != null && { minItems: bounds.min }) });
const obj = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });

const ISSUE = obj({
  claim: str('the whole sentence from the draft containing the problem, copied character for character'),
  fix: str('the whole sentence rewritten so every number in it is correct; empty only if the sentence must go entirely'),
});

// The copy desk returns patches, not a rewritten draft: far fewer output
// tokens, and nothing it didn't flag can change. Each fix replaces its claim
// wherever it appears in the draft (PressBox's gen/desks.js applyFixes).
export function applyFixes(draft, rawIssues = []) {
  const saysCorrect = /\b(is (actually )?correct|matches exactly|so this is (correct|accurate|fine)|no issue|no fix needed|is accurate|this is fine|not a factual issue)\b/i;
  const dismissed = (x) => !x.claim || x.fix === x.claim || saysCorrect.test(x.why ?? '');
  const issues = rawIssues.filter((x) => !dismissed(x));
  const applied = [];
  const walk = (v, path = '') => {
    if (typeof v === 'string') {
      let out = v;
      for (const [i, x] of issues.entries()) {
        if (!x.claim || !out.includes(x.claim)) continue;
        out = x.fix && x.fix.includes(x.claim) && x.fix !== x.claim
          ? out.split(x.fix).map((part) => part.split(x.claim).join(x.fix)).join(x.fix)
          : out.split(x.claim).join(x.fix ?? '');
        applied[i] = true;
      }
      if (out === v) return v;
      return out.replace(/ {2,}/g, ' ').replace(/ ([.,;:!?])/g, '$1').replace(/([.!?])[.,;:]+/g, '$1').replace(/^[,;:]\s*/, '').trim();
    }
    if (Array.isArray(v)) return v.map((x, i) => [x, walk(x, `${path}[${i}]`)]).filter(([x, y]) => !(typeof x === 'string' && x && y === '')).map(([, y]) => y);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, path ? `${path}.${k}` : k)]));
    return v;
  };
  return { corrected: walk(draft), issues: [...issues.map((x, i) => ({ ...x, applied: !!applied[i] })), ...rawIssues.filter(dismissed).map((x) => ({ ...x, applied: false, dismissed: true }))] };
}

// Code found sentences whose numbers, scores, records or splits don't match
// the archive. The copy desk gets exactly those sentences and the code's
// reasons, and rewrites each one to be true; whatever it still can't fix is
// cut afterward (gateSection, below).
export async function fixFlagged(name, draft, flagged, { facts, model, ctx = null }) {
  const schema = obj({ issues: arr(ISSUE) });
  const list = flagged.map((f, i) => `${i + 1}. "${f.sentence}"\n   The archive says: ${f.flags.map((x) => `${x.claim}: ${x.why}`).join('; ')}`).join('\n');
  const result = await generate({
    facts, model, schema, maxTokens: 2000, label: `factGate:${name}`, ctx,
    task: `You are the copy desk. A check of this ${name} draft against the archive found the sentences below whose facts don't match. For EACH one, return an issue: claim is the sentence copied exactly, fix is the sentence rewritten so every number, score, record, streak and split in it is what the archive says (keep the voice; change only what is wrong). If the archive can't support the point at all, rewrite it without the number, or leave fix empty to drop the sentence. Never guess a number.\n\nFLAGGED\n${list}`,
  });
  return applyFixes(draft, result.issues ?? []);
}

// The fact gate: check -> one copy-desk retry -> cut whatever's still wrong.
// Settings > Budget's desk checkboxes (PressBox's deskOn): every desk but the
// front page can be turned off; all start on.
export const OPTIONAL_DESKS = ['presser', 'preview', 'notebook', 'column', 'fairbanks30', 'featured', 'rebuttal', 'nightShift', 'tenDay', 'ladders'];
export const deskOn = (config, name) => config?.budget?.desks?.[name] ?? true;

// idx: buildIndex()'s result. model: omit to skip the retry and cut straight away
// (used by tests, and when the copy desk itself is turned off). gameDate: the
// one game a game story is about, so its records and streaks are that night's.
export async function gateSection(name, draft, { idx, facts, model, ctx = null, gameDate = null }) {
  const opts = gameDate ? { gameDate } : {};
  const all = verifySection(draft, idx, opts);
  const describe = (f) => ({ path: f.path, sentence: f.sentence, why: f.flags.map((x) => `${x.claim}: ${x.why}`).join('; ') });
  const report = { checked: all.checked, flagged: all.flagged.length, fixed: 0, cut: [], unverified: [] };
  if (!all.flagged.length) return { section: draft, report };
  let section = draft, left = all.flagged;
  if (model) {
    try {
      const { corrected } = await fixFlagged(name, draft, all.flagged, { facts, model, ctx });
      section = corrected;
      left = verifySection(section, idx, opts).flagged;
      report.fixed = Math.max(0, all.flagged.length - left.length);
    } catch (err) {
      report.error = err.message;
    }
  }
  if (left.length) {
    const cut = cutSentences(section, left);
    section = cut.section;
    const kept = (f) => cut.unverified.some((u) => u.includes(f.sentence));
    report.cut = left.filter((f) => !kept(f)).map(describe);
    report.unverified = left.filter(kept).map(describe);
  }
  const styled = houseStyle(section);
  return { section: styled.section, report: { ...report, houseStyleFixes: styled.fixes, stockPhrases: styled.stock } };
}

// ---- Stage 1: is there an edition's worth of games yet? ----
// docs/STYLE-GUIDE.md section 0: every 3-4 Hornets games played, not a
// calendar week - anchored to what's actually happened, not the calendar.
export function prepareEdition({ archive, season, team, asOfLast = null }) {
  const games = archive.seasonGames(season).filter((g) => g.away.abbr === team || g.home.abbr === team);
  const since = asOfLast ? games.filter((g) => g.date > asOfLast) : games;
  if (since.length < 3) return { ready: false, reason: `only ${since.length} ${team} game(s) since the last edition (needs 3-4)`, games: since };
  const number = Number(archive.getMeta('last_edition_number') ?? 0) + 1;
  // The first edition catches the paper up: every game so far (owner, December
  // 2026). From edition 2 on, the usual 3-4.
  const take = number === 1 && !asOfLast ? since : since.slice(0, 4);
  return { ready: true, games: take, asOf: take.at(-1).date, dateRange: [take[0].date, take.at(-1).date], number };
}

// The lead story's matchup box (team records, streaks, this season's series,
// the last meeting) - pure arithmetic over the archive, like playerTracker:
// no desk, no model call, so the fact gate never needs to touch it, and the
// UI can show it without risking an invented number.
export function matchupContext(archive, season, gameId, asOf) {
  const seasonGames = archive.seasonGames(season).filter((g) => g.date <= asOf);
  const game = seasonGames.find((g) => g.id === gameId);
  if (!game) return null;
  const table = standings(seasonGames, (abbr) => CONFERENCE[abbr] ?? 'League');
  const row = (abbr) => Object.values(table).flat().find((t) => t.abbr === abbr);
  const away = row(game.away.abbr), home = row(game.home.abbr);
  const meetings = seasonGames.filter((g) => g.id !== game.id
    && ((g.away.abbr === game.away.abbr && g.home.abbr === game.home.abbr)
      || (g.away.abbr === game.home.abbr && g.home.abbr === game.away.abbr)));
  let awayWins = 0, homeWins = 0;
  for (const g of meetings) {
    const winner = g.home.pts > g.away.pts ? g.home.abbr : g.away.abbr;
    if (winner === game.away.abbr) awayWins++; else homeWins++;
  }
  const last = meetings.at(-1);
  return {
    away: { abbr: game.away.abbr, name: game.away.name, pts: game.away.pts, record: away ? `${away.w}-${away.l}` : null, streak: away?.streak ?? null },
    home: { abbr: game.home.abbr, name: game.home.name, pts: game.home.pts, record: home ? `${home.w}-${home.l}` : null, streak: home?.streak ?? null },
    overtimes: game.overtimes,
    seriesThisSeason: meetings.length ? { away: awayWins, home: homeWins } : null,
    lastMeeting: last ? { date: last.date, awayAbbr: last.away.abbr, awayPts: last.away.pts, homeAbbr: last.home.abbr, homePts: last.home.pts } : null,
  };
}

// The next scheduled game for a team, with the same season-series shape as
// matchupContext (seriesThisSeason + lastMeeting) - fuels Home's "Next up"
// card (ported from PressBox's nextCard(), reference src/pipeline.js).
// The Preview's facts (PressBox's preview desk reads the snapshot): the next
// game, both teams' season numbers and league ranks, their top scorers, the
// opponent's last three games and who is hurt, from the latest export.
const ordinal = (n) => { const x = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (x[(v - 20) % 10] || x[v] || x[0]); };
export function previewFacts(archive, season, team, asOf, players = []) {
  const next = nextGameContext(archive, season, team, asOf);
  if (!next) return null;
  const opp = next.opponent;
  const cards = leagueTeams(archive, season, asOf, team);
  const side = (abbr) => {
    const t = cards[abbr];
    if (!t) return `${abbr}: no games yet.`;
    const ranks = Object.values(t.ranks ?? {}).map((r) => `${r.label} ${r.text} (#${r.rank} of ${r.of})`).join('; ');
    const kp = (t.keyPlayers ?? []).map((p) => `${p.name} ${p.ppg} pts, ${p.rpg} reb, ${p.apg} ast in ${p.gp} games`).join('; ');
    const hurt = players.filter((p) => p.team === abbr && (p.injuries ?? []).length).map((p) => `${p.name} (${p.injuries.map((i) => `${i.type}${i.days ? `, about ${i.days} days` : ''}`).join('; ')})`);
    return `${t.name} (${abbr}): ${t.w}-${t.l}, ${ordinal(t.seed)} in the ${t.conference}, home ${t.hw}-${t.hl}, road ${t.aw}-${t.al}, streak ${t.streak ?? '-'}, last 10 ${t.last10 ?? '-'}.\n  Per game: ${ranks}\n  Top scorers: ${kp || 'none yet'}\n  Injured: ${hurt.join('; ') || 'nobody listed'}`;
  };
  const oppGames = archive.seasonGames(season).filter((g) => g.date <= asOf && (g.away.abbr === opp || g.home.abbr === opp)).slice(-3);
  const ids = oppGames.map((g) => g.id);
  const raw = ids.length ? archive.all(`SELECT * FROM games WHERE game_id IN (${ids.map(() => '?').join(',')})`, ids) : [];
  const lines = ids.length ? archive.all(`SELECT * FROM player_game_lines WHERE game_id IN (${ids.map(() => '?').join(',')})`, ids) : [];
  const series = next.seriesThisSeason ? `This season's series: ${team} ${next.seriesThisSeason.team}, ${opp} ${next.seriesThisSeason.opponent}.` : 'First meeting this season.';
  const last = next.lastMeeting ? ` Last meeting ${next.lastMeeting.date}: ${next.lastMeeting.awayAbbr} ${next.lastMeeting.awayPts}, ${next.lastMeeting.homeAbbr} ${next.lastMeeting.homePts}.` : '';
  return { opponent: opp, date: next.date, home: next.home,
    text: `PREVIEW FACTS\nThe game: ${next.date}, ${next.home ? `${opp} at ${team}` : `${team} at ${opp}`}${next.tentative ? ' (date tentative)' : ''}. ${series}${last}\n${side(team)}\n${side(opp)}\n\n${opp}'S LAST GAMES\n${raw.map((g) => gameFacts(g, lines.filter((l) => l.game_id === g.game_id), { depth: 3 })).join('\n\n')}` };
}

export function nextGameContext(archive, season, team, asOf) {
  const rows = archive.upcoming(season, team, asOf, 1);
  if (!rows.length) return null;
  const row = rows[0];
  const opp = row.away === team ? row.home : row.away;
  const seasonGames = archive.seasonGames(season).filter((g) => g.date <= asOf);
  const meetings = seasonGames.filter((g) => (g.away.abbr === team && g.home.abbr === opp) || (g.away.abbr === opp && g.home.abbr === team));
  let mine = 0, theirs = 0;
  for (const g of meetings) {
    const winner = g.home.pts > g.away.pts ? g.home.abbr : g.away.abbr;
    if (winner === team) mine++; else theirs++;
  }
  const last = meetings.at(-1);
  return {
    date: row.date, team, opponent: opp, opponentName: row.away === team ? row.home_name : row.away_name,
    home: row.home === team, tentative: !!row.tentative,
    seriesThisSeason: meetings.length ? { team: mine, opponent: theirs } : null,
    lastMeeting: last ? { date: last.date, awayAbbr: last.away.abbr, awayPts: last.away.pts, homeAbbr: last.home.abbr, homePts: last.home.pts } : null,
  };
}

// The hero game's line score (quarter-by-quarter) and its stars of the game -
// PressBox's RENDER.home "flow" section (lineScore()/gameLeaders()), pure
// arithmetic over the archive's own box score, like matchupContext: no desk,
// no model call, nothing for the fact gate to touch. PressBox's stars come
// from its own scouted "star" flag; basketball has no such flag, so ours
// ranks by a standard box-score weight (pts + reb*1.2 + ast*1.5 + stl*2 +
// blk*2 - tov) over the real per-player lines instead.
export function heroGameDetail(rawGame, lines) {
  if (!rawGame) return null;
  const weight = (l) => (l.pts ?? 0) + (l.reb ?? 0) * 1.2 + (l.ast ?? 0) * 1.5 + (l.stl ?? 0) * 2 + (l.blk ?? 0) * 2 - (l.tov ?? 0);
  const stars = lines.slice().sort((a, b) => weight(b) - weight(a)).slice(0, 3)
    .map((l) => ({ name: l.name, team: l.team, pts: l.pts, reb: l.reb, ast: l.ast, stl: l.stl, blk: l.blk }));
  const side = (abbr, quartersJson, otPts) => {
    const quarters = JSON.parse(quartersJson ?? '[]');
    if (otPts) quarters.push(otPts);
    return { abbr, quarters, ot: !!otPts };
  };
  return {
    away: side(rawGame.away, rawGame.away_quarters, rawGame.away_ot),
    home: side(rawGame.home, rawGame.home_quarters, rawGame.home_ot),
    stars,
  };
}

// The rival-rookie storyline: Ryan Friend (CHA, pick 18) and Kingston Flemings
// (ATL, pick 8), the same 2026 draft, ten picks apart (HANDOFF.md section 1
// "Rival rookie"; docs/MEDIA-RESEARCH.md section 7). Pure arithmetic over the
// archive, like playerTracker: no desk, no model call, nothing for the fact
// gate to touch. The draft slots are the owner's own decided facts, not read
// from the archive - Sigil's export has no draft pick/round for a created
// player (Friend shows 0/0; checked against the real roster export).
// jersey: the export shows Ryan at 21; canon (seeds/hornets.lore.json) says #18.
const RIVAL_ROOKIES = { friend: { name: 'Ryan Friend', team: 'CHA', pick: 18, jersey: 18 }, flemings: { name: 'Kingston Flemings', team: 'ATL', pick: 8 } };
export function friendVsFlemings(archive, season, asOf, { friend = RIVAL_ROOKIES.friend, flemings = RIVAL_ROOKIES.flemings } = {}) {
  const games = archive.seasonGames(season).filter((g) => !asOf || g.date <= asOf);
  const dateOf = new Map(games.map((g) => [g.id, g.date]));
  const gameIds = new Set(dateOf.keys());
  const side = (who) => {
    const lines = archive.all('SELECT * FROM player_game_lines WHERE name = ?', [who.name])
      .filter((l) => gameIds.has(l.game_id)).sort((a, b) => (dateOf.get(a.game_id) ?? '').localeCompare(dateOf.get(b.game_id) ?? ''));
    const avg = (k) => Math.round((lines.reduce((t, l) => t + (l[k] ?? 0), 0) / lines.length) * 10) / 10;
    return { name: who.name, team: who.team, pick: who.pick, gamesPlayed: lines.length,
      firstGame: lines.length ? dateOf.get(lines[0].game_id) : null,
      averages: lines.length ? { pts: avg('pts'), reb: avg('reb'), ast: avg('ast') } : null };
  };
  const friendSide = side(friend), flemingsSide = side(flemings);
  if (!friendSide.gamesPlayed && !flemingsSide.gamesPlayed) return null;
  const lineFor = (gameId, name) => {
    const l = archive.all('SELECT pts, reb, ast, min FROM player_game_lines WHERE game_id = ? AND name = ?', [gameId, name])[0];
    return l ? { pts: l.pts, reb: l.reb, ast: l.ast, min: l.min } : null;
  };
  const meetings = games.filter((g) => (g.away.abbr === friend.team && g.home.abbr === flemings.team) || (g.away.abbr === flemings.team && g.home.abbr === friend.team))
    .map((g) => ({
      date: g.date, awayAbbr: g.away.abbr, homeAbbr: g.home.abbr, awayPts: g.away.pts, homePts: g.home.pts,
      friend: lineFor(g.id, friend.name), flemings: lineFor(g.id, flemings.name),
    }));
  // The next scheduled meeting (schedule only, never a result): what answers the
  // storyline next, PressBox's storyCard "Next" line.
  const next = archive.upcoming(season, friend.team, asOf ?? '', 82).find((r) => r.away === flemings.team || r.home === flemings.team);
  const firsts = [friendSide.firstGame, flemingsSide.firstGame].filter(Boolean).sort();
  return {
    friend: friendSide, flemings: flemingsSide, meetings, openedOn: firsts[0],
    nextMeeting: next ? { date: next.date, away: next.away, home: next.home, tentative: !!next.tentative } : null,
  };
}

// friendVsFlemings in the shape of one entry of PressBox's storyline ledger
// (web/index.html storyCard(): status, heat, title, summary, next, teams,
// players, openedIn, history). Every sentence is built from the numbers above;
// nothing here is written by a model. heat stays null: PressBox computes heat
// from its signals engine, which this project doesn't have yet.
export function rivalRookieStoryline(r) {
  if (!r) return null;
  const { friend: a, flemings: b } = r;
  const n = (v, word) => `${v} ${word}${v === 1 ? '' : 's'}`;
  const so = (p) => (p.gamesPlayed
    ? `${p.name} is averaging ${n(p.averages.pts, 'point')}, ${n(p.averages.reb, 'rebound')} and ${n(p.averages.ast, 'assist')} over ${n(p.gamesPlayed, 'game')}`
    : `${p.name} hasn't played yet`);
  const lineOf = (name, l) => (l ? `${name} ${l.pts} pts, ${l.reb} reb, ${l.ast} ast` : `${name} didn't play`);
  return {
    id: 'rival-rookies', status: 'open', heat: null,
    title: `Pick ${b.pick} vs. pick ${a.pick}: ${b.name} and ${a.name}`,
    summary: `The same draft, ${Math.abs(a.pick - b.pick)} picks apart. ${so(a)}; ${so(b)}.`,
    next: r.nextMeeting ? `${r.nextMeeting.away} at ${r.nextMeeting.home}, ${r.nextMeeting.date}${r.nextMeeting.tentative ? ' (tentative)' : ''}.` : null,
    teams: [a.team, b.team], players: [a.name, b.name], openedIn: r.openedOn,
    history: r.meetings.map((m) => {
      const awayWon = m.awayPts > m.homePts;
      return {
        label: m.date,
        beat: `${awayWon ? m.awayAbbr : m.homeAbbr} won ${Math.max(m.awayPts, m.homePts)}-${Math.min(m.awayPts, m.homePts)}. ${lineOf(a.name, m.friend)}; ${lineOf(b.name, m.flemings)}.`,
        games: [{ date: m.date, away: m.awayAbbr, awayPts: m.awayPts, home: m.homeAbbr, homePts: m.homePts }],
      };
    }),
  };
}

// ---- Stage 2: generate every piece, gate every draft, assemble the edition ----
// archive: openArchive() result. games: prepareEdition()'s `games` (the
// season-games shape). config: loadConfig()'s result (models, cache).
// ryanAnswers: the owner's own words for this stretch's Ten-Day guest segment,
// if he's on this edition (docs/STYLE-GUIDE.md section 4: never invented).
// players: the latest roster snapshot's players (sync.js latestSnapshot), for
// bio fields the box scores don't carry: position, height, overall.
// previous: the last edition (its ladders give this one's rank movement).
// lore: the paper's lore (src/lore.js readLore), handed to every desk.
// Rewrites (PressBox's publishEdition `only`/`note`): `only` lists the
// sections to write again (REWRITE_SECTIONS keys); every other section is
// kept from `existing` as it was. `note` is the owner's direction for the
// rewrite, added to each rewritten desk's task. The archive arithmetic
// (standings, scores, cards) is always recomputed: it costs nothing.
export const REWRITE_SECTIONS = ['frontPage', 'preview', 'notebook', 'column', 'fairbanks30', 'featured', 'rebuttal', 'nightShift', 'tenDay', 'ladders'];
// ---- The Press Room (PressBox's presser / pregame / sitdown / mailbag) ----
// The owner plays Ryan Friend and answers the questions himself; his answers
// are the only words the paper may quote him with (RYAN FRIEND'S OWN WORDS).
export const PRESS_QUESTIONS = { postgame: 6, pregame: 6, sitdown: 8 };
export function ryanWordsFacts(words) {
  const rows = (words ?? []).filter((w) => w?.answer?.trim());
  if (!rows.length) return '';
  return `RYAN FRIEND'S OWN WORDS (the owner's answers in his media availability and mailbag; quote Ryan only from these, exactly or shortened, never paraphrased into a new claim)\n${rows.map((w) => `${w.label}${w.reporter ? `, asked by ${w.reporter}` : ''}: ${w.question}\n  RYAN: "${w.answer.trim()}"`).join('\n')}`;
}
// The answered items of an edition's press room, as RYAN FRIEND'S OWN WORDS rows.
export function pressWords(press) {
  const out = [];
  const label = { postgame: 'Postgame', pregame: 'Pregame', sitdown: 'Sit-down' };
  for (const k of ['postgame', 'pregame', 'sitdown']) {
    const p = press?.[k];
    if (!p?.answers) continue;
    p.questions.forEach((q, i) => { if (p.answers[i]?.trim()) out.push({ label: `${label[k]}${p.opponent ? ` (${p.opponent})` : ''}`, reporter: `${q.reporter}, ${q.outlet}`, question: q.question, answer: p.answers[i] }); });
  }
  const mb = press?.mailbag;
  if (mb?.answers) mb.letters.forEach((l, i) => { if (mb.answers[i]?.trim()) out.push({ label: 'Mailbag', reporter: `${l.from} of ${l.where}`, question: l.letter, answer: mb.answers[i] }); });
  return out;
}
// One press desk call, gated like any section. kind: postgame | pregame | sitdown | mailbag.
export async function pressDesk({ archive, season, asOf, games, config, lore = null, players = [], kind, ryanWords = [] }) {
  const team = config?.team ?? 'CHA';
  const usage = [];
  const ctx = { usage, cacheDir: config?.cacheDir, ttl: config?.cache?.ttl ?? '1h', responseCache: config?.cache?.responses !== false, thinking: config?.budget?.thinking === true };
  const model = config?.models?.main;
  const copyDesk = config?.budget?.copyDesk ?? 'main';
  const copyModel = copyDesk === 'off' ? null : copyDesk === 'fast' ? (config?.models?.fast ?? model) : model;
  const ids = games.map((g) => g.id);
  const raw = ids.length ? archive.all(`SELECT * FROM games WHERE game_id IN (${ids.map(() => '?').join(',')})`, ids) : [];
  const lines = ids.length ? archive.all(`SELECT * FROM player_game_lines WHERE game_id IN (${ids.map(() => '?').join(',')})`, ids) : [];
  const seasonSoFar = archive.seasonGames(season);
  const stretch = [...raw.map((g) => gameFacts(g, lines.filter((l) => l.game_id === g.game_id), { depth: 5, seasonGames: seasonSoFar })), standingsLines(seasonSoFar, asOf)].join('\n\n');
  const facts = [stretch];
  let extra = {};
  if (kind === 'pregame') {
    const pf = previewFacts(archive, season, team, asOf, players);
    if (!pf) throw new Error('There is no next game on the schedule yet.');
    facts.unshift(pf.text);
    extra = { opponent: pf.opponent, date: pf.date, home: pf.home };
  }
  if (kind === 'sitdown' || kind === 'mailbag') facts.push(rookiesLine(archive, season, asOf));
  const keyPlayers = keyPlayerVoices(leagueTeams(archive, season, asOf, team)[team]?.keyPlayers ?? [], players, config?.playerVoices ?? {}, { focus: config?.focusPlayer ?? 'Ryan Friend' });
  facts.push(voicesFacts(keyPlayers), ryanWordsFacts(ryanWords), loreFacts(lore, season), recordsFacts(computeRecords(archive, team, asOf, { nowIds: ids, season }), team));
  const desk = kind === 'mailbag' ? DESKS.mailbag : DESKS.presser;
  const n = PRESS_QUESTIONS[kind];
  const draft = await generate({ facts: facts.filter(Boolean), task: kind === 'mailbag' ? desk.task : desk.task(kind, n), schema: kind === 'mailbag' ? desk.schema() : desk.schema(n), model, maxTokens: desk.maxTokens, label: `press:${kind}`, ctx });
  const { section, report } = await gateSection(`press:${kind}`, draft, { idx: buildIndex(archive, { season, asOf }), facts, model: copyModel, ctx });
  const clean = (list) => (list ?? []).map((q) => ({ ...q, options: (q.options ?? []).filter((o) => o?.text?.trim()) }));
  const out = kind === 'mailbag'
    ? { intro: section?.intro ?? '', letters: clean(section?.letters).filter((l) => l.letter?.trim()), answers: null }
    : { kind, setting: section?.setting ?? '', questions: clean(section?.questions).filter((q) => q.question?.trim()), answers: null, ...extra };
  if (!(out.letters ?? out.questions).length) throw new Error(kind === 'mailbag' ? 'The mailbag came back empty. Try again.' : 'The questions came back empty. Try again.');
  return { section: out, usage, report };
}
// The Locker Room's desks (PressBox's prepareScenes / answerScene / team
// meeting): one call each, the facts every press desk gets plus the stories.
export async function lockerDesk({ archive, season, asOf, games, config, lore = null, players = [], ryanWords = [], kind, open = [], starters = [], canStart = false, story = null, question = '', transcript = '' }) {
  const team = config?.team ?? 'CHA';
  const usage = [];
  const ctx = { usage, cacheDir: config?.cacheDir, ttl: config?.cache?.ttl ?? '1h', responseCache: config?.cache?.responses !== false };
  const model = config?.models?.main;
  const copyDesk = config?.budget?.copyDesk ?? 'main';
  const copyModel = copyDesk === 'off' ? null : copyDesk === 'fast' ? (config?.models?.fast ?? model) : model;
  const ids = games.map((g) => g.id);
  const raw = ids.length ? archive.all(`SELECT * FROM games WHERE game_id IN (${ids.map(() => '?').join(',')})`, ids) : [];
  const lines = ids.length ? archive.all(`SELECT * FROM player_game_lines WHERE game_id IN (${ids.map(() => '?').join(',')})`, ids) : [];
  const seasonSoFar = archive.seasonGames(season);
  const keyPlayers = keyPlayerVoices(leagueTeams(archive, season, asOf, team)[team]?.keyPlayers ?? [], players, config?.playerVoices ?? {}, { focus: config?.focusPlayer ?? 'Ryan Friend' });
  const roster = players.filter((p) => p.team === team).map((p) => `${p.name} (${p.position ?? '?'}${p.overall ? `, ${Math.round(p.overall)} overall` : ''})`).join('; ');
  const facts = [
    [...raw.map((g) => gameFacts(g, lines.filter((l) => l.game_id === g.game_id), { depth: 5, seasonGames: seasonSoFar })), standingsLines(seasonSoFar, asOf)].join('\n\n'),
    roster ? `HORNETS ROSTER (the latest export)\n${roster}` : '', voicesFacts(keyPlayers), ryanWordsFacts(ryanWords), loreFacts(lore, season),
  ];
  const decided = (c) => (c.answer ? (c.answer.text ? `in his own words: "${c.answer.text}"` : `"${c.choices?.[c.answer.pick]?.label}": ${c.choices?.[c.answer.pick]?.text}`) : 'nothing yet');
  if (open.length) facts.unshift(`OPEN STORIES\n${open.map((x, i) => `${i + 1}. "${x.title}" (${x.kind}, ${x.type === 'offcourt' ? 'off the court' : 'on the court'}; started from: ${x.why})${x.chapters.length + 1 >= SCENE_LENGTH[x.kind] ? ' LAST CHAPTER' : ''}\n${x.chapters.map((c) => `   Chapter ${c.n}, ${c.heading}: ${c.scene.slice(0, 600)}\n   ${(c.asks ?? []).map((a) => `He asked "${a.q}"; ${a.who}: ${a.a}`).join(' ')}\n   RYAN DECIDED ${decided(c)}`).join('\n')}`).join('\n\n')}`);
  if (canStart && starters.length) facts.unshift(`STARTERS (what the save gives the locker room this paper)\n${starters.map((t, i) => `${i + 1}. ${t.why}${t.type === 'offcourt' ? ' (off the court)' : ''}`).join('\n')}`);
  let desk, task, schema, label = `locker:${kind}`;
  if (kind === 'check') { desk = DESKS.lockerRoom; task = desk.task(open.length, canStart && starters.length > 0); schema = desk.schema(open.length); }
  else if (kind === 'ask') { desk = DESKS.lockerAsk; task = desk.task(story, question); schema = desk.schema(); }
  else if (kind === 'meeting') { desk = DESKS.meeting; task = desk.task; schema = desk.schema(); }
  else { desk = DESKS.meetingReact; task = desk.task(transcript); schema = desk.schema(); }
  const draft = await generate({ facts: facts.filter(Boolean), task, schema, model, maxTokens: desk.maxTokens, label, ctx });
  if (kind === 'react' || kind === 'ask') return { section: draft, usage };
  const { section } = await gateSection(label, draft, { idx: buildIndex(archive, { season, asOf }), facts, model: copyModel, ctx });
  return { section, usage };
}

// The media's grade of his answers (one call; PressBox's gradePresser).
export async function gradePress({ config, presser, answers }) {
  const usage = [];
  const ctx = { usage, cacheDir: config?.cacheDir, ttl: config?.cache?.ttl ?? '1h', responseCache: false };
  const transcript = presser.questions.map((q, i) => `${i + 1}. Q (${q.reporter}, ${q.outlet}): ${q.question}\nRYAN: ${answers[i]?.trim() || '(no answer)'}`).join('\n\n');
  const grade = await generate({ facts: [presser.setting ? `THE SETTING\n${presser.setting}` : 'THE SETTING\nA media availability.'], task: DESKS.presserGrade.task(transcript), schema: DESKS.presserGrade.schema(), model: config?.models?.main, maxTokens: DESKS.presserGrade.maxTokens, label: 'press:grade', ctx });
  return { grade, usage };
}

// A team name as the shows say it ("Thunder", "the Heat", "OKC") to its abbreviation.
export function teamResolver(archive, season) {
  const rows = archive.all('SELECT DISTINCT home AS abbr, home_name AS name FROM games WHERE season = ?', [season]);
  return (nick) => { const n = String(nick ?? '').trim().toLowerCase().replace(/^the /, ''); if (!n) return null; return rows.find((r) => r.abbr.toLowerCase() === n || String(r.name).toLowerCase().endsWith(n))?.abbr ?? null; };
}

// ---- The season's end (PressBox's season in review, awards night, banquet, next season) ----
// kind: review | vote | banquet | next. One call each; the review is gated like the paper.
export async function seasonDesk({ archive, kind, report, config, lore = null, note = '', picks = null }) {
  const usage = [];
  const ctx = { usage, cacheDir: config?.cacheDir, ttl: config?.cache?.ttl ?? '1h', responseCache: false };
  const model = config?.models?.main;
  const facts = [seasonFacts(report), lore ? loreFacts(lore, report.season) : ''];
  const dir = note?.trim() ? `\n\nTHE OWNER'S DIRECTION: "${note.trim().slice(0, 600)}". Follow it within the rules above (facts still come only from the facts).` : '';
  if (kind === 'review') {
    const draft = await generate({ facts: facts.filter(Boolean), task: DESKS.seasonReview.task(report.complete) + dir, schema: DESKS.seasonReview.schema(), model, maxTokens: DESKS.seasonReview.maxTokens, label: 'season review', ctx });
    const asOf = report.games.at(-1)?.date ?? null;
    const copyModel = (config?.budget?.copyDesk ?? 'main') === 'off' ? null : model;
    const { section, report: verification } = await gateSection('season review', draft, { idx: buildIndex(archive, { season: report.season, asOf }), facts, model: copyModel, ctx });
    return { section, verification, usage };
  }
  if (kind === 'vote') {
    const f = report.pbAwards.finalists;
    if (!f?.awards?.length) throw new Error('No finalists yet: the paper needs season lines to vote on.');
    const out = await generate({ facts: [finalistsFacts(f)], task: DESKS.awardsNight.task, schema: DESKS.awardsNight.schema(), model, maxTokens: DESKS.awardsNight.maxTokens, label: 'awards night', ctx });
    return { section: tallyVote(f, out), usage };
  }
  if (kind === 'banquet') {
    const lines = report.pbAwards.teamAwards.filter((a) => picks?.[a.id]?.name).map((a) => `  ${a.label}: ${picks[a.id].name}${picks[a.id].note?.trim() ? `. Ryan Friend's words on it (quote word for word): "${picks[a.id].note.trim()}"` : ''}`);
    const out = await generate({ facts: [...facts.filter(Boolean), `THE TEAM AWARDS\n${lines.join('\n')}`], task: DESKS.banquet.task, schema: DESKS.banquet.schema(), model: config?.models?.fast ?? model, maxTokens: DESKS.banquet.maxTokens, label: 'banquet', ctx });
    return { section: out, usage };
  }
  const extra = [leagueFacts(archive, report.season, (t) => CONFERENCE[t] ?? 'League')];
  if (report.carryForward?.length) extra.push(`THE SEASON IN REVIEW'S CARRY-OVER PICKS\n${report.carryForward.map((c) => `  "${c.title}": ${c.why}`).join('\n')}`);
  const out = await generate({ facts: [...facts.filter(Boolean), ...extra], task: DESKS.nextSeason.task + dir, schema: DESKS.nextSeason.schema(), model, maxTokens: DESKS.nextSeason.maxTokens, label: 'next season', ctx });
  return { section: { storylines: (out?.storylines ?? []).filter((x) => x.title?.trim()) }, usage };
}

// ---- Lore picks and the account (PressBox's loreCandidates / loreNarrative) ----
// What an edition created, in short, labelled by where it ran (PressBox's weekDigest).
export function editionDigest(e) {
  const out = [];
  const add = (label, text) => { const t = String(text ?? '').replace(/\s+/g, ' ').trim(); if (t) out.push(`[${label}] ${t.slice(0, 400)}`); };
  const fp = e?.frontPage;
  if (fp?.lead) add('Front page', `${fp.lead.headline}. ${fp.lead.dek ?? ''}`);
  if (fp?.routine) add('Front page', `${fp.routine.headline}. ${fp.routine.dek ?? ''}`);
  for (const p of (e?.notebook?.body ?? []).slice(0, 4)) add('The Notebook', p);
  if (e?.column) add('The Column', `${e.column.headline}. ${(e.column.body ?? [])[0] ?? ''}`);
  if (e?.preview) add('The Preview', `${e.preview.headline}. ${e.preview.xFactor ?? ''}`);
  if (e?.fairbanks30?.note) add('The Fairbanks 30', e.fairbanks30.note);
  for (const k of ['rebuttal', 'nightShift']) {
    const sh = e?.shows?.[k];
    if (!sh) continue;
    const name = k === 'rebuttal' ? 'The Rebuttal' : 'The Night Shift';
    add(name, sh.subtitle);
    for (const l of (sh.lines ?? []).slice().sort((a, b) => String(b.text).length - String(a.text).length).slice(0, 4)) add(name, `${l.speaker}: "${l.text}"`);
    for (const t of sh.takes ?? []) add(name, `${t.by} on the record: "${t.claim}"`);
  }
  const td = e?.shows?.tenDay;
  if (td) { add('The Ten-Day', td.title); for (const c of td.clips ?? []) add('The Ten-Day clip', c.title); if (td.locks?.note) add('The Ten-Day locks', td.locks.note); }
  for (const w of pressWords(e?.press)) add(w.label === 'Mailbag' ? 'The mailbag' : 'The press room', `Asked "${w.question}", Ryan Friend said: "${w.answer}"`);
  for (const x of e?.storylines ?? []) add('Storylines', `${x.title}: ${x.summary ?? ''}`);
  return out.slice(0, 70).join('\n');
}
export async function lorePicksDesk({ edition, number, lore, config }) {
  const digest = editionDigest(edition);
  if (!digest) return { items: [], usage: [] };
  const usage = [];
  const ctx = { usage, cacheDir: config?.cacheDir, ttl: config?.cache?.ttl ?? '1h', responseCache: false };
  const canon = (lore?.canon ?? []).slice(-60).map((f) => `  [${f.kind}${f.season ? `, ${f.season}` : ''}] ${f.text}`).join('\n');
  const out = await generate({ facts: [`THIS PAPER (edition ${number}):\n${digest}`, `CANON (already in the lore):\n${canon || '  (nothing yet)'}`], task: DESKS.lorePicks.task, schema: DESKS.lorePicks.schema(), model: config?.models?.fast ?? config?.models?.main, maxTokens: DESKS.lorePicks.maxTokens, label: 'lore picks', ctx });
  return { items: (out?.candidates ?? []).filter((c) => c.text?.trim()).map((c) => ({ ...c, status: null })), usage };
}
// THE CAREER: every season in the archive, the Hornets' record and Ryan's numbers.
export function careerLines(archive, team, focus) {
  const seasons = archive.all('SELECT DISTINCT season FROM games ORDER BY season').map((r) => r.season);
  const lines = [];
  for (const season of seasons) {
    const gs = archive.seasonGames(season).filter((g) => g.home.abbr === team || g.away.abbr === team);
    if (!gs.length) continue;
    const w = gs.filter((g) => (g.home.abbr === team ? g.home.pts > g.away.pts : g.away.pts > g.home.pts)).length;
    const ids = gs.map((g) => g.id);
    const mine = archive.all(`SELECT * FROM player_game_lines WHERE name = ? AND game_id IN (${ids.map(() => '?').join(',')})`, [focus, ...ids]);
    const per = (k) => (mine.length ? Math.round((mine.reduce((s, l) => s + (l[k] ?? 0), 0) / mine.length) * 10) / 10 : null);
    const best = mine.slice().sort((a, b) => b.pts - a.pts)[0];
    lines.push(`${season}: the Hornets ${w}-${gs.length - w} through ${gs.at(-1).date}.${mine.length ? ` ${focus}: ${mine.length} games, ${per('pts')} points, ${per('reb')} rebounds, ${per('ast')} assists a game; best night ${best.pts} points against ${best.opp}.` : ''}`);
  }
  return lines;
}

// The owner's storyline edits (PressBox's editStoryline): a new title, summary
// or "what answers it", or closed with how it ended. Kept by id, so every
// later edition carries the owner's version.
export function applyStoryEdits(list, edits) {
  if (!edits) return list;
  return list.map((x) => {
    const e = edits[x.id];
    if (!e) return x;
    const next = { ...x, originalTitle: x.originalTitle ?? x.title, editedByOwner: true };
    for (const k of ['title', 'summary', 'next']) if (e[k]) next[k] = e[k];
    if (e.close) Object.assign(next, { status: 'resolved', closedIn: 'owner', next: e.ending || 'Closed by the owner.' });
    return next;
  });
}

export async function publishEdition({ archive, season, games, asOf, config, number = null, ryanAnswers = [], ryanWords = [], players = [], previous = null, lore = null, only = null, note = '', existing = null }) {
  const keep = (sec) => !!(only && existing && !only.includes(sec));
  const noteText = only && note?.trim() ? `\n\nTHE OWNER ASKED FOR A REWRITE OF THIS SECTION. His direction: "${note.trim().slice(0, 600)}". Follow it within the rules above (facts still come only from FACTS).` : '';
  const idx = buildIndex(archive, { season, asOf });
  const usage = [];
  // PressBox's runContext: Settings > Budget's copy desk and deeper thinking.
  const ctx = { usage, cacheDir: config?.cacheDir, ttl: config?.cache?.ttl ?? '1h', responseCache: config?.cache?.responses !== false, thinking: config?.budget?.thinking === true };
  const model = config?.models?.main;
  const copyDesk = config?.budget?.copyDesk ?? 'main';
  const copyModel = copyDesk === 'off' ? null : copyDesk === 'fast' ? (config?.models?.fast ?? model) : model;
  const reports = {};
  const errors = {};

  const team = config?.team ?? 'CHA';
  const gameIds = games.map((g) => g.id);
  const rawGames = archive.all(`SELECT * FROM games WHERE game_id IN (${gameIds.map(() => '?').join(',')})`, gameIds);
  const allLines = gameIds.length ? archive.all(`SELECT * FROM player_game_lines WHERE game_id IN (${gameIds.map(() => '?').join(',')})`, gameIds) : [];
  const linesFor = (id) => allLines.filter((l) => l.game_id === id);

  const isMarquee = (g) => g.overtimes > 0 || Math.abs(g.away_pts - g.home_pts) <= 6;
  const marqueeRow = rawGames.find(isMarquee) ?? rawGames.at(-1);
  const routineRows = rawGames.filter((g) => g.game_id !== marqueeRow?.game_id);

  const seasonSoFar = archive.seasonGames(season);
  // The key players' voices (PressBox's playerVoices), for the desks that quote them.
  const keyPlayers = keyPlayerVoices(leagueTeams(archive, season, asOf, team)[team]?.keyPlayers ?? [], players, config?.playerVoices ?? {}, { focus: config?.focusPlayer ?? 'Ryan Friend' });
  const voices = voicesFacts(keyPlayers);
  const stretchFacts = [...rawGames.map((g) => gameFacts(g, linesFor(g.game_id), { depth: 5, seasonGames: seasonSoFar })), standingsLines(seasonSoFar, asOf)].join('\n\n');
  const marqueeFacts = marqueeRow ? gameFacts(marqueeRow, linesFor(marqueeRow.game_id), { depth: 0, seasonGames: seasonSoFar }) : '';

  // The team's next 3-4 games and the league's slate for those dates - so "next up"
  // mentions in the notebook/column and The Ten-Day's locks pick against real
  // scheduled games, never invented ones (docs/START-HERE.md "The schedule" section).
  const nextGames = archive.upcoming(season, team, asOf, 4);
  const nextSlate = archive.leagueSlate(season, [...new Set(nextGames.map((r) => r.date))]);
  const upcomingFacts = [upcomingLines(team, nextGames), slateLines(nextSlate)].join('\n\n');

  const allSeasonRaw = archive.all('SELECT * FROM games WHERE season = ? AND date <= ? ORDER BY date DESC LIMIT 40', [season, asOf]);
  const allSeasonLines = allSeasonRaw.length ? archive.all(`SELECT * FROM player_game_lines WHERE game_id IN (${allSeasonRaw.map(() => '?').join(',')})`, allSeasonRaw.map((g) => g.game_id)) : [];
  const leagueFacts = [standingsLines(archive.seasonGames(season), asOf), ...allSeasonRaw.map((g) => gameFacts(g, allSeasonLines.filter((l) => l.game_id === g.game_id), { depth: 0 }))].join('\n\n');

  // PressBox hands every desk the lore: canon up to this season, the background,
  // the owner's account, the cast. It rides along as one more facts block.
  const loreBlock = loreFacts(lore, season);
  // And the records since the archive began (PressBox's recordsFacts, which
  // its desks.js puts in every desk's snapshot facts).
  const records = computeRecords(archive, team, asOf, { nowIds: gameIds, season });
  const recordsBlock = recordsFacts(records, team);
  const shared = [loreBlock, recordsBlock, ryanWordsFacts(ryanWords), lockerFacts(config?.lockerStories, season)].filter(Boolean);
  if (!ryanAnswers.length) ryanAnswers = ryanWords.filter((w) => w.answer?.trim()).map((w) => w.answer.trim()).slice(0, 8);
  async function run(label, { facts: own, task, schema, maxTokens, gameDate = null }) {
    const facts = shared.length ? [...own, ...shared] : own;
    const draft = await generate({ facts, task: task + noteText, schema, model, maxTokens, label, ctx });
    const { section, report } = await gateSection(label, draft, { idx, facts, model: copyModel, ctx, gameDate });
    reports[label] = report;
    return section;
  }
  // A desk Settings > Budget can turn off (PressBox's deskOn). The front page
  // never is. Like PressBox, each of these fails on its own: a flaky call
  // costs that section, not the rest of the paper (edition.errors says why).
  async function optional(desk, label, opts) {
    // Asked for by name in a rewrite, it's written even if Settings has it off.
    if (!deskOn(config, desk) && !only?.includes(desk)) return null;
    try { return await run(label, opts); } catch (err) { errors[label] = err.message; return null; }
  }

  const edition = { frontPage: {}, shows: {} };
  if (keep('frontPage')) edition.frontPage = existing.frontPage ?? {};
  else {
  if (marqueeRow) {
    edition.frontPage.lead = await run('gameStoryMarquee', { facts: [marqueeFacts, voices], task: DESKS.gameStory.task('marquee'), schema: DESKS.gameStory.schema(), maxTokens: DESKS.gameStory.maxTokens, gameDate: marqueeRow.date });
    // As of the game itself, not the edition's last day: the records and streaks that night.
    edition.frontPage.matchup = matchupContext(archive, season, marqueeRow.game_id, marqueeRow.date);
    edition.frontPage.heroDetail = heroGameDetail(marqueeRow, linesFor(marqueeRow.game_id));
  }
  if (routineRows.length) {
    const routineFacts = routineRows.map((g) => gameFacts(g, linesFor(g.game_id), { depth: 3, seasonGames: seasonSoFar })).join('\n\n');
    edition.frontPage.routine = await run('gameStoryRoutine', { facts: [routineFacts, voices], task: DESKS.gameStory.task('routine'), schema: DESKS.gameStory.schema(), maxTokens: DESKS.gameStory.maxTokens });
  }
  }
  edition.notebook = keep('notebook') ? existing.notebook ?? null : await optional('notebook', 'notebook', { facts: [stretchFacts, upcomingFacts, voices], task: DESKS.notebook.task, schema: DESKS.notebook.schema(), maxTokens: DESKS.notebook.maxTokens });
  edition.column = keep('column') ? existing.column ?? null : await optional('column', 'column', { facts: [stretchFacts, upcomingFacts], task: DESKS.column.task, schema: DESKS.column.schema(), maxTokens: DESKS.column.maxTokens });
  // The postgame press conference's questions, written with the paper; the
  // owner answers them in the Press Room. A rewrite never touches the press room.
  if (existing) edition.press = existing.press ?? null;
  else if (deskOn(config, 'presser')) {
    try {
      const pr = await pressDesk({ archive, season, asOf, games, config, lore, players, kind: 'postgame', ryanWords });
      usage.push(...pr.usage);
      reports['press:postgame'] = pr.report;
      edition.press = { postgame: pr.section };
    } catch (err) { errors.presser = err.message; }
  }
  // The Preview of the next game (PressBox's preview desk).
  if (keep('preview')) edition.preview = existing.preview ?? null;
  else {
    const pf = previewFacts(archive, season, team, asOf, players);
    const pv = pf ? await optional('preview', 'preview', { facts: [pf.text, stretchFacts, voices], task: DESKS.preview.task, schema: DESKS.preview.schema(), maxTokens: DESKS.preview.maxTokens }) : null;
    edition.preview = pv ? { ...pv, opponent: pf.opponent, date: pf.date, home: pf.home } : null;
  }
  // The desk's task asks for each team's last-edition rank from LAST EDITION'S
  // RANKS; this is that block. The board's movement arrows (PressBox's
  // powerRankingsHtml move()) then come from the same data, never the model.
  const prevBoard = previous?.fairbanks30?.teams?.length ? previous.fairbanks30.teams : null;
  const lastRanks = prevBoard
    ? `LAST EDITION'S RANKS (The Fairbanks 30)\n${prevBoard.map((t) => `${t.rank}. ${t.abbr} ${t.team}`).join('\n')}`
    : "LAST EDITION'S RANKS\nNone: this is the first Fairbanks 30, so every team's lastRank is its own rank.";
  edition.fairbanks30 = keep('fairbanks30') ? existing.fairbanks30 ?? null : await optional('fairbanks30', 'fairbanks30', { facts: [leagueFacts, lastRanks], task: DESKS.fairbanks30.task, schema: DESKS.fairbanks30.schema(), maxTokens: DESKS.fairbanks30.maxTokens });
  if (edition.fairbanks30?.teams && !keep('fairbanks30')) {
    edition.fairbanks30.previous = !!prevBoard;
    for (const t of edition.fairbanks30.teams) {
      t.prev = prevBoard ? (prevBoard.find((x) => x.abbr === t.abbr)?.rank ?? null) : null;
      t.lastRank = t.prev ?? t.rank; // the archive's own, over whatever the model wrote
    }
  }
  // The League section's featured teams (PressBox's pickFeatured + featured desk):
  // picked by rule from this paper's stretch; the owner's pins first.
  {
    const table = standings(archive.seasonGames(season).filter((g) => g.date <= asOf), (abbr) => CONFERENCE[abbr] ?? 'League');
    const rows = Object.values(table).flat();
    // The Fairbanks 30 when it holds the league's teams; by record otherwise.
    const known = new Set(rows.map((r) => r.abbr));
    const f30 = (edition.fairbanks30?.teams ?? []).filter((t) => known.has(t.abbr));
    const board = f30.length >= known.size / 2 ? f30.map((t) => ({ abbr: t.abbr, rank: t.rank }))
      : rows.slice().sort((a, b) => b.pct - a.pct || b.w - a.w).map((t, i) => ({ abbr: t.abbr, rank: i + 1 }));
    const from = previous?.dateRange?.[1] ?? null;
    const stretch = archive.seasonGames(season).filter((g) => g.date <= asOf && (!from || g.date > from));
    const nextRow = (abbr) => archive.upcoming(season, abbr, asOf, 1)[0] ?? null;
    const pick = keep('featured') ? existing.featured?.pick ?? null : pickFeatured({
      team, board, prevBoard: previous?.fairbanks30?.teams ?? null, games: stretch,
      history: [(previous?.featured?.pick?.teams ?? []).map((p) => p.team)], pins: config?.featuredPins ?? [],
      nextOpponent: (abbr) => { const r = nextRow(abbr); return r ? (r.home === abbr ? r.away : r.home) : null; },
      streakOf: (abbr) => rows.find((x) => x.abbr === abbr)?.streak ?? null,
    });
    if (keep('featured')) edition.featured = existing.featured ?? null;
    else if (pick?.teams?.length) {
      const rankOf = (abbr) => board.find((t) => t.abbr === abbr)?.rank ?? null;
      const recOf = (abbr) => { const x = rows.find((r) => r.abbr === abbr); return x ? `${x.w}-${x.l}, streak ${x.streak}` : null; };
      const nextOf = (abbr) => { const r = nextRow(abbr); return r ? `${r.date}, ${r.away} at ${r.home}` : null; };
      const facts = [featuredFacts(archive, pick, stretch, { rank: rankOf, record: recOf, nextGame: nextOf }), leagueFacts];
      const out = await optional('featured', 'featured', { facts, task: DESKS.featured.task, schema: DESKS.featured.schema(), maxTokens: DESKS.featured.maxTokens });
      edition.featured = { pick, teams: out?.teams ?? [] };
    } else edition.featured = pick ? { pick, teams: [] } : null;
  }
  // The cast hears its record: last paper's takes, settled, and the owner's call.
  const teamOf = teamResolver(archive, season);
  const prevStances = previous ? settle(stancesOf(previous, Number(number) - 1, previous.dateRange?.[1] ?? '', teamOf), archive, season) : [];
  const showReceipts = (src) => receiptsFacts(prevStances, previous?.shows?.[src]?.userVerdict ?? null);
  edition.shows.rebuttal = keep('rebuttal') ? existing.shows?.rebuttal ?? null : await optional('rebuttal', 'rebuttal', { facts: [stretchFacts, leagueFacts, showReceipts('rebuttal')], task: DESKS.rebuttal.task, schema: DESKS.rebuttal.schema(), maxTokens: DESKS.rebuttal.maxTokens });
  edition.shows.nightShift = keep('nightShift') ? existing.shows?.nightShift ?? null : await optional('nightShift', 'nightShift', { facts: [stretchFacts, leagueFacts, showReceipts('nightShift')], task: DESKS.nightShift.task, schema: DESKS.nightShift.schema(), maxTokens: DESKS.nightShift.maxTokens });
  fillTakes(edition.shows.rebuttal); fillTakes(edition.shows.nightShift);
  edition.shows.tenDay = keep('tenDay') ? existing.shows?.tenDay ?? null : await optional('tenDay', 'tenDay', { facts: [leagueFacts, stretchFacts, upcomingFacts], task: DESKS.tenDay.task, schema: DESKS.tenDay.schema(), maxTokens: DESKS.tenDay.maxTokens });
  if (keep('tenDay')) { if (existing.shows?.ryanSegment) edition.shows.ryanSegment = existing.shows.ryanSegment; }
  else if (ryanAnswers.length) {
    const interviewFacts = `RYAN'S INTERVIEW ANSWERS (his own words - never invented, shortening allowed)\n${ryanAnswers.map((a, i) => `${i + 1}. ${a}`).join('\n')}`;
    edition.shows.ryanSegment = await optional('tenDay', 'tenDayRyan', { facts: [marqueeFacts, interviewFacts], task: DESKS.tenDayRyan.task, schema: DESKS.tenDayRyan.schema(), maxTokens: DESKS.tenDayRyan.maxTokens });
  }

  if (keep('ladders')) { if (existing.awards) edition.awards = existing.awards; }
  else if (Number(number) >= LADDER_START_EDITION) {
    edition.awards = {};
    edition.awards.mvpLadder = await optional('ladders', 'mvpLadder', { facts: [stretchFacts, leagueFacts], task: DESKS.ladder.task('mvp'), schema: DESKS.ladder.schema(), maxTokens: DESKS.ladder.maxTokens });
    const rookies = rookiesLine(archive, season, asOf);
    edition.awards.rookieLadder = await optional('ladders', 'rookieLadder', { facts: [stretchFacts, leagueFacts, rookies], task: DESKS.ladder.task('rookie'), schema: DESKS.ladder.schema(), maxTokens: DESKS.ladder.maxTokens });
  }

  // Ryan Friend's own tracker (HANDOFF.md section 1): pure arithmetic over the
  // archive, not a desk - no model call, nothing for the fact gate to check.
  const focus = config?.focusPlayer ?? 'Ryan Friend';
  edition.playerTracker = playerTracker(archive, season, focus, asOf);

  // PressBox's player card for him, its league leaders page and Home's team
  // leader cards (gen/players.js): box-score arithmetic plus the roster
  // snapshot's bio fields (position, height, overall). Sigil leaves the created
  // player's draft slot blank, so the canonical pick comes from RIVAL_ROOKIES.
  const positions = new Map(players.filter((p) => p.position).map((p) => [p.name, p.position]));
  const canon = Object.values(RIVAL_ROOKIES).find((r) => r.name === focus);
  edition.playerCard = playerCard(archive, season, focus, asOf, players.find((p) => p.name === focus) ?? null,
    { draftFallback: canon ? { year: 2026, pick: canon.pick, round: canon.pick <= 30 ? 1 : 2 } : null, jersey: canon?.jersey ?? null });

  // The Friend/Flemings rival-rookie storyline (HANDOFF.md section 1): same shape,
  // pure arithmetic, nothing invented. null once there's nothing to show yet.
  const rivalRookies = rivalRookieStoryline(friendVsFlemings(archive, season, asOf));
  edition.keyPlayers = keyPlayers;
  edition.storylines = applyStoryEdits([...(rivalRookies ? [rivalRookies] : []), ...(config?.carriedStories ?? []).filter((x) => x.openedIn === season)], config?.storyEdits);

  // Home-page dashboard data (PressBox's standingsCard/nextCard/leaderCards):
  // pure arithmetic over the archive, same as matchupContext/playerTracker.
  edition.standings = standings(archive.seasonGames(season).filter((g) => g.date <= asOf), (abbr) => CONFERENCE[abbr] ?? 'League');
  edition.nextGame = nextGameContext(archive, season, team, asOf);
  edition.records = records;
  // PressBox's Scores tab and game popup (gen/scores.js): every league game
  // since the last edition's final date.
  edition.scores = scoreboard(archive, season, { from: previous?.dateRange?.[1] ?? null, through: asOf, team });
  edition.leaders = leagueLeaders(archive, season, asOf, team, { positions });
  edition.teamLeaders = teamLeaders(archive, season, team, asOf, { positions });

  // PressBox's Heisman watch shows each name's move since last week; ours is
  // the move since the last edition's ladder (lastRank null: new to the board).
  for (const key of ['mvpLadder', 'rookieLadder']) {
    const board = edition.awards?.[key];
    if (!board?.entries || keep('ladders')) continue;
    const before = previous?.awards?.[key]?.entries ?? [];
    for (const e of board.entries) {
      e.position = positions.get(e.name) ?? null;
      e.lastRank = before.find((x) => x.name === e.name)?.rank ?? null;
    }
  }

  // PressBox's "Program honors" and "The awards" (gen/honors.js): the record
  // book plus the save's own award records, no model call.
  const roster = players.filter((p) => p.team === team).map((p) => p.name);
  edition.honors = franchiseHonors(archive, team, { roster, positions });
  edition.seasonAwards = seasonAwards(archive, season, team, { positions });

  // PressBox's player card on any name (gen/players.js playerCards): the
  // Hornets, everyone in this edition's games, and the award pages' names.
  edition.playerCards = playerCards(archive, season, team, asOf, {
    players, cards: edition.playerCard ? { [focus]: edition.playerCard } : {},
    names: [
      ...allLines.map((l) => l.name),
      ...['mvpLadder', 'rookieLadder'].flatMap((k) => (edition.awards?.[k]?.entries ?? []).map((x) => x.name)),
      ...(edition.seasonAwards?.national ?? []).map((x) => x.name),
      ...(edition.seasonAwards?.teams ?? []).flatMap((g) => g.players.map((p) => p.name)),
    ],
  });

  // A kept section keeps the error it had (why it's missing).
  const SECTION_OF = { gameStoryMarquee: 'frontPage', gameStoryRoutine: 'frontPage', tenDayRyan: 'tenDay', mvpLadder: 'ladders', rookieLadder: 'ladders' };
  for (const [label, msg] of Object.entries(existing?.errors ?? {})) if (keep(SECTION_OF[label] ?? label) && !errors[label]) errors[label] = msg;
  if (Object.keys(errors).length) edition.errors = errors;
  return { edition, usage, reports };
}
