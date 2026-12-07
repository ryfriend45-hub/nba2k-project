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
import { gameFacts, standingsLines, rookiesLine } from './gen/boxfacts.js';
import { playerTracker } from './gen/tracker.js';
import { standings, CONFERENCE } from './ingest/sigil.js';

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
// idx: buildIndex()'s result. model: omit to skip the retry and cut straight away
// (used by tests, and when the copy desk itself is turned off).
export async function gateSection(name, draft, { idx, facts, model, ctx = null }) {
  const all = verifySection(draft, idx);
  const describe = (f) => ({ path: f.path, sentence: f.sentence, why: f.flags.map((x) => `${x.claim}: ${x.why}`).join('; ') });
  const report = { checked: all.checked, flagged: all.flagged.length, fixed: 0, cut: [], unverified: [] };
  if (!all.flagged.length) return { section: draft, report };
  let section = draft, left = all.flagged;
  if (model) {
    try {
      const { corrected } = await fixFlagged(name, draft, all.flagged, { facts, model, ctx });
      section = corrected;
      left = verifySection(section, idx).flagged;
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
  const take = since.slice(0, 4);
  const number = Number(archive.getMeta('last_edition_number') ?? 0) + 1;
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

// ---- Stage 2: generate every piece, gate every draft, assemble the edition ----
// archive: openArchive() result. games: prepareEdition()'s `games` (the
// season-games shape). config: loadConfig()'s result (models, cache).
// ryanAnswers: the owner's own words for this stretch's Ten-Day guest segment,
// if he's on this edition (docs/STYLE-GUIDE.md section 4: never invented).
export async function publishEdition({ archive, season, games, asOf, config, number = null, ryanAnswers = [] }) {
  const idx = buildIndex(archive, { season, asOf });
  const usage = [];
  const ctx = { usage, cacheDir: config?.cacheDir, ttl: config?.cache?.ttl ?? '1h', responseCache: config?.cache?.responses !== false };
  const model = config?.models?.main;
  const reports = {};

  const gameIds = games.map((g) => g.id);
  const rawGames = archive.all(`SELECT * FROM games WHERE game_id IN (${gameIds.map(() => '?').join(',')})`, gameIds);
  const allLines = gameIds.length ? archive.all(`SELECT * FROM player_game_lines WHERE game_id IN (${gameIds.map(() => '?').join(',')})`, gameIds) : [];
  const linesFor = (id) => allLines.filter((l) => l.game_id === id);

  const isMarquee = (g) => g.overtimes > 0 || Math.abs(g.away_pts - g.home_pts) <= 6;
  const marqueeRow = rawGames.find(isMarquee) ?? rawGames.at(-1);
  const routineRows = rawGames.filter((g) => g.game_id !== marqueeRow?.game_id);

  const stretchFacts = [...rawGames.map((g) => gameFacts(g, linesFor(g.game_id), { depth: 5 })), standingsLines(archive.seasonGames(season), asOf)].join('\n\n');
  const marqueeFacts = marqueeRow ? gameFacts(marqueeRow, linesFor(marqueeRow.game_id), { depth: 0 }) : '';

  const allSeasonRaw = archive.all('SELECT * FROM games WHERE season = ? AND date <= ? ORDER BY date DESC LIMIT 40', [season, asOf]);
  const allSeasonLines = allSeasonRaw.length ? archive.all(`SELECT * FROM player_game_lines WHERE game_id IN (${allSeasonRaw.map(() => '?').join(',')})`, allSeasonRaw.map((g) => g.game_id)) : [];
  const leagueFacts = [standingsLines(archive.seasonGames(season), asOf), ...allSeasonRaw.map((g) => gameFacts(g, allSeasonLines.filter((l) => l.game_id === g.game_id), { depth: 0 }))].join('\n\n');

  async function run(label, { facts, task, schema, maxTokens }) {
    const draft = await generate({ facts, task, schema, model, maxTokens, label, ctx });
    const { section, report } = await gateSection(label, draft, { idx, facts, model, ctx });
    reports[label] = report;
    return section;
  }

  const edition = { frontPage: {}, shows: {} };
  if (marqueeRow) {
    edition.frontPage.lead = await run('gameStoryMarquee', { facts: [marqueeFacts], task: DESKS.gameStory.task('marquee'), schema: DESKS.gameStory.schema(), maxTokens: DESKS.gameStory.maxTokens });
    edition.frontPage.matchup = matchupContext(archive, season, marqueeRow.game_id, asOf);
  }
  if (routineRows.length) {
    const routineFacts = routineRows.map((g) => gameFacts(g, linesFor(g.game_id), { depth: 3 })).join('\n\n');
    edition.frontPage.routine = await run('gameStoryRoutine', { facts: [routineFacts], task: DESKS.gameStory.task('routine'), schema: DESKS.gameStory.schema(), maxTokens: DESKS.gameStory.maxTokens });
  }
  edition.notebook = await run('notebook', { facts: [stretchFacts], task: DESKS.notebook.task, schema: DESKS.notebook.schema(), maxTokens: DESKS.notebook.maxTokens });
  edition.column = await run('column', { facts: [stretchFacts], task: DESKS.column.task, schema: DESKS.column.schema(), maxTokens: DESKS.column.maxTokens });
  edition.fairbanks30 = await run('fairbanks30', { facts: [leagueFacts], task: DESKS.fairbanks30.task, schema: DESKS.fairbanks30.schema(), maxTokens: DESKS.fairbanks30.maxTokens });
  edition.shows.rebuttal = await run('rebuttal', { facts: [stretchFacts, leagueFacts], task: DESKS.rebuttal.task, schema: DESKS.rebuttal.schema(), maxTokens: DESKS.rebuttal.maxTokens });
  edition.shows.nightShift = await run('nightShift', { facts: [stretchFacts, leagueFacts], task: DESKS.nightShift.task, schema: DESKS.nightShift.schema(), maxTokens: DESKS.nightShift.maxTokens });
  edition.shows.tenDay = await run('tenDay', { facts: [leagueFacts, stretchFacts], task: DESKS.tenDay.task, schema: DESKS.tenDay.schema(), maxTokens: DESKS.tenDay.maxTokens });
  if (ryanAnswers.length) {
    const interviewFacts = `RYAN'S INTERVIEW ANSWERS (his own words - never invented, shortening allowed)\n${ryanAnswers.map((a, i) => `${i + 1}. ${a}`).join('\n')}`;
    edition.shows.ryanSegment = await run('tenDayRyan', { facts: [marqueeFacts, interviewFacts], task: DESKS.tenDayRyan.task, schema: DESKS.tenDayRyan.schema(), maxTokens: DESKS.tenDayRyan.maxTokens });
  }

  if (Number(number) >= LADDER_START_EDITION) {
    edition.awards = {};
    edition.awards.mvpLadder = await run('mvpLadder', { facts: [stretchFacts, leagueFacts], task: DESKS.ladder.task('mvp'), schema: DESKS.ladder.schema(), maxTokens: DESKS.ladder.maxTokens });
    const rookies = rookiesLine(archive, season, asOf);
    edition.awards.rookieLadder = await run('rookieLadder', { facts: [stretchFacts, leagueFacts, rookies], task: DESKS.ladder.task('rookie'), schema: DESKS.ladder.schema(), maxTokens: DESKS.ladder.maxTokens });
  }

  // Ryan Friend's own tracker (HANDOFF.md section 1): pure arithmetic over the
  // archive, not a desk - no model call, nothing for the fact gate to check.
  edition.playerTracker = playerTracker(archive, season, config?.focusPlayer ?? 'Ryan Friend', asOf);

  return { edition, usage, reports };
}
