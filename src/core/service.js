// The app's single entry point for everything the UI can ask for. The desktop
// app calls it over IPC (electron/main.mjs); the browser dev server calls it
// over HTTP (src/server.js). Same code - ported from PressBox's
// src/core/service.js pattern, at the scope this project actually has: sync,
// generate-when-ready, and read back what's been written. None of PressBox's
// CFB-only machinery (recruiting, lore, Hall of Fame, playoff predictor,
// coaching changes, DynastyOS portraits/logos) applies - out of scope per
// HANDOFF.md section 0.
import fs from 'node:fs';
import path from 'node:path';
import { openArchive } from '../archive.js';
import { syncLeague, latestSnapshot } from '../sync.js';
import { readLore, writeLore } from '../lore.js';
import { prepareEdition, publishEdition, REWRITE_SECTIONS, applyStoryEdits, pressDesk, gradePress, pressWords, lockerDesk, teamResolver, lorePicksDesk, careerLines, seasonDesk } from '../pipeline.js';
import { seasonReport, nextSeasonOf, carriedStory } from '../gen/season.js';
import { seasonAwards as gameAwards } from '../gen/honors.js';
import { CONFERENCE } from '../ingest/sigil.js';
import { stancesOf, settle, castRecord } from '../gen/receipts.js';
import { sceneTriggers, applyMeeting, SCENE_LENGTH, ROOM_START } from '../gen/scenes.js';
import { hasApiKey, summarizeUsage, generate } from '../gen/claude.js';
import { DESKS } from '../gen/desks.js';
import { loreFacts } from '../lore.js';
import { leagueTeams, teamMentions } from '../gen/teams.js';
import { playoffInputs, simulatePlayoffs } from '../gen/playoffs.js';
import { rivalryReport, rivalsOf } from '../gen/rivalry.js';
import { keyPlayerVoices } from '../gen/voices.js';

export function createService({ getConfig, storeRoot, demo = null, onStatus = () => {}, onReady = () => {} }) {
  const status = { running: false, message: 'Idle', lastError: null };
  const emit = (message) => { status.message = message; onStatus({ ...status }); };
  const rootDir = () => (typeof storeRoot === 'function' ? storeRoot() : storeRoot);
  const dataDir = () => getConfig().dataDir ?? path.join(rootDir(), 'league');
  const editionsDir = () => path.join(rootDir(), 'editions');

  let queued = false, recheck = false;
  // Runs one pipeline step at a time and reports progress to the window.
  async function job(fn) {
    if (status.running) throw new Error('The Box Score is already working on an edition.');
    status.running = true; status.lastError = null;
    try { return await fn(); }
    catch (err) { status.lastError = err.message; throw err; }
    finally {
      status.running = false;
      emit(status.lastError ? `Couldn't finish: ${status.lastError}` : status.message);
      if (queued) { queued = false; run().catch(() => {}); }
      else if (recheck) { recheck = false; syncIfChanged().catch(() => {}); }
    }
  }

  function listEditionNumbers() {
    try { return fs.readdirSync(editionsDir()).filter((n) => /^edition-\d+\.json$/.test(n)).map((n) => Number(n.match(/\d+/)[0])).sort((a, b) => a - b); }
    catch { return []; }
  }
  const editionFile = (n) => path.join(editionsDir(), `edition-${String(n).padStart(3, '0')}.json`);
  function readEdition(n) {
    try { return JSON.parse(fs.readFileSync(editionFile(n), 'utf8')); } catch { return null; }
  }
  // The owner's storyline edits, kept beside the editions (PressBox's ledger).
  const storyEditsFile = () => path.join(dataDir(), 'storyline-edits.json');
  const readStoryEdits = () => { try { return JSON.parse(fs.readFileSync(storyEditsFile(), 'utf8')); } catch { return {}; } };
  async function editStoryline(id, patch = {}) {
    if (demo) throw new Error('Storylines are kept per league. Point Settings at your exports.');
    const n = listEditionNumbers().at(-1);
    const latest = n ? readEdition(n) : null;
    if (!(latest?.edition?.storylines ?? []).some((x) => x.id === id) && !readCarried().some((x) => x.id === id)) throw new Error('That storyline is no longer in the record.');
    const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
    const all = readStoryEdits();
    const prev = all[id] ?? {};
    const e = { ...prev };
    for (const [k, max] of [['title', 120], ['summary', 600], ['next', 300]]) { const v = clean(patch[k], max); if (v) e[k] = v; }
    if (patch.close) Object.assign(e, { close: true, ending: clean(patch.ending, 400) });
    all[id] = e;
    fs.mkdirSync(dataDir(), { recursive: true });
    fs.writeFileSync(storyEditsFile(), JSON.stringify(all, null, 2));
    writeEdition({ ...latest, edition: { ...latest.edition, storylines: applyStoryEdits(latest.edition.storylines, { [id]: e }) } });
    return { ok: true };
  }

  // What one call's usage adds to an edition's (the Budget report reads it).
  function mergeUsage(prev0, extra) {
    const prev = prev0 ?? { calls: 0, cost: 0, uncached: 0, saved: 0, byDesk: {} };
    const merged = { calls: (prev.calls ?? 0) + extra.calls, cost: (prev.cost ?? 0) + extra.cost, uncached: (prev.uncached ?? 0) + extra.uncached,
      saved: (prev.saved ?? 0) + extra.saved, byDesk: { ...(prev.byDesk ?? {}) } };
    for (const [k, d] of Object.entries(extra.byDesk)) {
      const o = merged.byDesk[k];
      merged.byDesk[k] = o ? Object.fromEntries(Object.keys(d).map((f) => [f, (o[f] ?? 0) + d[f]])) : d;
    }
    return merged;
  }

  // ---- The Press Room (PressBox's presser / pregame / sitdown / mailbag) ----
  // The owner plays Ryan Friend: the questions are written (one call), he
  // answers in his own words, the media grades it (one call; the mailbag has
  // none) and it goes on the record. The next paper quotes him from it.
  const PRESS_KINDS = ['postgame', 'pregame', 'sitdown', 'mailbag'];
  const recordFile = () => path.join(dataDir(), 'press-record.json');
  const readRecord = () => { try { return JSON.parse(fs.readFileSync(recordFile(), 'utf8')); } catch { return []; } };
  // The sit-down comes at moments of the season, once each (PressBox's sitdownMoment).
  const SITDOWN_MOMENTS = [['debut', 'The start of his career', 0, 12], ['quarter', 'A quarter of the way in', 18, 28], ['midseason', 'Midseason', 38, 48], ['stretch', 'The stretch run', 62, 72], ['end', 'The end of the regular season', 78, 82]];
  function pressInfo(n, edition, gp) {
    const recent = [n - 1, n - 2].map((k) => readEdition(k)?.edition?.press?.mailbag?.answers).filter(Boolean);
    const used = new Set(listEditionNumbers().map((k) => readEdition(k)?.edition?.press?.sitdown?.moment).filter(Boolean));
    const m = SITDOWN_MOMENTS.find(([key, , from, to]) => gp >= from && gp <= to && !used.has(key));
    return { mailbagDue: !recent.length, sitdownMoment: edition?.press?.sitdown ? null : m ? { key: m[0], label: m[1] } : null };
  }
  async function press(number, kind, { setup = false, answers = null, skip = false } = {}) {
    if (demo) throw new Error('The press room works on your own editions. Choose your export folder in Settings.');
    if (!PRESS_KINDS.includes(kind)) throw new Error('Unknown press conference.');
    const n = Number(number ?? listEditionNumbers().at(-1));
    const x = readEdition(n);
    if (!x?.edition) throw new Error('That edition no longer exists.');
    const cfg = getConfig();
    const pressOf = () => (x.edition.press ??= {});
    const save = () => writeEdition(x);
    if (setup) {
      if (n !== listEditionNumbers().at(-1)) throw new Error('The press room opens for the latest paper only.');
      if (!hasApiKey()) throw new Error('Add your Anthropic API key in Settings to open the press room.');
      const have = x.edition.press?.[kind];
      if (have && !have.answers && !have.skipped) return { press: x.edition.press };
      return job(async () => {
        emit(kind === 'mailbag' ? 'Opening the mailbag…' : 'Writing the questions…');
        const a = await openArchive(dataDir());
        try {
          const season = a.one('SELECT season FROM syncs ORDER BY id DESC LIMIT 1')?.season;
          const team = cfg.team ?? 'CHA';
          const [from, through] = x.dateRange ?? x.edition.dateRange ?? [];
          const games = a.seasonGames(season).filter((g) => (g.away.abbr === team || g.home.abbr === team) && g.date >= from && g.date <= through);
          const players = (await latestSnapshot(dataDir()).catch(() => null))?.players ?? [];
          const lore = await readLore(dataDir()).catch(() => null);
          const ryanWords = [...pressWords(readEdition(n - 1)?.edition?.press), ...pressWords(x.edition.press)];
          const gp = a.seasonGames(season).filter((g) => (g.away.abbr === team || g.home.abbr === team) && g.date <= through).length;
          const r = await pressDesk({ archive: a, season, asOf: through, games, config: { ...cfg, playerVoices: readVoices() }, lore, players, kind, ryanWords });
          if (kind === 'sitdown') { const m = pressInfo(n, x.edition, gp).sitdownMoment; Object.assign(r.section, { moment: m?.key ?? 'special', momentLabel: m?.label ?? 'A sit-down' }); }
          pressOf()[kind] = r.section;
          x.usage = mergeUsage(x.usage, summarizeUsage(r.usage, cfg.pricing));
          save();
          emit(kind === 'mailbag' ? 'The mailbag is open.' : 'The questions are ready.');
          return { press: x.edition.press };
        } finally { a.close(); }
      });
    }
    const p = x.edition.press?.[kind];
    if (!p) throw new Error('There is nothing to answer yet.');
    if (skip) {
      if (kind === 'mailbag') throw new Error('Leave the mailbag for later instead.');
      Object.assign(p, { skipped: true, answers: null }); save();
      return { press: x.edition.press };
    }
    const list = Array.isArray(answers) ? answers.map((t) => String(t ?? '').trim().slice(0, 1500)) : [];
    if (!list.some(Boolean)) throw new Error(kind === 'mailbag' ? 'Answer at least one letter.' : 'Answer at least one question, or skip it.');
    p.answers = list; p.skipped = false; p.answeredAt = new Date().toISOString();
    if (kind === 'mailbag') {
      // His answers go into the lore as canon, word for word (PressBox's answerMailbag).
      const lore = await readLore(dataDir());
      const tag = `edition ${n} mailbag`;
      const canon = p.letters.map((l, i) => (list[i] ? { kind: 'On the record', season: SEASON_OF(x), source: 'mailbag', addedAt: p.answeredAt, text: `In his ${tag}, ${l.from}${l.where ? ` of ${l.where}` : ''} wrote: "${l.letter}" Ryan Friend answered, word for word: "${list[i]}"` } : null)).filter(Boolean);
      await writeLore(dataDir(), { ...lore, canon: [...(lore.canon ?? []).filter((f) => !(f.source === 'mailbag' && f.text.includes(tag))), ...canon] });
    } else if (hasApiKey()) {
      return job(async () => {
        emit('The media room is grading it…');
        try {
          const g = await gradePress({ config: cfg, presser: p, answers: list });
          p.grade = g.grade;
          x.usage = mergeUsage(x.usage, summarizeUsage(g.usage, cfg.pricing));
        } catch { /* the words still go on the record */ }
        save(); onTheRecord(n, kind, p);
        emit('On the record.');
        return { press: x.edition.press };
      });
    }
    save();
    if (kind !== 'mailbag') onTheRecord(n, kind, p);
    return { press: x.edition.press };
  }
  const SEASON_OF = (x) => { const d = String(x.dateRange?.[0] ?? x.edition.dateRange?.[0] ?? ''); const y = Number(d.slice(0, 4)), m = Number(d.slice(5, 7)); if (!y) return null; const start = m >= 7 ? y : y - 1; return `${start}-${String(start + 1).slice(2)}`; };
  function onTheRecord(n, kind, p) {
    const all = readRecord().filter((r) => r.id !== `${n}-${kind}`);
    all.push({ id: `${n}-${kind}`, edition: n, kind, at: p.answeredAt, opponent: p.opponent ?? null, momentLabel: p.momentLabel ?? null, setting: p.setting ?? '',
      items: p.questions.map((q, i) => ({ reporter: q.reporter, outlet: q.outlet, question: q.question, answer: p.answers[i] ?? '' })), grade: p.grade ?? null });
    fs.mkdirSync(dataDir(), { recursive: true });
    fs.writeFileSync(recordFile(), JSON.stringify(all, null, 2));
  }
  async function pressRecord() { return demo ? [] : readRecord(); }

  // ---- The owner's photos (PressBox's photos): behind the banners, a different one each edition ----
  const PHOTO_RE = /^[\w .()-]{1,120}\.(jpe?g|png|webp)$/i;
  const photosDir = () => path.join(dataDir(), 'photos');
  function listPhotos() {
    let names = [];
    try { names = fs.readdirSync(photosDir()).filter((n) => PHOTO_RE.test(n)); } catch { return []; }
    return names.map((name) => ({ name, at: fs.statSync(path.join(photosDir(), name)).mtimeMs })).sort((a, b) => a.at - b.at).map(({ name }) => name);
  }
  // files: [{ name, path }] (the desktop app's file picker) or [{ name, data }] (base64, the browser preview).
  function addPhotos(files = []) {
    fs.mkdirSync(photosDir(), { recursive: true });
    const room = Math.max(0, 30 - listPhotos().length), skipped = [];
    let i = 0;
    for (const f of files) {
      const ext = path.extname(String(f.name ?? f.path ?? '')).toLowerCase();
      if (!/^\.(jpe?g|png|webp)$/.test(ext)) { skipped.push(path.basename(String(f.name ?? f.path))); continue; }
      if (i >= room) { skipped.push(`${files.length - i} more (30 photos at most)`); break; }
      const base = path.basename(String(f.name ?? f.path), ext).replace(/[^\w .()-]/g, '').slice(0, 60) || 'photo';
      const dest = path.join(photosDir(), `${Date.now()}-${i}-${base}${ext}`);
      if (f.path) fs.copyFileSync(f.path, dest);
      else { const buf = Buffer.from(String(f.data ?? '').replace(/^data:[^,]*,/, ''), 'base64'); if (!buf.length || buf.length > 15e6) { skipped.push(base); continue; } fs.writeFileSync(dest, buf); }
      i++;
    }
    return { photos: listPhotos(), skipped };
  }
  function removePhoto(name) {
    if (!PHOTO_RE.test(String(name))) throw new Error('Unknown photo.');
    fs.rmSync(path.join(photosDir(), name), { force: true });
    return listPhotos();
  }
  const photoFile = (name) => (PHOTO_RE.test(String(name)) ? path.join(photosDir(), name) : null);

  // ---- Featured-team pins (PressBox's prefs.featuredPins): up to three, featured whenever they play ----
  const pinsFile = () => path.join(dataDir(), 'featured-pins.json');
  const readPins = () => { try { const v = JSON.parse(fs.readFileSync(pinsFile(), 'utf8')); return Array.isArray(v) ? v : []; } catch { return []; } };
  function setPins(list) {
    if (demo) throw new Error('Pins are kept per league. Point Settings at your exports.');
    const clean = [...new Set((Array.isArray(list) ? list : []).map((x) => String(x).toUpperCase().trim()).filter((x) => /^[A-Z]{2,4}$/.test(x)))].slice(-3);
    fs.mkdirSync(dataDir(), { recursive: true });
    fs.writeFileSync(pinsFile(), JSON.stringify(clean, null, 2));
    return clean;
  }

  // ---- The season's end (PressBox's Season tab) ----
  // season-<season>.json: { review: { piece, complete, carried, verification }, next: { storylines, opened }, awards: { national, team } }.
  const seasonFile = (y) => path.join(dataDir(), `season-${String(y).replace(/[^0-9-]/g, '')}.json`);
  const readSeason = (y) => { try { return JSON.parse(fs.readFileSync(seasonFile(y), 'utf8')); } catch { return {}; } };
  const writeSeason = (y, v) => { fs.mkdirSync(dataDir(), { recursive: true }); fs.writeFileSync(seasonFile(y), JSON.stringify(v, null, 2)); };
  const carriedFile = () => path.join(dataDir(), 'carried-storylines.json');
  const readCarried = () => { try { return JSON.parse(fs.readFileSync(carriedFile(), 'utf8')); } catch { return []; } };
  const writeCarried = (v) => { fs.mkdirSync(dataDir(), { recursive: true }); fs.writeFileSync(carriedFile(), JSON.stringify(v, null, 2)); };
  async function buildSeasonReport(a, season) {
    const cfg = getConfig();
    const team = cfg.team ?? 'CHA';
    const cur = a.one('SELECT season FROM syncs ORDER BY id DESC LIMIT 1')?.season;
    const y = season ?? cur;
    if (!y) throw new Error('Sync your exports first.');
    const players = (await latestSnapshot(dataDir()).catch(() => null))?.players ?? [];
    const positions = new Map(players.filter((p) => p.position).map((p) => [p.name, p.position]));
    const eds = listEditionNumbers().map((k) => ({ k, x: readEdition(k) })).filter((e) => e.x?.edition && SEASON_OF(e.x) === y);
    const last = eds.at(-1)?.x?.edition;
    const rc = y === cur ? await receipts().catch(() => ({ cast: [] })) : { cast: [] };
    const report = seasonReport(a, y, team, {
      focus: cfg.focusPlayer ?? 'Ryan Friend', positions, conference: (t) => CONFERENCE[t] ?? 'League',
      awards: gameAwards(a, y, team, { positions }), storylines: last?.storylines ?? [],
      cast: rc.cast.map((c) => ({ name: c.name, right: c.right, wrong: c.wrong, open: c.open })),
      ryanWords: eds.flatMap(({ x }) => pressWords(x.edition.press)).slice(-20), rookieYear: Number(String(y).slice(0, 4)),
    });
    return { report, cfg, cur };
  }
  async function seasonReview(season = null, { write = false, note = '' } = {}) {
    if (demo) throw new Error('The season in review is built from your league archive. Point Settings at your exports.');
    const a = await openArchive(dataDir());
    let report, cfg;
    try { ({ report, cfg } = await buildSeasonReport(a, season)); } finally { a.close(); }
    const stored = readSeason(report.season);
    if (write) {
      if (!hasApiKey()) throw new Error('Add your Anthropic API key in Settings to write the season in review.');
      await job(async () => {
        emit(`Writing the ${report.season} season in review…`);
        const lore = await readLore(dataDir()).catch(() => null);
        const b = await openArchive(dataDir());
        let out;
        try { out = await seasonDesk({ archive: b, kind: 'review', report, config: cfg, lore, note }); } finally { b.close(); }
        const s2 = readSeason(report.season);
        writeSeason(report.season, { ...s2, review: { piece: out.section, complete: report.complete, carried: [], verification: out.verification, writtenAt: new Date().toISOString(), usage: summarizeUsage(out.usage, cfg.pricing) } });
        emit('The season in review is written.');
      });
      return seasonReview(report.season);
    }
    const carried = readCarried();
    return { ...report, written: stored.review ?? null, next: stored.next ?? null, nextSeason: nextSeasonOf(report.season),
      pbAwards: { ...report.pbAwards, stored: stored.awards ?? null }, carriedStories: carried.filter((x) => x.carriedFrom === report.season),
      canPropose: report.complete, hasApiKey: hasApiKey() };
  }
  async function seasonAwards(season, { vote = false, picks = null } = {}) {
    if (demo) throw new Error("The paper's awards come from your own league.");
    const a = await openArchive(dataDir());
    let report, cfg;
    try { ({ report, cfg } = await buildSeasonReport(a, season)); } finally { a.close(); }
    const y = report.season;
    if (vote) {
      if (!hasApiKey()) throw new Error('Add your Anthropic API key in Settings to run the vote.');
      await job(async () => {
        emit('The panel is voting…');
        const b = await openArchive(dataDir());
        let out;
        try { out = await seasonDesk({ archive: b, kind: 'vote', report, config: cfg }); } finally { b.close(); }
        const s2 = readSeason(y);
        writeSeason(y, { ...s2, awards: { ...(s2.awards ?? {}), national: { ...out.section, votedAt: new Date().toISOString(), usage: summarizeUsage(out.usage, cfg.pricing) } } });
        emit('The votes are in.');
      });
      return { voted: true };
    }
    const clean = {};
    for (const aw of report.pbAwards.teamAwards) {
      const p = picks?.[aw.id];
      if (p?.name && report.pbAwards.candidates.some((c) => c.name === p.name)) clean[aw.id] = { name: p.name, note: String(p.note ?? '').trim().slice(0, 300) };
    }
    if (!Object.keys(clean).length) throw new Error('Pick at least one winner.');
    const s2 = readSeason(y);
    const team = { picks: clean, story: s2.awards?.team?.story ?? null, savedAt: new Date().toISOString() };
    writeSeason(y, { ...s2, awards: { ...(s2.awards ?? {}), team } });
    if (hasApiKey()) await job(async () => {
      emit('Writing up the banquet…');
      const b = await openArchive(dataDir());
      let out;
      try { out = await seasonDesk({ archive: b, kind: 'banquet', report, config: cfg, picks: clean }); } finally { b.close(); }
      const s3 = readSeason(y);
      writeSeason(y, { ...s3, awards: { ...(s3.awards ?? {}), team: { ...team, story: out.section, usage: summarizeUsage(out.usage, cfg.pricing) } } });
      emit('The banquet story is written.');
    });
    return { saved: true, awards: readSeason(y).awards?.team ?? team };
  }
  async function nextSeason(season, { write = false, note = '' } = {}) {
    if (demo) throw new Error("Next season's storylines come from your own league.");
    const y = String(season);
    if (!write) return readSeason(y).next ?? null;
    if (!hasApiKey()) throw new Error('Add your Anthropic API key in Settings first.');
    const a = await openArchive(dataDir());
    let report, cfg;
    try { ({ report, cfg } = await buildSeasonReport(a, y)); } finally { a.close(); }
    report.carryForward = readSeason(y).review?.piece?.carryForward ?? [];
    await job(async () => {
      emit("Proposing next season's storylines…");
      const lore = await readLore(dataDir()).catch(() => null);
      const b = await openArchive(dataDir());
      let out;
      try { out = await seasonDesk({ archive: b, kind: 'next', report, config: cfg, lore, note }); } finally { b.close(); }
      const s2 = readSeason(y);
      writeSeason(y, { ...s2, next: { storylines: out.section.storylines, opened: [], writtenAt: new Date().toISOString(), usage: summarizeUsage(out.usage, cfg.pricing) } });
      emit("Next season's storylines are proposed.");
    });
    return readSeason(y).next;
  }
  // The owner's picks open as next season's first storylines (PressBox's carryForward / openNextSeason).
  function openStories(y, list, picks, prefix, done) {
    const idx = (Array.isArray(picks) ? picks : []).map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < list.length && !done.includes(i));
    if (!idx.length) throw new Error('Tick at least one storyline.');
    const carried = readCarried();
    const added = [];
    for (const i of idx) {
      const id = `${prefix}-${y}-${i}`;
      if (carried.some((x) => x.id === id)) continue;
      carried.push({ ...carriedStory(list[i], { id, season: nextSeasonOf(y), from: y }), proposalIndex: i });
      added.push(list[i].title);
    }
    writeCarried(carried);
    return { idx, added };
  }
  async function carryStorylines(season, picks = []) {
    if (demo) return { ok: true, demo: true };
    const y = String(season), st = readSeason(y);
    const list = st.review?.piece?.carryForward ?? [];
    if (!list.length) throw new Error('The season in review has no storylines to carry over.');
    const { idx, added } = openStories(y, list, picks, 'carry', st.review.carried ?? []);
    writeSeason(y, { ...st, review: { ...st.review, carried: [...new Set([...(st.review.carried ?? []), ...idx])] } });
    return { ok: true, added };
  }
  async function openNextSeason(season, picks = []) {
    if (demo) return { ok: true, demo: true };
    const y = String(season), st = readSeason(y);
    const list = st.next?.storylines ?? [];
    if (!list.length) throw new Error('Propose the storylines first.');
    const { idx, added } = openStories(y, list, picks, 'next', st.next.opened ?? []);
    writeSeason(y, { ...st, next: { ...st.next, opened: [...new Set([...(st.next.opened ?? []), ...idx])] } });
    return { ok: true, added };
  }

  // ---- Lore picks and the account (PressBox's lore picks / draftLoreNarrative) ----
  // One short call reads a paper for what it created worth keeping; the owner
  // ticks, edits and adds them to canon, or sets them aside.
  async function findLorePicks(number) {
    if (demo) throw new Error('Lore picks work on your own editions.');
    if (!hasApiKey()) throw new Error('Add your Anthropic API key in Settings.');
    const n = Number(number ?? listEditionNumbers().at(-1));
    const x = readEdition(n);
    if (!x?.edition) throw new Error('That edition no longer exists.');
    const cfg = getConfig();
    return job(async () => {
      emit('Reading the paper for lore…');
      const r = await lorePicksDesk({ edition: x.edition, number: n, lore: await readLore(dataDir()).catch(() => null), config: cfg });
      if (!r.items.length) throw new Error('Nothing in this paper stood out as lore.');
      const kept = (x.edition.loreCandidates?.items ?? []).filter((c) => c.status);
      x.edition.loreCandidates = { items: [...kept, ...r.items] };
      x.usage = mergeUsage(x.usage, summarizeUsage(r.usage, cfg.pricing));
      writeEdition(x);
      emit('Lore picks ready.');
      return x.edition.loreCandidates;
    });
  }
  async function settleLorePicks(number, { add = [], dismiss = [] } = {}) {
    if (demo) throw new Error('Lore picks work on your own editions.');
    const n = Number(number);
    const x = readEdition(n);
    const items = x?.edition?.loreCandidates?.items;
    if (!items) throw new Error('There are no lore picks on that paper.');
    const lore = await readLore(dataDir());
    const season = SEASON_OF(x);
    const fresh = [];
    for (const a of add) {
      const c = items[a.i];
      if (!c || c.status) continue;
      const text = String(a.text ?? c.text).trim().slice(0, 2000);
      if (!text) continue;
      fresh.push({ kind: ['Fact', 'Event', 'Person', 'Relationship', 'Storyline'].includes(a.kind) ? a.kind : c.kind, season, text, source: 'lore-pick', from: c.from ?? null, addedAt: new Date().toISOString() });
      c.status = 'added';
    }
    for (const i of dismiss) if (items[i] && !items[i].status) items[i].status = 'dismissed';
    const saved = fresh.length ? await writeLore(dataDir(), { ...lore, canon: [...(lore.canon ?? []), ...fresh] }) : lore;
    writeEdition(x);
    return { candidates: x.edition.loreCandidates, lore: saved };
  }
  // Draft the owner's account from canon and every season in the archive (one call).
  async function draftLore() {
    if (demo) throw new Error('The lore works on your own league.');
    if (!hasApiKey()) throw new Error('Add your Anthropic API key in Settings.');
    const cfg = getConfig();
    const lore = await readLore(dataDir());
    const a = await openArchive(dataDir());
    let lines, season;
    try { season = a.one('SELECT season FROM syncs ORDER BY id DESC LIMIT 1')?.season; lines = careerLines(a, cfg.team ?? 'CHA', cfg.focusPlayer ?? 'Ryan Friend'); } finally { a.close(); }
    if (!lines.length) throw new Error('Sync your exports first.');
    const usage = [];
    const out = await generate({ facts: [loreFacts(lore, season), lore.narrative?.trim() ? `THE OWNER'S CURRENT ACCOUNT\n${lore.narrative}` : '', `THE CAREER (from the archive)\n${lines.join('\n')}`].filter(Boolean),
      task: DESKS.loreNarrative.task, schema: DESKS.loreNarrative.schema(), model: cfg.models?.main, maxTokens: DESKS.loreNarrative.maxTokens, label: 'lore narrative', ctx: { usage, responseCache: false } });
    const n = listEditionNumbers().at(-1);
    const x = n ? readEdition(n) : null;
    if (x) { x.usage = mergeUsage(x.usage, summarizeUsage(usage, cfg.pricing)); writeEdition(x); }
    return { narrative: String(out?.narrative ?? '').trim() };
  }

  // ---- Receipts (PressBox's stances): every take, settled by the numbers ----
  async function receipts() {
    if (demo) return { cast: [], stances: [] };
    const nums = listEditionNumbers();
    if (!nums.length) return { cast: [], stances: [] };
    const a = await openArchive(dataDir());
    try {
      const season = a.one('SELECT season FROM syncs ORDER BY id DESC LIMIT 1')?.season;
      const teamOf = teamResolver(a, season);
      const eds = nums.map((k) => ({ k, x: readEdition(k) })).filter((e) => e.x?.edition);
      const all = settle(eds.flatMap(({ k, x }) => stancesOf(x.edition, k, (x.dateRange ?? x.edition.dateRange ?? [])[1] ?? '', teamOf)), a, season);
      const verdicts = eds.flatMap(({ x }) => ['rebuttal', 'nightShift'].map((src) => x.edition.shows?.[src]?.userVerdict).filter(Boolean));
      return { cast: castRecord(all, verdicts), stances: all };
    } finally { a.close(); }
  }
  // "Who actually won?" on a debate show: the owner's call, on the cast's record now.
  async function setVerdict(number, show, name) {
    if (demo) throw new Error('Verdicts are kept per league.');
    if (!['rebuttal', 'nightShift'].includes(show)) throw new Error('Unknown show.');
    const x = readEdition(Number(number));
    const sh = x?.edition?.shows?.[show];
    if (!sh) throw new Error('That episode is not in this paper.');
    const cast = String(sh.cast ?? '').split(',').map((c) => c.trim()).filter(Boolean);
    if (name && !cast.includes(name)) throw new Error('That is not one of the cast.');
    sh.userVerdict = name || null;
    writeEdition(x);
    return { ok: true, verdict: sh.userVerdict };
  }

  // ---- The Locker Room (PressBox's scenes and team meeting) ----
  const scenesFile = () => path.join(dataDir(), 'scenes.json');
  const roomFile = () => path.join(dataDir(), 'room.json');
  const readScenes = () => { try { const x = JSON.parse(fs.readFileSync(scenesFile(), 'utf8')); return { stories: x.stories ?? [], checked: x.checked ?? [] }; } catch { return { stories: [], checked: [] }; } };
  const writeScenes = (x) => { fs.mkdirSync(dataDir(), { recursive: true }); fs.writeFileSync(scenesFile(), JSON.stringify(x, null, 2)); };
  const readRoom = () => { try { return JSON.parse(fs.readFileSync(roomFile(), 'utf8')); } catch { return { temperature: ROOM_START, players: {}, history: [] }; } };
  // The archive and the edition's games, for a desk call on the latest paper.
  async function onEdition(n, x, fn) {
    const cfg = getConfig();
    const a = await openArchive(dataDir());
    try {
      const season = a.one('SELECT season FROM syncs ORDER BY id DESC LIMIT 1')?.season;
      const team = cfg.team ?? 'CHA';
      const [from, through] = x.dateRange ?? x.edition.dateRange ?? [];
      const games = a.seasonGames(season).filter((g) => (g.away.abbr === team || g.home.abbr === team) && g.date >= from && g.date <= through);
      const players = (await latestSnapshot(dataDir()).catch(() => null))?.players ?? [];
      const lore = await readLore(dataDir()).catch(() => null);
      const ryanWords = [...pressWords(readEdition(n - 1)?.edition?.press), ...pressWords(x.edition.press)];
      return await fn({ a, season, team, from, through, games, players, lore, ryanWords, config: { ...cfg, playerVoices: readVoices() } });
    } finally { a.close(); }
  }
  const latestOnly = (n) => {
    if (demo) throw new Error('The locker room works on your own editions. Choose your export folder in Settings.');
    if (n !== listEditionNumbers().at(-1)) throw new Error('The locker room opens for the latest paper only.');
    if (!hasApiKey()) throw new Error('Add your Anthropic API key in Settings.');
  };
  async function lockerRoom(number, { storyId = null, pick = null, text = '', public: isPublic = false, ask = '' } = {}) {
    const n = Number(number ?? listEditionNumbers().at(-1));
    const x = readEdition(n);
    if (!x?.edition) throw new Error('That edition no longer exists.');
    const sc = readScenes();
    const cfg = getConfig();
    if (storyId) {
      const story = sc.stories.find((s) => s.id === storyId);
      const c = story?.chapters.at(-1);
      if (!c) throw new Error('That story is no longer open.');
      if (ask?.trim()) {
        latestOnly(n);
        if ((c.asks ?? []).length >= 3) throw new Error('Time to decide.');
        return job(async () => {
          const r = await onEdition(n, x, (ctx) => lockerDesk({ archive: ctx.a, season: ctx.season, asOf: ctx.through, games: ctx.games, config: ctx.config, lore: ctx.lore, players: ctx.players, ryanWords: ctx.ryanWords, kind: 'ask', story, question: ask.trim().slice(0, 400) }));
          (c.asks ??= []).push({ q: ask.trim().slice(0, 400), who: r.section.who, a: r.section.a });
          writeScenes(sc);
          x.usage = mergeUsage(x.usage, summarizeUsage(r.usage, cfg.pricing)); writeEdition(x);
          return { story };
        });
      }
      if (c.answer) throw new Error('You already decided this one.');
      const t = String(text ?? '').trim().slice(0, 400);
      if (!t && (pick == null || !c.choices?.[pick])) throw new Error('Pick a choice or type your answer.');
      c.answer = t ? { text: t, public: !!isPublic, edition: n } : { pick: Number(pick), public: c.choices[pick].public === 'yes', edition: n };
      writeScenes(sc);
      return { story };
    }
    // Check the locker room: the next chapters, and maybe a new story.
    latestOnly(n);
    if (sc.checked.includes(n)) return { stories: sc.stories, checked: true };
    return job(async () => {
      emit('Walking through the locker room…');
      await onEdition(n, x, async (ctx) => {
        const open = sc.stories.filter((s) => s.status === 'open' && s.chapters.at(-1).answer && s.chapters.at(-1).edition < n);
        const used = new Set(sc.stories.map((s) => s.key));
        const starters = sceneTriggers(ctx.a, ctx.season, ctx.team, ctx.through, { players: ctx.players, focus: cfg.focusPlayer ?? 'Ryan Friend', fromDate: ctx.from, rivals: rivalsOf(ctx.team), editionNumber: n }).filter((t) => !used.has(t.key)).slice(0, 5);
        const canStart = sc.stories.filter((s) => s.status === 'open').length < 3 && starters.length > 0;
        if (open.length || canStart) {
          const r = await lockerDesk({ archive: ctx.a, season: ctx.season, asOf: ctx.through, games: ctx.games, config: ctx.config, lore: ctx.lore, players: ctx.players, ryanWords: ctx.ryanWords, kind: 'check', open, starters, canStart });
          const sec = r.section ?? {};
          const choices = (l) => (l ?? []).filter((o) => o?.label?.trim() && o?.text?.trim()).slice(0, 4);
          open.forEach((story, i) => {
            const ch = sec.chapters?.[i];
            if (!ch?.scene?.trim()) return;
            const last = story.chapters.length + 1 >= SCENE_LENGTH[story.kind];
            story.chapters.push({ n: story.chapters.length + 1, edition: n, heading: ch.heading, scene: ch.scene, choices: last ? [] : choices(ch.choices), asks: [], answer: null });
            if (last || !choices(ch.choices).length) Object.assign(story, { status: 'closed', ending: ch.ending || null, closedEdition: n });
          });
          const ns = sec.newStory;
          const t = canStart && ns?.start === 'yes' ? starters[(Number(ns.starter) || 1) - 1] ?? starters[0] : null;
          if (t && ns.scene?.trim() && choices(ns.choices).length) {
            sc.stories.push({ id: `s${n}-${sc.stories.length + 1}`, key: t.key, season: ctx.season, status: 'open', kind: t.kind, type: t.type, why: t.why, title: ns.title, players: t.players, openedEdition: n,
              chapters: [{ n: 1, edition: n, heading: ns.heading, scene: ns.scene, choices: choices(ns.choices), asks: [], answer: null }] });
          }
          x.usage = mergeUsage(x.usage, summarizeUsage(r.usage, cfg.pricing)); writeEdition(x);
        }
        sc.checked.push(n);
        writeScenes(sc);
      });
      emit('The locker room is checked.');
      return { stories: sc.stories };
    });
  }
  // The players-only meeting: three teammates speak up (one call); Ryan answers;
  // how they took it moves their confidence and the room (one call).
  async function teamMeeting(number, { answers = null } = {}) {
    const n = Number(number ?? listEditionNumbers().at(-1));
    const x = readEdition(n);
    if (!x?.edition) throw new Error('That edition no longer exists.');
    latestOnly(n);
    const cfg = getConfig();
    const m = x.edition.teamMeeting;
    if (!answers) {
      if (m) return { meeting: m };
      return job(async () => {
        emit('The team is filing in…');
        const r = await onEdition(n, x, (ctx) => lockerDesk({ archive: ctx.a, season: ctx.season, asOf: ctx.through, games: ctx.games, config: ctx.config, lore: ctx.lore, players: ctx.players, ryanWords: ctx.ryanWords, kind: 'meeting' }));
        const points = (r.section?.points ?? []).map((p) => ({ ...p, options: (p.options ?? []).filter((o) => o?.text?.trim()) })).filter((p) => p.said?.trim());
        if (!points.length) throw new Error('Nobody spoke up. Try again.');
        x.edition.teamMeeting = { setting: r.section.setting ?? '', mood: r.section.mood ?? 'steady', points, answers: null };
        x.usage = mergeUsage(x.usage, summarizeUsage(r.usage, cfg.pricing)); writeEdition(x);
        return { meeting: x.edition.teamMeeting };
      });
    }
    if (!m || m.answers) throw new Error('There is no meeting waiting on you.');
    const list = m.points.map((_, i) => String(answers[i] ?? '').trim().slice(0, 800));
    return job(async () => {
      emit('The meeting breaks up…');
      const transcript = m.points.map((p, i) => `${p.player} (${p.role}, on ${p.topic}): ${p.said}\nRYAN: ${list[i] || '(let it pass)'}`).join('\n\n');
      const r = await onEdition(n, x, (ctx) => lockerDesk({ archive: ctx.a, season: ctx.season, asOf: ctx.through, games: ctx.games, config: ctx.config, lore: ctx.lore, players: ctx.players, ryanWords: ctx.ryanWords, kind: 'react', transcript }));
      const { room, shift } = applyMeeting(readRoom(), r.section?.reactions, r.section?.shift);
      room.history.push({ edition: n, shift, note: r.section?.note ?? '' });
      fs.mkdirSync(dataDir(), { recursive: true });
      fs.writeFileSync(roomFile(), JSON.stringify(room, null, 2));
      Object.assign(m, { answers: list, reactions: r.section?.reactions ?? [], shift, note: r.section?.note ?? '' });
      x.usage = mergeUsage(x.usage, summarizeUsage(r.usage, cfg.pricing)); writeEdition(x);
      return { meeting: m, room };
    });
  }

  // The key players' voices, as the owner wrote them (PressBox's playerVoices).
  const voicesFile = () => path.join(dataDir(), 'player-voices.json');
  const readVoices = () => { try { return JSON.parse(fs.readFileSync(voicesFile(), 'utf8')); } catch { return {}; } };
  async function saveVoice(name, text = '') {
    if (demo) throw new Error('Voices are kept per league. Point Settings at your exports.');
    const focus = getConfig().focusPlayer ?? 'Ryan Friend';
    if (name === focus) throw new Error(`${focus} is quoted only from his own words.`);
    const all = readVoices();
    const t = String(text ?? '').trim().slice(0, 400);
    if (t) all[name] = t; else delete all[name];
    fs.mkdirSync(dataDir(), { recursive: true });
    fs.writeFileSync(voicesFile(), JSON.stringify(all, null, 2));
    return { ok: true, voices: all };
  }

  function writeEdition(payload) {
    fs.mkdirSync(editionsDir(), { recursive: true });
    fs.writeFileSync(editionFile(payload.number), JSON.stringify(payload, null, 2));
  }

  async function sync({ force = false } = {}) {
    const cfg = getConfig();
    if (demo || !cfg.exportsDir) return { status: 'no-exports-dir' };
    emit('Checking for new Sigil exports…');
    const r = await syncLeague({ exportsDir: cfg.exportsDir, dataDir: dataDir(), userTeam: cfg.team, force });
    emit(r.status === 'synced' ? `Synced through ${r.asOf}.` : 'Idle');
    return r;
  }

  // Writes the next edition if there's one worth of games yet (prepareEdition's
  // 3-4 game cadence, docs/STYLE-GUIDE.md section 0). Syncs first so a fresh
  // export isn't missed.
  async function run({ force = false } = {}) {
    if (demo) throw new Error('Demo mode uses a sample edition. Choose your export folder in Settings to write real ones.');
    const cfg = getConfig();
    if (!cfg.exportsDir) throw new Error('Choose your Sigil export folder in Settings first.');
    if (status.running) { queued = true; return { ready: false, reason: 'busy' }; }
    return job(async () => {
      const synced = await sync({ force: false });
      if (synced.status === 'conflict') throw new Error("These exports don't match the archive - wrong league?");
      const a = await openArchive(dataDir());
      try {
        const season = a.one('SELECT season FROM syncs ORDER BY id DESC LIMIT 1')?.season;
        if (!season) return { ready: false, reason: 'Nothing synced yet.' };
        const team = cfg.team ?? 'CHA';
        const asOfLast = force ? null : a.getMeta('last_edition_asof');
        emit('Checking whether there\'s an edition\'s worth of games yet…');
        const prep = prepareEdition({ archive: a, season, team, asOfLast });
        if (!prep.ready) { emit('Idle'); return { ready: false, reason: prep.reason }; }
        emit(`Writing edition ${prep.number}…`);
        const players = (await latestSnapshot(dataDir()).catch(() => null))?.players ?? [];
        const lore = await readLore(dataDir()).catch(() => null);
        const { edition, usage } = await publishEdition({ archive: a, season, games: prep.games, asOf: prep.asOf, config: { ...cfg, storyEdits: readStoryEdits(), playerVoices: readVoices(), lockerStories: readScenes().stories, carriedStories: readCarried(), featuredPins: readPins() }, number: prep.number, players, lore, previous: readEdition(prep.number - 1)?.edition ?? null, ryanWords: pressWords(readEdition(prep.number - 1)?.edition?.press) });
        edition.number = prep.number;
        edition.dateRange = prep.dateRange;
        // Lore picks come with each paper (one short call; PressBox's lorePicksFor).
        try {
          const lp = await lorePicksDesk({ edition, number: prep.number, lore, config: cfg });
          if (lp.items.length) edition.loreCandidates = { items: lp.items };
          usage.push(...lp.usage);
        } catch { /* the owner can look again from the Lore tab */ }
        writeEdition({ number: prep.number, dateRange: prep.dateRange, edition, usage: summarizeUsage(usage, cfg.pricing) });
        a.setMeta('last_edition_asof', prep.asOf);
        a.setMeta('last_edition_number', prep.number);
        await a.save();
        onReady({ title: `Edition ${prep.number} is ready`, body: `${prep.dateRange[0]} through ${prep.dateRange[1]}.`, editionNumber: prep.number });
        emit('Idle');
        return { ready: true, number: prep.number };
      } finally { a.close(); }
    });
  }

  // PressBox's rewrite(): write chosen sections of an edition again (with the
  // owner's note), keeping the rest; or redo the whole edition from the
  // archive. The paper before the rewrite is kept beside it as a backup, and
  // the rewrite's cost goes on top of what the edition already cost.
  async function rewrite(number, { sections = null, note = '', redo = false } = {}) {
    if (demo) throw new Error('Rewrites work on your own editions. Choose your export folder in Settings.');
    if (!hasApiKey()) throw new Error('Add your Anthropic API key in Settings to rewrite.');
    const n = Number(number);
    const x = readEdition(n);
    if (!x?.edition) throw new Error('That edition no longer exists.');
    const only = redo ? REWRITE_SECTIONS : (sections ?? []).filter((k) => REWRITE_SECTIONS.includes(k));
    if (!only.length) throw new Error('Pick at least one section.');
    const cfg = getConfig();
    // A redo writes everything fresh: no section may come back from the saved-reply
    // cache just because its facts didn't change.
    job(async () => {
      emit(redo ? `Redoing edition ${n}…` : `Rewriting edition ${n}…`);
      if (redo) await sync({ force: false }).catch(() => null);
      const a = await openArchive(dataDir());
      try {
        const season = a.one('SELECT season FROM syncs ORDER BY id DESC LIMIT 1')?.season;
        const team = cfg.team ?? 'CHA';
        const [from, through] = x.dateRange ?? x.edition.dateRange ?? [];
        const games = a.seasonGames(season).filter((g) => (g.away.abbr === team || g.home.abbr === team) && g.date >= from && g.date <= through);
        if (!games.length) throw new Error(`The archive has none of edition ${n}'s games.`);
        const players = (await latestSnapshot(dataDir()).catch(() => null))?.players ?? [];
        const lore = await readLore(dataDir()).catch(() => null);
        const { edition, usage } = await publishEdition({ archive: a, season, games, asOf: through, config: { ...cfg, ...(redo ? { cache: { ...cfg.cache, responses: false } } : {}), storyEdits: readStoryEdits(), playerVoices: readVoices(), lockerStories: readScenes().stories, carriedStories: readCarried(), featuredPins: readPins() }, number: n, players, lore,
          previous: readEdition(n - 1)?.edition ?? null, only, note: redo ? '' : note, existing: x.edition, ryanWords: pressWords(readEdition(n - 1)?.edition?.press) });
        edition.number = n;
        edition.dateRange = x.dateRange ?? x.edition.dateRange;
        const extra = summarizeUsage(usage.map((u) => ({ ...u, label: `rewrite:${u.label}` })), cfg.pricing);
        edition.rewrites = [...(x.edition.rewrites ?? []), { at: new Date().toISOString(), sections: redo ? ['all'] : only, note: redo ? null : note?.trim() || null, redo: !!redo, cost: extra.cost }];
        const merged = mergeUsage(x.usage, extra);
        fs.writeFileSync(editionFile(n).replace(/\.json$/, `.rewrite-${edition.rewrites.length}.bak.json`), JSON.stringify(x, null, 2));
        writeEdition({ number: n, dateRange: edition.dateRange, edition, usage: merged });
        onReady({ title: `Edition ${n} is rewritten`, body: redo ? 'The whole edition, written again.' : `Rewrote ${only.join(', ')}.`, editionNumber: n });
        emit(`Edition ${n} rewritten.`);
      } finally { a.close(); }
    }).catch(() => {});
    return { started: redo ? 'redo' : 'sections' };
  }

  // Sync only if the exports changed since the last sync; write a new edition if one's ready.
  async function syncIfChanged() {
    const cfg = getConfig();
    if (demo || !cfg.exportsDir) return false;
    if (status.running) { recheck = true; return false; }
    const r = await sync({ force: false });
    if (r.status !== 'synced') return false;
    await run().catch((err) => { status.lastError = err.message; });
    return true;
  }

  // The team's whole scheduled season (teamSchedule: result where played, upcoming
  // otherwise) plus the league's slate on the next game day, and every team's
  // card data as of the edition on screen (gen/teams.js, PressBox's team card) -
  // pure archive reads, no edition needed, so the Schedule tab works even
  // before the first one is written.
  async function buildSchedule(team, asOf = null) {
    const a = await openArchive(dataDir());
    try {
      const season = a.one('SELECT season FROM syncs ORDER BY id DESC LIMIT 1')?.season;
      if (!season) return { schedule: null, teams: null };
      const games = a.teamSchedule(season, team);
      const next = games.find((g) => !g.result);
      let teams = null;
      try { teams = leagueTeams(a, season, asOf ?? a.one('SELECT MAX(date) d FROM games WHERE season = ?', [season])?.d ?? null, team); } catch { /* the cards fall back to the edition's own data */ }
      return { schedule: { team, season, games, nextDate: next?.date ?? null, nextDaySlate: next ? a.leagueSlate(season, [next.date]) : [] }, teams };
    } finally { a.close(); }
  }

  async function getState(editionNumber) {
    if (demo) return { editions: [demo.edition.number ?? 1], current: demo.edition.number ?? 1, edition: demo.edition, schedule: demo.edition.schedule ?? null, hasExportsDir: false, hasApiKey: false, demo: true, status: { ...status } };
    const numbers = listEditionNumbers();
    const n = editionNumber ?? numbers.at(-1) ?? null;
    const found = n ? readEdition(n) : null;
    const cfg = getConfig();
    const { schedule = null, teams = null } = cfg.exportsDir ? await buildSchedule(cfg.team ?? 'CHA', found?.dateRange?.[1] ?? null) : {};
    // Who is hurt, from the latest export (the Preview's Availability).
    const snap = cfg.exportsDir ? await latestSnapshot(dataDir()).catch(() => null) : null;
    const injuries = {};
    for (const p of snap?.players ?? []) if (p.team && (p.injuries ?? []).length) (injuries[p.team] ??= []).push({ name: p.name, position: p.position ?? null, overall: p.overall ?? null, injuries: p.injuries });
    // The key players and their voices, with the owner's latest voices.
    const team = cfg.team ?? 'CHA';
    // Storylines carried into next season show from the moment they're opened (PressBox's "Next season" filter).
    if (found?.edition) { const have = new Set((found.edition.storylines ?? []).map((x) => x.id)); const more = readCarried().filter((x) => !have.has(x.id)); if (more.length) found.edition.storylines = [...(found.edition.storylines ?? []), ...applyStoryEdits(more, readStoryEdits()).map((x) => ({ ...x, upcoming: true }))]; }
    if (found?.edition && teams?.[team]?.keyPlayers) found.edition.keyPlayers = keyPlayerVoices(teams[team].keyPlayers, snap?.players ?? [], readVoices(), { focus: cfg.focusPlayer ?? 'Ryan Friend' });
    return { editions: numbers, current: n, edition: found?.edition ?? null, dateRange: found?.dateRange ?? null, schedule, teams, rivals: rivalsOf(cfg.team ?? 'CHA'),
      injuries, injuriesAsOf: snap?.asOf ?? null, featuredPins: readPins(),
      ...(() => { const sc = readScenes(); const latest = n === numbers.at(-1) && !demo; return { scenes: sc.stories, room: readRoom(), sceneDue: latest && !sc.checked.includes(n), teamMeetingDue: latest && !found?.edition?.teamMeeting }; })(),
      pressInfo: found?.edition ? pressInfo(n, found.edition, (teams?.[team]?.w ?? 0) + (teams?.[team]?.l ?? 0)) : null,
      hasExportsDir: !!cfg.exportsDir, hasApiKey: hasApiKey(), demo: false, status: { ...status } };
  }

  let watcher = null;
  // Rebuilds when the exports folder changes (a new Sigil export was written),
  // debounced so a multi-file export settles before syncing - PressBox's
  // fs.watch-and-settle pattern (src/core/service.js watch()), aimed at a
  // folder of files instead of one save file.
  function watch() {
    watcher?.close(); watcher = null;
    const cfg = getConfig();
    if (demo || !cfg.watch || !cfg.exportsDir || !fs.existsSync(cfg.exportsDir)) return;
    let timer = null;
    const settle = () => { timer = null; syncIfChanged().catch(() => {}); };
    try {
      watcher = fs.watch(cfg.exportsDir, (_e, name) => {
        if (name && !/\.(csv|json)$/i.test(String(name))) return;
        if (timer) clearTimeout(timer);
        timer = setTimeout(settle, 1500);
      });
      watcher.on('error', () => { watcher?.close(); watcher = null; });
    } catch { watcher = null; }
  }

  // PressBox's teamStory(): a team card's "In The Box Score this season" -
  // every edition's pieces that wrote about the team.
  async function teamStory(abbr) {
    const a = String(abbr ?? '');
    const editions = demo ? [{ number: demo.edition.number ?? 1, edition: demo.edition }]
      : listEditionNumbers().map((n) => ({ number: n, edition: readEdition(n)?.edition ?? null }));
    let name = null;
    for (const { edition: e } of editions) {
      name ??= Object.values(e?.standings ?? {}).flat().find((x) => x.abbr === a)?.name ?? null;
    }
    return teamMentions(editions, a, { name, nick: name ? name.split(' ').at(-1) === 'Blazers' ? 'Trail Blazers' : name.split(' ').at(-1) : null });
  }

  // PressBox's predict(): the playoff picture as of the edition on screen,
  // with any results the owner picked (gen/playoffs.js). The inputs are read
  // once per date; each pick reruns only the simulation.
  let poCache = null;
  async function predict(number, forced = {}, track = null) {
    if (demo) throw new Error('The playoff picture runs on your own league. Choose your export folder in Settings.');
    const n = number ?? listEditionNumbers().at(-1);
    const x = n ? readEdition(n) : null;
    const a = await openArchive(dataDir());
    try {
      const season = a.one('SELECT season FROM syncs ORDER BY id DESC LIMIT 1')?.season;
      if (!season) throw new Error('Sync your exports first.');
      const asOf = x?.dateRange?.[1] ?? a.one('SELECT MAX(date) d FROM games WHERE season = ?', [season])?.d ?? null;
      if (poCache?.key !== `${season}|${asOf}`) poCache = { key: `${season}|${asOf}`, inputs: playoffInputs(a, season, asOf) };
    } finally { a.close(); }
    const clean = Object.fromEntries(Object.entries(forced ?? {}).filter(([, v]) => v === 'home' || v === 'away'));
    return simulatePlayoffs(poCache.inputs, { forced: clean, track });
  }

  // PressBox's rivalry(): a rival's page, as of the edition on screen, with
  // the next meeting's win chance and what it does to the playoff odds.
  async function rivalry(opponent, number = null) {
    if (demo) throw new Error('Rivalry pages are built from your league archive. Choose your export folder in Settings.');
    const team = getConfig().team ?? 'CHA';
    const n = number ?? listEditionNumbers().at(-1);
    const x = n ? readEdition(n) : null;
    const a = await openArchive(dataDir());
    let r;
    try {
      const season = a.one('SELECT season FROM syncs ORDER BY id DESC LIMIT 1')?.season;
      if (!season) throw new Error('Sync your exports first.');
      r = rivalryReport(a, team, String(opponent), { season, asOf: x?.dateRange?.[1] ?? null });
    } finally { a.close(); }
    const next = r.upcoming[0];
    if (next) {
      try {
        const p = await predict(n, {}, { team, keys: [next.key] });
        const g = p.tracked?.[0];
        if (g) Object.assign(next, { winProb: g.winProb, ifWin: g.ifWin, ifLose: g.ifLose });
      } catch { /* the page still shows the series */ }
    }
    return r;
  }

  // PressBox's frontPages()/pageSummary(): the archive of front pages, one
  // card per edition, newest first.
  async function frontPages() {
    const team = getConfig().team ?? 'CHA';
    if (demo) return [{ number: demo.edition.number ?? 1, ...pageSummary(demo.edition, demo.edition.dateRange, team) }];
    const out = [];
    for (const n of listEditionNumbers().slice().reverse()) {
      const x = readEdition(n);
      if (x?.edition) out.push({ number: n, ...pageSummary(x.edition, x.dateRange, team) });
    }
    return out;
  }
  function pageSummary(e, dateRange, team) {
    const lead = e.frontPage?.lead, m = e.frontPage?.matchup;
    const row = Object.entries(e.standings ?? {}).flatMap(([conf, list]) => list.map((t, i) => ({ ...t, conference: conf, seed: i + 1 }))).find((t) => t.abbr === team);
    const us = m ? (m.home.abbr === team ? m.home : m.away.abbr === team ? m.away : null) : null;
    const them = us ? (us === m.home ? m.away : m.home) : null;
    return {
      dateRange: dateRange ?? e.dateRange ?? null, kicker: lead?.kicker ?? null,
      headline: lead?.headline ?? null, dek: lead?.dek ?? null, byline: lead?.byline ?? null,
      record: row ? { w: row.w, l: row.l } : null, seed: row?.seed ?? null, conference: row?.conference ?? null,
      rank: (e.fairbanks30?.teams ?? []).find((t) => t.abbr === team)?.rank ?? null,
      score: us ? { opponent: them.abbr, us: us.pts, them: them.pts, overtimes: m.overtimes ?? 0 } : null,
    };
  }

  // What the writing has cost, edition by edition (Settings > Budget, PressBox-style).
  async function usageReport(limit = 12) {
    if (demo) return { editions: [] };
    const numbers = listEditionNumbers().slice(-limit);
    return { editions: numbers.map((n) => { const u = readEdition(n)?.usage; return { number: n, cost: u?.cost ?? null, calls: u?.calls ?? null, saved: u?.saved ?? 0, byDesk: u?.byDesk ?? null }; }) };
  }

  // The paper's lore (PressBox's getLore/saveLore): data/lore.json, or the seed
  // (seeds/hornets.lore.json) until the owner saves his own. Every desk reads it.
  async function getLore() {
    const lore = await readLore(dataDir());
    return demo ? { ...lore, demo: true } : lore;
  }
  async function saveLore(input) {
    if (demo) throw new Error('Demo mode: choose your export folder in Settings to edit your own lore.');
    return writeLore(dataDir(), input);
  }

  return { sync, run, syncIfChanged, getState, watch, usageReport, teamStory, frontPages, rewrite, predict, rivalry, editStoryline, saveVoice, press, pressRecord, lockerRoom, teamMeeting, receipts, setVerdict, findLorePicks, settleLorePicks, draftLore, seasonReview, seasonAwards, nextSeason, carryStorylines, openNextSeason, setPins, listPhotos, addPhotos, removePhoto, photoFile, getLore, saveLore, status: () => ({ ...status }) };
}
