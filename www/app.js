// Renders the current edition using PressBox's actual component classes
// (.panel, .hed/.dek/.byline/.story, .leader, .mvline, .feed, .chip, .sg)
// ported from CFB-project-pressbox-latest/web/index.html, not an
// approximation of them. The edition itself comes from, in order: the
// desktop app (window.boxscore, electron/preload.cjs), the dev server
// (/api/state, src/server.js), or - if neither is reachable, e.g. this page
// opened directly as a file - the bundled sample, window.EDITION
// (content/edition-001.js), clearly marked as a demo.
(function () {
  let E = null;
  let SCHED = null;
  let TEAMS = null; // every team's card data (src/gen/teams.js via getState)
  let isDemo = true;
  let HAS_KEY = false, LATEST = null; // an API key is set; the newest edition's number
  const $ = (sel) => document.querySelector(sel);
  const el = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; };
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // PressBox's heat(): five bars, n lit (web/index.html).
  const heat = (n) => `<span class="heat" aria-label="Heat ${n} of 5">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;

  // Real team colors for the .chip badge (background, text) - keyed by the
  // abbreviations CONFERENCE uses in src/ingest/sigil.js.
  const TEAM_COLORS = {
    ATL: ['#E03A3E', '#FFFFFF'], BOS: ['#007A33', '#FFFFFF'], BKN: ['#000000', '#FFFFFF'],
    CHA: ['#1D1160', '#00788C'], CHI: ['#CE1141', '#FFFFFF'], CLE: ['#860038', '#FDBB30'],
    DET: ['#C8102E', '#1D42BA'], IND: ['#002D62', '#FDBB30'], MIA: ['#98002E', '#F9A01B'],
    MIL: ['#00471B', '#EEE1C6'], NY: ['#006BB6', '#F58426'], ORL: ['#0077C0', '#C4CED4'],
    PHI: ['#006BB6', '#ED174C'], TOR: ['#CE1141', '#FFFFFF'], WAS: ['#002B5C', '#E31837'],
    DAL: ['#00538C', '#FFFFFF'], DEN: ['#0E2240', '#FEC524'], GS: ['#1D428A', '#FFC72C'],
    HOU: ['#CE1141', '#FFFFFF'], LAC: ['#C8102E', '#1D428A'], LAL: ['#552583', '#FDB927'],
    MEM: ['#5D76A9', '#12173F'], MIN: ['#0C2340', '#78BE20'], NO: ['#0C2340', '#B4975A'],
    OKC: ['#007AC1', '#EF3B24'], PHX: ['#1D1160', '#E56020'], POR: ['#E03A3E', '#FFFFFF'],
    SAC: ['#5A2D81', '#63727A'], SA: ['#C4CED4', '#000000'], UTA: ['#002B5C', '#F9A01B'],
  };
  const TEAM = 'CHA'; // PressBox's US(): the owner's team
  function teamChip(abbrev, size = '') {
    const [bg, fg] = TEAM_COLORS[abbrev] ?? [];
    const style = bg ? ` style="--c1:${bg};--c2:${fg}"` : '';
    return `<span class="chip ${size}"${style} data-team="${abbrev}">${abbrev}</span>`;
  }

  // The paper's named staff (src/gen/desks.js task text) - a fixed color per
  // person so the same face reads the same way everywhere (feed avatars, show
  // tiles, the writer rail). Anyone else speaking (players, coaches, callers,
  // invented guests) falls back to a neutral initials avatar.
  const WRITERS = {
    'Priya Sandoval': ['PS', '#00b2a9'], 'Theo Whitfield': ['TW', '#5b8def'], 'Dorian Fairbanks': ['DF', '#f2a93b'],
    'Nadia Brightwater': ['NB', '#c76bf2'], 'Dana Whitlock': ['DW', '#f0597a'], 'Rodney Albrecht': ['RA', '#46c972'],
    'Simone Batiste': ['SB', '#f27b50'], 'Gil Ferraro': ['GF', '#6f7ff0'], 'Terrance "T-Mab" Mabry': ['TM', '#e0c23c'],
    'Benny Okonkwo': ['BO', '#3bc7e0'], 'Lukas Sorensen': ['LS', '#d9578c'], 'Jace Rudd': ['JR', '#8bd450'],
  };
  const SHOW_CAST = {
    'The Rebuttal': ['Dana Whitlock', 'Rodney Albrecht', 'Simone Batiste', 'Nadia Brightwater'],
    'The Night Shift': ['Gil Ferraro', 'Terrance "T-Mab" Mabry', 'Benny Okonkwo', 'Lukas Sorensen'],
    'The Ten-Day': ['Jace Rudd'],
    "Ryan's Ten-Day segment": ['Jace Rudd'],
  };
  // Dialogue (lines/qas/calls) is free-text from the model or the demo, so a
  // speaker isn't always credited by full name (e.g. "Dana" instead of "Dana
  // Whitlock") - index every name part, not just the full string, so the
  // right person still gets their color.
  const WRITER_TOKENS = (() => {
    const map = {};
    for (const [full, data] of Object.entries(WRITERS)) {
      const clean = full.replace(/["']/g, '');
      map[clean.toLowerCase()] = data;
      for (const tok of clean.split(/\s+/)) if (tok.length > 1) map[tok.toLowerCase()] ??= data;
    }
    return map;
  })();
  function avatarFor(name) {
    const key = String(name ?? '').trim();
    const hit = WRITER_TOKENS[key.toLowerCase().replace(/["']/g, '')];
    if (hit) return { initials: hit[0], color: hit[1] };
    const initials = key.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
    return { initials: initials || '??', color: null };
  }
  function avatarEl(name, cls = 'avatar') {
    const { initials, color } = avatarFor(name);
    const d = el('div', cls, initials);
    if (color) { d.style.setProperty('--av1', color); d.style.setProperty('--av-fg', '#07090d'); }
    return d;
  }

  // window.boxscore: electron/preload.cjs. /api/state: src/server.js (dev mode,
  // `npm start`). Neither reachable (a plain file:// open, no server): null.
  async function loadState(editionNumber) {
    if (window.boxscore) return window.boxscore.getState(editionNumber);
    try {
      const q = editionNumber ? `?edition=${editionNumber}` : '';
      const res = await fetch('/api/state' + q);
      if (res.ok) return await res.json();
    } catch { /* no dev server either - fall back to the bundled demo */ }
    return null;
  }

  function renderStory(s, wrapCls) {
    const art = el('div', 'panel' + (wrapCls ? ' ' + wrapCls : ''));
    art.appendChild(el('div', 'kicker', s.kicker));
    art.appendChild(el('h1', 'hed', s.headline));
    if (s.dek) art.appendChild(el('p', 'dek', s.dek));
    art.appendChild(el('div', 'byline', 'By ' + s.byline));
    const story = el('div', 'story');
    for (const p of s.body) story.appendChild(el('p', null, p));
    art.appendChild(story);
    return art;
  }

  // Evergreen explainer (docs/STYLE-GUIDE.md section 0) - the same for every
  // edition, so it's not part of the generated edition data.
  const CADENCE_NOTE = 'An edition runs every 3-4 Hornets games played, not a calendar week; the first one covers every game so far (docs/STYLE-GUIDE.md section 0).';

  // ---------- Home: PressBox's RENDER.home (web/index.html) ----------
  // Left rail programCard/nextCard/recordWatchCard/top25Card, the hero
  // (scorelineBand + the front page) and its flow, right rail headlines/
  // storylines/standingsCard, then leaderCards. Every number is the archive's.

  // NBA nicknames, so a team reads the way PressBox's school does: the city as
  // the name and the nickname under it (scorelineBand's sl-name / sl-sub).
  const NICK = {
    ATL: 'Hawks', BOS: 'Celtics', BKN: 'Nets', CHA: 'Hornets', CHI: 'Bulls', CLE: 'Cavaliers', DET: 'Pistons', IND: 'Pacers',
    MIA: 'Heat', MIL: 'Bucks', NY: 'Knicks', ORL: 'Magic', PHI: '76ers', TOR: 'Raptors', WAS: 'Wizards', DAL: 'Mavericks',
    DEN: 'Nuggets', GS: 'Warriors', HOU: 'Rockets', LAC: 'Clippers', LAL: 'Lakers', MEM: 'Grizzlies', MIN: 'Timberwolves',
    NO: 'Pelicans', OKC: 'Thunder', PHX: 'Suns', POR: 'Trail Blazers', SAC: 'Kings', SA: 'Spurs', UTA: 'Jazz',
  };
  const nick = (abbr) => NICK[abbr] ?? abbr;
  // PressBox's data-player: a name opens that player's card, when the edition has one.
  const pdata = (name) => (E?.playerCards?.[name] ? ` data-player="${esc(name)}"` : '');
  const city = (abbr, name) => (name && NICK[abbr] && name.endsWith(' ' + NICK[abbr]) ? name.slice(0, -NICK[abbr].length - 1) : name ?? abbr);
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const shortDate = (d) => { if (!d) return ''; const [, m, day] = String(d).split('-'); return `${MONTHS[Number(m) - 1]} ${Number(day)}`; };
  // PressBox's rk(): a team's rank in small type before its name. Its AP rank
  // is the Fairbanks 30's here.
  const f30Rank = (abbr) => (E.fairbanks30?.teams ?? []).find((t) => t.abbr === abbr)?.rank ?? null;
  const rk = (r) => (r ? `<span class="rk">${r}</span>` : '');
  const standingRow = (abbr) => Object.values(E.standings ?? {}).flat().find((x) => x.abbr === abbr) ?? null;
  const myConference = () => Object.entries(E.standings ?? {}).find(([, list]) => list.some((x) => x.abbr === TEAM)) ?? null;
  const confName = (c) => (c === 'East' ? 'Eastern Conference' : c === 'West' ? 'Western Conference' : c);
  const gb = (x) => (x.gb === 0 ? '–' : x.gb.toFixed(1));

  // The lead story's game (src/pipeline.js matchupContext) and its date, from the schedule.
  function heroGame() {
    const m = E.frontPage?.matchup;
    if (!m) return null;
    const g = (E.schedule?.games ?? []).find((x) => x.away === m.away.abbr && x.home === m.home.abbr && x.result?.awayPts === m.away.pts && x.result?.homePts === m.home.pts);
    const us = m.home.abbr === TEAM ? m.home : m.away.abbr === TEAM ? m.away : m.home;
    return { m, us, them: us === m.home ? m.away : m.home, date: g?.date ?? null };
  }

  // PressBox's scorelineBand(): our team on the left, theirs on the right.
  function scorelineBand(h, extra) {
    const t = (x, right) => `<div class="sl-team ${right ? 'right' : ''}" data-team="${x.abbr}">${teamChip(x.abbr, 'lg')}<div><div class="sl-name">${rk(f30Rank(x.abbr))}${esc(city(x.abbr, x.name))}</div>
      <div class="sl-sub">${esc(nick(x.abbr))}</div></div></div>`;
    const a = h.us.pts, b = h.them.pts;
    const ot = h.m.overtimes > 1 ? `${h.m.overtimes}OT` : h.m.overtimes === 1 ? 'OT' : '';
    const mid = `<div class="sl-mid"><div class="label">Final${ot ? ` · ${ot}` : ''}</div><div class="sl-score num"><span class="${a > b ? '' : 'lose'}">${a}</span><span class="${b > a ? '' : 'lose'}">${b}</span></div></div>`;
    return `<div class="hero-band"><div class="kicker">Final${h.date ? ` · ${esc(shortDate(h.date))}` : ''}${extra ? ` · <span style="color:var(--ink-2)">${esc(extra)}</span>` : ''}</div>
      <div class="scoreline">${t(h.us)}${mid}${t(h.them, true)}</div></div>`;
  }

  function heroHtml(h) {
    const f = E.frontPage?.lead;
    let body;
    if (f) {
      const paras = f.body.map((p, i) => `<p>${esc(p)}</p>${i === 1 && f.pullQuote ? `<blockquote class="pull"><p>${esc(f.pullQuote.text)}</p><cite>${esc(f.pullQuote.speaker)}</cite></blockquote>` : ''}`).join('');
      body = `<h1 class="hed">${esc(f.headline)}</h1>${f.dek ? `<p class="dek">${esc(f.dek)}</p>` : ''}<div class="byline">By ${esc(f.byline)}${isDemo ? '' : ` <button class="atl" data-add-lore="${esc(`${f.headline}. ${f.dek ?? ''}`.trim())}" data-lore-kind="Event">Add to lore</button>`}</div><div class="story">${paras}</div>`;
    } else if (h) {
      const won = h.us.pts > h.them.pts;
      body = `<h1 class="hed">${won ? `${esc(city(h.us.abbr, h.us.name))} ${h.us.pts}, ${esc(city(h.them.abbr, h.them.name))} ${h.them.pts}` : `${esc(city(h.them.abbr, h.them.name))} ${h.them.pts}, ${esc(city(h.us.abbr, h.us.name))} ${h.us.pts}`}</h1>
        <p class="dek">The story isn't written yet. Here's how the game went, straight from the box score.</p>`;
    } else {
      body = '<h1 class="hed">The season starts here.</h1><p class="dek">Once a game is played, the result, box score and coverage land on this page.</p>';
    }
    return `<div class="hero">${h ? scorelineBand(h, f?.kicker) : ''}<div class="hero-body">${body}</div></div>`;
  }

  // An article panel for the edition's other pieces (the routine game story,
  // the notebook, the column): PressBox's hero-body type in a panel.
  const articleHtml = (kicker, s) => (s ? `<div class="panel"><div class="kicker">${esc(kicker)}</div><h1 class="hed" style="margin:6px 0 10px">${esc(s.headline)}</h1>${s.dek ? `<p class="dek">${esc(s.dek)}</p>` : ''}<div class="byline">By ${esc(s.byline)}</div><div class="story">${(s.body ?? []).map((p) => `<p>${esc(p)}</p>`).join('')}</div></div>` : '');

  // PressBox's flow under the hero: line score and stars of the game in one
  // panel. Its Scoring panel has no basketball equivalent; the edition's other
  // stories take that place.
  function flowHtml(h) {
    const d = E.frontPage?.heroDetail;
    const parts = [];
    if (d) {
      const n = Math.max(d.away.quarters.length, d.home.quarters.length);
      const hdr = Array.from({ length: n }, (_, i) => `<th>${i < 4 ? i + 1 : n > 5 ? `OT${i - 3}` : 'OT'}</th>`).join('');
      const row = (sd) => { const x = d[sd]; return `<tr class="${x.abbr === TEAM ? 'me' : ''}"><td><span class="tn" data-team="${x.abbr}">${teamChip(x.abbr)}${esc(nick(x.abbr))}</span></td>${x.quarters.map((q) => `<td>${q}</td>`).join('')}<td class="b">${x.quarters.reduce((a, b) => a + b, 0)}</td></tr>`; };
      const stars = d.stars?.length ? `<div class="panel-hd">Stars of the game</div>${d.stars.map((s) => `<div class="leader"${pdata(s.name)}>${teamChip(s.team)}<div class="who"><b>${esc(s.name)}</b><span>${esc(s.team)} · ${s.pts} pts, ${s.reb} reb, ${s.ast} ast</span></div></div>`).join('')}` : '';
      parts.push(`<div class="panel"><div class="grid row2" style="gap:22px">
        <div><div class="panel-hd">Line score<span class="label">${esc(shortDate(h?.date))}</span></div><table class="t"><thead><tr><th></th>${hdr}<th>T</th></tr></thead><tbody>${row('away')}${row('home')}</tbody></table></div>
        <div>${stars}</div></div></div>`);
    }
    parts.push(articleHtml(E.frontPage?.routine?.kicker ?? 'Game story', E.frontPage?.routine), articleHtml('Notebook', E.notebook), articleHtml('Column', E.column));
    const html = parts.filter(Boolean).join('');
    return html ? `<div class="grid" style="margin-top:16px">${html}</div>` : '';
  }

  // PressBox's programCard(). Its conference record and AP rank have no NBA
  // equivalent in the data; games back and the conference place stand in.
  function programCardHtml() {
    const row = standingRow(TEAM), conf = myConference();
    const place = conf ? conf[1].findIndex((x) => x.abbr === TEAM) + 1 : null;
    return `<div class="panel"><div style="display:flex;gap:12px;align-items:center">${teamChip(TEAM, 'lg')}<div><div style="font:800 20px/1 var(--cond);text-transform:uppercase">${rk(f30Rank(TEAM))}${esc(row?.name ?? 'Charlotte Hornets')}</div><div class="muted" style="font-size:13px">${esc(conf ? confName(conf[0]) : '')}</div></div></div>
      ${row ? `<div class="grid row2" style="margin-top:14px;gap:10px">
        <div><span class="label">Record</span><div class="big-stat num">${row.w}-${row.l}</div></div>
        <div><span class="label">Games back</span><div class="big-stat num">${gb(row)}</div></div>
        <div><span class="label">${esc(conf[0])} rank</span><div class="big-stat">#${place}</div></div>
        <div><span class="label">Streak</span><div class="big-stat">${esc(row.streak || '–')}</div></div></div>` : '<p class="note" style="margin-top:12px">Standings appear once games are archived.</p>'}</div>`;
  }

  // PressBox's nextCard() (src/pipeline.js nextGameContext). Its venue line
  // carries the opponent's record; there's no betting line.
  function nextCardHtml() {
    const n = E.nextGame;
    if (!n) return '';
    const o = standingRow(n.opponent), l = n.lastMeeting;
    const last = l ? (() => { const home = l.homeAbbr === TEAM; const a = home ? l.homePts : l.awayPts, b = home ? l.awayPts : l.homePts; return `${esc(shortDate(l.date))} ${a > b ? 'W' : 'L'} ${Math.max(a, b)}-${Math.min(a, b)}`; })() : '';
    const rows = [
      n.seriesThisSeason ? `<div class="stat-row"><span class="k">This season</span><span class="v num">${n.seriesThisSeason.team}-${n.seriesThisSeason.opponent}</span></div>` : '',
      last ? `<div class="stat-row"><span class="k">Last meeting</span><span class="v num" style="font-size:16px">${last}</span></div>` : '',
    ].join('');
    return `<div class="panel"><h2 class="golink" data-go="Schedule">Up next<span class="label">${esc(shortDate(n.date))} · Schedule →</span></h2>
      <div style="display:flex;gap:12px;align-items:center">${teamChip(n.opponent, 'lg')}<div><div style="font:800 20px/1.05 var(--cond);text-transform:uppercase">${n.home ? 'vs' : 'at'} ${rk(f30Rank(n.opponent))}${esc(n.opponentName)}</div>
      <div class="muted" style="font-size:13px">${o ? `${o.w}-${o.l}${o.streak ? ` · ${esc(o.streak)}` : ''}` : ''}${n.tentative ? `${o ? ' · ' : ''}date tentative` : ''}</div></div></div>
      ${rows ? `<div style="margin-top:10px">${rows}</div>` : ''}${RIVAL_LIST.includes(n.opponent) ? `<button class="btn quiet" data-rival-go="${esc(n.opponent)}" style="margin-top:10px">Full rivalry page</button>` : ''}</div>`;
  }

  // PressBox's recordWatchCard() (src/gen/records.js): records set in this
  // edition, then who's closing in on one.
  const SCOPE_LABEL = { game: 'Single game', season: 'Single season', career: 'Career' };
  function recordWatchCardHtml() {
    const r = E.records;
    if (!r || (!r.broken.length && !r.chases.length)) return '';
    const items = [
      ...r.broken.map((x) => `<li><small class="up">New record</small><b>${esc(x.name)}</b> · ${SCOPE_LABEL[x.scope].toLowerCase()} ${esc(x.label.toLowerCase())}: <b class="num">${x.value}</b>${x.previous ? ` <span class="muted">(was ${x.previous.value}, ${esc(x.previous.name)})</span>` : ''}</li>`),
      ...r.chases.slice(0, 4 - Math.min(2, r.broken.length)).map((c) => `<li><small>${c.kind === 'record' ? 'Record chase' : 'Milestone'}</small><b>${esc(c.name)}</b> needs <b class="num">${c.need}</b> ${esc(c.label.toLowerCase())} for ${c.kind === 'record' ? `the ${c.scope} record (${c.target})` : `${c.target} ${c.scope === 'career' ? `since ${esc(r.since)}` : 'this season'}`}</li>`),
    ];
    return `<div class="panel"><h2 class="golink" data-go="Awards:records">Record watch<span class="label">Since ${esc(r.since)} →</span></h2><ul class="heads">${items.join('')}</ul></div>`;
  }

  // PressBox's top25Card(10): the Fairbanks 30's top ten, with each team's
  // move since the last board and its record from the standings.
  function top10CardHtml() {
    const teams = (E.fairbanks30?.teams ?? []).slice(0, 10);
    if (!teams.length) return '';
    const rows = teams.map((x) => {
      const mv = x.prev ? x.prev - x.rank : null, st = standingRow(x.abbr);
      return `<tr class="${x.abbr === TEAM ? 'me' : ''}"><td class="muted num">${x.rank}</td><td><span class="tn" data-team="${x.abbr}">${teamChip(x.abbr)}${esc(nick(x.abbr))}</span></td><td class="num">${st ? `${st.w}-${st.l}` : esc(x.record ?? '')}</td><td>${mv ? `<span class="mv ${mv > 0 ? 'up' : 'dn'}">${mv > 0 ? '▲' : '▼'}${Math.abs(mv)}</span>` : ''}</td></tr>`;
    }).join('');
    return `<div class="panel"><h2>Fairbanks Top 10</h2><table class="t"><tbody>${rows}</tbody></table></div>`;
  }

  // PressBox's standingsCard(8): the Hornets' conference only.
  function standingsCardHtml(n = 8) {
    const conf = myConference();
    if (!conf) return '';
    const rows = conf[1].slice(0, n).map((x, i) => `<tr class="${x.abbr === TEAM ? 'me' : ''}"><td class="muted num">${i + 1}</td><td><span class="tn" data-team="${x.abbr}">${teamChip(x.abbr)}${rk(f30Rank(x.abbr))}${esc(nick(x.abbr))}</span></td><td class="num b">${x.w}-${x.l}</td><td class="num muted">${gb(x)}</td></tr>`).join('');
    return `<div class="panel"><h2>${esc(confName(conf[0]))} standings</h2><table class="t"><thead><tr><th></th><th></th><th>W-L</th><th>GB</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  // PressBox's "Top headlines": the edition's headlines, then its
  // dataHeadlines() - news from the data alone (the last final, the ranking,
  // the next game). Nine at most.
  function headlinesHtml(h) {
    const heads = [];
    const fp = E.frontPage ?? {};
    for (const s of [fp.lead, fp.routine]) if (s?.headline) heads.push({ tag: 'Headline', text: s.headline });
    if (E.notebook?.headline) heads.push({ tag: 'Notebook', text: E.notebook.headline });
    if (E.column?.headline) heads.push({ tag: 'Column', text: E.column.headline });
    if (h) heads.push({ tag: `${shortDate(h.date)} · Final`, text: `${h.us.pts > h.them.pts ? `Hornets beat the ${nick(h.them.abbr)}` : `${nick(h.them.abbr)} beat the Hornets`}, ${Math.max(h.us.pts, h.them.pts)}-${Math.min(h.us.pts, h.them.pts)}` });
    const me = (E.fairbanks30?.teams ?? []).find((t) => t.abbr === TEAM), row = standingRow(TEAM);
    if (me) heads.push({ go: 'Rankings', tag: 'The Fairbanks 30', text: `Hornets ${me.prev && me.prev !== me.rank ? `move to No. ${me.rank}` : me.prev ? `stay at No. ${me.rank}` : `open at No. ${me.rank}`}${row ? ` at ${row.w}-${row.l}` : ''}` });
    const n = E.nextGame;
    if (n) heads.push({ go: 'Schedule', tag: `${shortDate(n.date)} · Up next`, text: `Hornets ${n.home ? 'vs' : 'at'} ${n.opponentName}${n.seriesThisSeason ? ` (${n.seriesThisSeason.team}-${n.seriesThisSeason.opponent} this season)` : ''}` });
    if (!heads.length) return '';
    return `<div class="panel"><h2>Top headlines</h2><ul class="heads">${heads.slice(0, 9).map((x) => `<li class="${x.go ? 'clicky' : ''}" ${x.go ? `data-go="${esc(x.go)}"` : ''}><small>${esc(x.tag)}</small>${esc(x.text)}</li>`).join('')}</ul></div>`;
  }

  // PressBox's Home "Storylines" card: the four hottest active stories.
  function storylinesCardHtml() {
    const stories = (Array.isArray(E.storylines) ? E.storylines : [])
      .filter((x) => x.status === 'open' || x.status === 'advanced').sort((a, b) => (b.heat ?? 0) - (a.heat ?? 0)).slice(0, 4);
    if (!stories.length) return '';
    return `<div class="panel"><h2 class="golink" data-go="Storylines">Storylines<span class="label">All →</span></h2><ul class="heads">${stories.map((x) => `<li class="clicky" data-go="Storylines"><small>${esc(x.status)}${heat(x.heat)}</small>${esc(x.title)}</li>`).join('')}</ul></div>`;
  }

  // Home's bottom row - PressBox's leaderCards(): four panels, each our own
  // team's top three in one part of the game (src/gen/players.js teamLeaders).
  // PressBox's are passing/rushing/receiving/defense; ours are the basketball
  // equivalents, per game.
  function leaderCardsHtml() {
    const ps = E.teamLeaders ?? [];
    if (!ps.length) return '';
    const card = (title, list, val, sub) => `<div class="panel"><h2>${title}</h2>${list.length ? list.slice(0, 3).map((p) => `<div class="leader"${pdata(p.name)}>${teamChip(TEAM)}<div class="who"><b>${esc(p.name)}</b><span>${esc(p.position ?? '')}</span></div><div class="v num">${val(p)}<small>${sub(p)}</small></div></div>`).join('') : '<p class="note">None yet.</p>'}</div>`;
    const by = (k) => ps.slice().sort((a, b) => b[k] - a[k]);
    return [
      card('Scoring', by('pts'), (p) => p.pts, (p) => `ppg · ${p.fgPct ?? '-'}% FG`),
      card('Rebounding', by('reb'), (p) => p.reb, (p) => `rpg · ${p.orb} off`),
      card('Playmaking', by('ast'), (p) => p.ast, (p) => `apg · ${p.tov} TO`),
      card('Defense', ps.slice().sort((a, b) => (b.stl + b.blk) - (a.stl + a.blk)), (p) => p.stl, (p) => `spg · ${p.blk} blk`),
    ].join('');
  }

  // Switches to a tab by its nav label - PressBox's data-go links.
  // "Awards:records" jumps to the tab, then to that section (PressBox's program:records).
  function jumpToTab(target) {
    const [label, section] = String(target).split(':');
    const btn = [...$('nav.tabs').querySelectorAll('button')].find((b) => b.textContent === label);
    btn?.onclick?.();
    if (section) document.getElementById?.(section)?.scrollIntoView?.({ block: 'start' });
  }

  // PressBox's card dialog and toast (web/index.html openCard()/toast()).
  let toastTimer = null;
  function toast(msg) {
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 5000);
  }
  function openCard(kind, html) {
    const d = document.getElementById('card');
    document.getElementById('cardKind').textContent = kind;
    document.getElementById('cardBody').innerHTML = html;
    if (!d.open) d.showModal();
    d.scrollTop = 0;
    return d;
  }
  document.getElementById?.('cardClose')?.addEventListener('click', () => document.getElementById('card').close());
  // PressBox's click on a name: that player's card in the popup.
  document.addEventListener?.('click', (e) => {
    const pl = e.target.closest?.('[data-player]');
    const c = pl && E?.playerCards?.[pl.dataset.player];
    if (!c) return;
    e.stopPropagation();
    openCard('Player', `<div class="player-page">${playerCardHtml(c)}</div>`);
  });

  // ---------- PressBox's team card on any team name (web/index.html
  // teamCard/crest/rankBars/programHistoryHtml/topTeamHtml/loadTeamStory),
  // literal, with the NBA's numbers: the season and the standings, the
  // Fairbanks 30's word on them, key players, the road ahead, game by game,
  // where each per-game number ranks in the league, the Hornets meetings and
  // the franchise's history (src/gen/teams.js, read from the archive). ----------
  const tlink = (abbr, text) => `<span data-team="${esc(abbr)}">${esc(text ?? nick(abbr))}</span>`;
  const teamFullName = (abbr) => TEAMS?.[abbr]?.name ?? standingRow(abbr)?.name ?? (NICK[abbr] ? `${abbr} ${NICK[abbr]}` : abbr);
  function crest(abbr) {
    const { c1, c2 } = teamColors(abbr);
    const a = String(abbr ?? '?').slice(0, 4).toUpperCase();
    return `<div class="crest" data-team="${esc(abbr)}"><svg viewBox="0 0 100 116" aria-hidden="true"><path d="M50 3 L95 18 V58 C95 86 75 104 50 113 C25 104 5 86 5 58 V18 Z" fill="${esc(c1)}" stroke="${esc(c2)}" stroke-width="4"/><path d="M50 12 L86 24 V58 C86 80 70 95 50 103 C30 95 14 80 14 58 V24 Z" fill="none" stroke="${esc(c2)}" stroke-opacity=".35" stroke-width="2"/><text x="50" y="66" text-anchor="middle" font-family="Oswald, Barlow Condensed, sans-serif" font-weight="700" font-size="${a.length > 3 ? 24 : 30}" fill="${esc(c2)}">${esc(a)}</text></svg></div>`;
  }
  // Where a team ranks in the league, as bars: #1 fills the bar.
  function rankBars(ranks, keys) {
    return `<div class="rankbars">${keys.map((k) => { const x = ranks[k]; if (!x) return ''; const f = Math.max(0.03, (x.of - x.rank + 1) / x.of);
      return `<div class="rb" data-tip="${esc(`${x.label}: ${x.text} per game, #${x.rank} of ${x.of}`)}"><span class="rb-l">${esc(x.label)}</span><span class="rb-v num">${esc(x.text)}</span><span class="rb-track"><i style="width:${(f * 100).toFixed(1)}%"></i></span><span class="rb-r num">#${x.rank}</span></div>`; }).join('')}</div>`;
  }
  // One floating tooltip for anything with data-tip.
  (() => {
    if (!document.createElement || !document.body?.appendChild) return;
    const tip = document.createElement('div'); tip.className = 'tip'; tip.hidden = true; document.body.appendChild(tip);
    document.addEventListener('mouseover', (e) => { const t = e.target.closest?.('[data-tip]'); if (!t) { tip.hidden = true; return; } tip.textContent = t.dataset.tip; tip.hidden = false; });
    document.addEventListener('mousemove', (e) => { if (tip.hidden) return; const x = Math.min(innerWidth - tip.offsetWidth - 8, e.clientX + 14); tip.style.left = `${x}px`; tip.style.top = `${e.clientY + 16}px`; });
    document.addEventListener('mouseout', (e) => { if (e.target.closest?.('[data-tip]') && !e.relatedTarget?.closest?.('[data-tip]')) tip.hidden = true; });
  })();
  // A team's data: the archive's (TEAMS), or - for the sample edition - what the
  // edition itself carries (standings and this edition's scores).
  function teamData(abbr) {
    if (TEAMS?.[abbr]) return TEAMS[abbr];
    const conf = Object.entries(E.standings ?? {}).find(([, l]) => l.some((x) => x.abbr === abbr));
    const st = conf?.[1].find((x) => x.abbr === abbr);
    const games = (E.scores?.games ?? []).filter((g) => g.away.abbr === abbr || g.home.abbr === abbr).map((g) => {
      const home = g.home.abbr === abbr, us = home ? g.home : g.away, them = home ? g.away : g.home;
      return { id: g.id, date: g.date, home, opp: them.abbr, oppName: them.name, pts: us.pts, oppPts: them.pts, overtimes: g.overtimes ?? 0 };
    });
    if (!st && !games.length) return null;
    return { abbr, name: st?.name ?? teamFullName(abbr), conference: conf?.[0] ?? null, seed: st ? conf[1].indexOf(st) + 1 : null, ...(st ?? {}), games, ranks: null, keyPlayers: [], ahead: [], vsUs: [], history: null };
  }
  // ---------- Key players and their voices (PressBox's keyPlayersHtml) ----------
  // The Hornets' top five scorers; each voice starts from the game's own
  // personality ratings and the owner can rewrite it. Friend has none: he is
  // quoted only from his own words.
  let voiceEdit = null;
  function keyPlayersHtml() {
    const list = E.keyPlayers ?? [];
    if (!list.length) return '';
    const card = (p) => `<div class="kp"><span class="clicky"${pdata(p.name)}>${portrait(TEAM, p.jersey ?? E.playerCards?.[p.name]?.bio?.jersey)}</span>
      <div class="kp-body"><div class="kp-name clicky"${pdata(p.name)}>${esc(p.name)}</div>
        <div class="muted" style="font-size:12px">${esc(p.position ?? '')}${p.line ? `${p.position ? ' · ' : ''}${esc(p.line)}` : ''}</div>
        <div class="kp-tags">${p.personality ? `<span class="kp-tag">${esc(p.personality)}</span>` : ''}${(p.traits ?? []).map((t) => `<span class="kp-tag muted">${esc(t)}</span>`).join('')}</div>
        ${p.ownWords ? '<p class="kp-voice">Quoted only from his own words.</p>'
          : voiceEdit === p.name ? `<form class="voice-form" data-voice-name="${esc(p.name)}"><textarea rows="3" maxlength="400">${esc(p.custom ? p.voice : '')}</textarea><div class="row-actions" style="justify-content:flex-start"><button class="btn quiet" type="submit">Save voice</button><span class="muted" style="font-size:12px">Leave it empty to use the game's personality.</span></div></form>`
          : `<p class="kp-voice">“${esc(p.voice ?? '')}” ${isDemo ? '' : `<button class="linkish" type="button" data-voice-edit="${esc(p.name)}">edit</button>`}</p>`}</div></div>`;
    return `<div class="panel key-players" style="margin-top:22px"><h2>Key players<span class="label">The top scorers · their voice when quoted</span></h2><div class="kps">${list.map(card).join('')}</div>
      <p class="note" style="margin:8px 0 0">The paper follows the Hornets' top five scorers. Voices start from the game's own personality ratings (play for winner, loyalty, financial security, player type).</p></div>`;
  }
  function redrawKeyPlayers() { document.querySelectorAll('.key-players').forEach((n) => { n.outerHTML = keyPlayersHtml(); }); }
  document.addEventListener?.('click', (e) => {
    const b = e.target.closest?.('[data-voice-edit]');
    if (!b) return;
    e.stopPropagation(); voiceEdit = b.dataset.voiceEdit; redrawKeyPlayers();
  }, true);
  document.addEventListener?.('submit', async (e) => {
    const f = e.target.closest?.('.voice-form');
    if (!f) return;
    e.preventDefault();
    const t = f.querySelector('textarea').value.trim(), name = f.dataset.voiceName;
    try {
      if (window.boxscore?.saveVoice) await window.boxscore.saveVoice(name, t);
      else { const r = await fetch('/api/voice', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, text: t }) }); const b = await r.json().catch(() => ({})); if (!r.ok) throw new Error(b.error ?? `HTTP ${r.status}`); }
      const kp = (E.keyPlayers ?? []).find((x) => x.name === name);
      if (kp) { kp.custom = !!t; if (t) kp.voice = t; }
      voiceEdit = null;
      if (!t) { await boot(E.number); } else redrawKeyPlayers();
      toast(t ? 'Voice saved. It shows in the next paper.' : 'Back to the game\'s personality from the next paper.');
    } catch (err) { toast(errText(err)); }
  });

  function teamCardHtml(abbr) {
    const t = teamData(abbr);
    if (!t) return `<div class="panel narrow"><h2>${esc(teamFullName(abbr))}</h2><p class="note">No games for this team yet.</p></div>`;
    const pr = (E.fairbanks30?.teams ?? []).find((x) => x.abbr === abbr);
    const stories = (E.storylines ?? []).filter((s) => (s.teams ?? []).includes(abbr));
    const res = (g) => `<div class="pill ${g.pts > g.oppPts ? 'W' : 'L'}"${gameById(g.id) ? ` data-game="${esc(g.id)}"` : ''}><b class="num">${g.pts > g.oppPts ? 'W' : 'L'} ${g.pts}-${g.oppPts}${g.overtimes ? ` ${g.overtimes > 1 ? `${g.overtimes}OT` : 'OT'}` : ''}</b><span>${esc(shortDate(g.date))} · ${g.home ? '' : '@ '}${esc(nick(g.opp))}</span></div>`;
    const margins = t.games.map((g) => ({ x: shortDate(g.date), v: g.pts - g.oppPts, label: `${g.pts > g.oppPts ? 'W' : 'L'} ${g.pts}-${g.oppPts}`, tip: `${shortDate(g.date)} ${g.home ? 'vs' : 'at'} ${nick(g.opp)}: ${g.pts > g.oppPts ? 'won' : 'lost'} ${g.pts}-${g.oppPts}` }));
    const h = abbr === TEAM ? null : t.vsUs ?? [];
    const next = abbr === TEAM ? null : (SCHED?.games ?? []).find((g) => !g.result && (g.home === abbr || g.away === abbr));
    const kp = t.keyPlayers ?? [];
    const ahead = t.ahead ?? [];
    const hist = t.history;
    const tile = (k, v) => (v == null || v === '' ? '' : `<div><span class="label">${k}</span><b>${v}</b></div>`);
    const wl = (w, l) => `${w}-${l}`;
    return `${cardHero({ teamAbbr: abbr, left: crest(abbr), kicker: esc(t.conference ? confName(t.conference) : ''), title: esc(city(abbr, t.name)), sub: esc(nick(abbr)),
        badges: [t.seed ? `${ordinal(t.seed)} in the ${esc(t.conference)}` : '', t.hw != null ? `${wl(t.hw, t.hl)} at home` : '', t.aw != null ? `${wl(t.aw, t.al)} on the road` : '', t.streak ? `Streak ${esc(t.streak)}` : '', t.last10 ? `Last 10: ${esc(t.last10)}` : ''],
        right: `<div class="ch-stats"><div><span class="label">Record</span><b class="num">${wl(t.w ?? 0, t.l ?? 0)}</b></div><div><span class="label">F30</span><b>${pr ? `#${pr.rank}` : 'NR'}</b></div></div>` })}
      ${pr ? `<div class="kt" style="margin-top:16px"><b>${esc(E.fairbanks30.byline || 'Dorian Fairbanks')}'s Fairbanks 30: No. ${pr.rank}</b>${esc(pr.blurb)}</div>` : ''}
      ${stories.map((s) => `<div class="kt" style="margin-top:10px"><b>${esc(s.title)}</b>${esc(s.summary)}${s.next ? ` <span class="muted">Next: ${esc(s.next)}</span>` : ''}</div>`).join('')}
      ${kp.length || ahead.length ? `<div class="grid row2" style="margin-top:16px">
        <div>${kp.length ? `<div class="panel-hd">Key players<span class="label">per game</span></div>${kp.map((p) => `<div class="kp mini"${pdata(p.name)}>${portrait(abbr, E.playerCards?.[p.name]?.bio?.jersey)}<div class="kp-body"><div class="kp-name">${esc(p.name)}</div><div class="muted" style="font-size:12px">${esc(E.playerCards?.[p.name]?.bio?.position ?? '')}${E.playerCards?.[p.name]?.bio?.position ? ' · ' : ''}${p.gp} game${p.gp === 1 ? '' : 's'}</div><div class="kp-tags"><span class="kp-tag">${p.ppg} pts</span><span class="kp-tag muted">${p.rpg} reb</span><span class="kp-tag muted">${p.apg} ast</span></div></div></div>`).join('')}` : ''}</div>
        <div>${ahead.length ? `<div class="panel-hd">The road ahead<span class="label">next ${ahead.length}</span></div>
          <div class="road">${ahead.map((g) => `<div class="road-g"><span class="muted">${esc(shortDate(g.date))}</span><span class="tn">${g.home ? 'vs' : 'at'} ${teamChip(g.opp)}${tlink(g.opp)}${f30Rank(g.opp) ? ` <span class="muted">#${f30Rank(g.opp)}</span>` : ''}</span><span class="muted">${g.nationalTv?.length ? esc(g.nationalTv.join(', ')) : ''}</span><span></span></div>`).join('')}</div>` : ''}</div>
      </div>` : ''}
      ${abbr === TEAM ? keyPlayersHtml() : ''}
      ${margins.length ? `<div class="panel-hd" style="margin-top:18px">Game by game<span class="label">margin: wins up, losses down</span></div>${columnChart(margins, { signed: true, label: `${t.name} scoring margin by game` })}` : ''}
      ${t.ranks ? `<div class="panel-hd" style="margin-top:18px">Per game, and where that ranks<span class="label">of ${t.ranks.points?.of ?? 30} NBA teams</span></div>
        ${rankBars(t.ranks, ['points', 'allowed', 'margin', 'fgPct', 'tpPct', 'tpm', 'reb', 'ast', 'tov', 'stl', 'blk'])}
        <p class="note">For points allowed and turnovers, #1 is the fewest in the league.</p>` : ''}
      ${isDemo ? '' : (() => { const o = po.base?.teams?.find((x) => x.abbr === abbr); return `<div class="panel-hd" style="margin-top:18px">The playoff picture</div><p>${o ? `${poPct(o.playoff)} to make the playoffs · ${poPct(o.top6)} to finish top 6 · ${poPct(o.title)} to win it all. ` : ''}<a href="#playoff" data-close-card data-go="Playoff" data-po-focus="${esc(abbr)}" class="btn quiet" style="text-decoration:none">See the path</a></p>`; })()}
      ${h?.length ? `<div class="panel-hd" style="margin-top:18px">Against the ${esc(nick(TEAM))}<span class="label">${h.filter((x) => x.usPts > x.themPts).length}-${h.filter((x) => x.usPts < x.themPts).length}</span></div>
        <div class="pills">${h.slice().reverse().map((x) => `<div class="pill ${x.usPts > x.themPts ? 'L' : 'W'}"${gameById(x.id) ? ` data-game="${esc(x.id)}"` : ''}><b class="num">${Math.max(x.usPts, x.themPts)}-${Math.min(x.usPts, x.themPts)}</b><span>${esc(x.season)} · ${esc(shortDate(x.date))} · ${esc(nick(TEAM))} ${x.usPts > x.themPts ? 'won' : 'lost'}</span></div>`).join('')}</div>` : ''}
      ${next ? `<div class="panel-hd" style="margin-top:18px">Next against the ${esc(nick(TEAM))}</div><p>${esc(shortDate(next.date))}: ${next.home === TEAM ? 'at' : 'vs'} ${tlink(TEAM, teamFullName(TEAM))}</p>` : ''}
      <div class="panel-hd" style="margin-top:18px">This season</div><div class="pills">${t.games.slice().reverse().map(res).join('') || '<p class="note">No games yet.</p>'}</div>
      ${hist && (hist.titles.length || hist.finals.length || hist.awards.length || hist.allNba) ? `<div class="panel-hd" style="margin-top:18px">Franchise history<span class="label">as the league's records keep it</span></div>
        <div class="ph-grid">${tile('Titles', hist.titles.length)}${tile('Finals trips', hist.finals.length || null)}${tile('Last title', hist.titles[0] ?? null)}${tile('All-NBA picks', hist.allNba || null)}${hist.awards.map((a) => tile(a.label, a.list.length)).join('')}</div>
        ${hist.finals.length ? `<div class="pills" style="margin-top:8px">${hist.finals.slice(0, 8).map((f) => `<div class="pill ${f.won ? 'W' : 'L'}"><b class="num">${esc(f.season)}</b><span>${f.won ? 'Won' : 'Lost'} the Finals ${esc(f.series)} vs ${esc(f.opponent)}${f.won && f.finalsMvp ? ` · MVP ${esc(f.finalsMvp)}` : ''}</span></div>`).join('')}</div>` : ''}
        ${hist.awards.length ? `<div class="grade-list" style="margin-top:8px">${hist.awards.flatMap((a) => a.list.slice(0, 3).map((x) => `<span>${esc(a.label)}<b>${esc(x.name)} ${esc(x.season)}</b></span>`)).join('')}</div>` : ''}` : ''}
      ${hist?.seasons?.length ? `<div class="panel-hd" style="margin-top:18px">In this save</div><div class="pills">${hist.seasons.map((y) => `<div class="pill ${y.w >= y.l ? 'W' : 'L'}"><b class="num">${y.w}-${y.l}</b><span>${esc(y.season)}</span></div>`).join('')}</div>` : ''}
      ${RIVAL_LIST.includes(abbr) ? `<p style="margin-top:16px"><button class="btn quiet" data-rival-go="${esc(abbr)}">Full rivalry page</button></p>` : ''}
      ${abbr === TEAM ? '<p style="margin-top:16px"><a href="#" data-go="Awards" data-close-card class="btn quiet" style="text-decoration:none">Open the Hornets’ records and honors</a></p>' : `<div data-team-story="${esc(abbr)}"></div>`}`;
  }
  async function loadTeamStory(abbr) {
    const box = document.querySelector?.(`[data-team-story="${CSS.escape(abbr)}"]`);
    if (!box) return;
    let list = [];
    try {
      list = window.boxscore?.teamStory ? await window.boxscore.teamStory(abbr)
        : await fetch(`/api/teamstory?team=${encodeURIComponent(abbr)}`).then((r) => (r.ok ? r.json() : []));
    } catch { return; }
    if (!Array.isArray(list) || !list.length) return;
    box.innerHTML = `<div class="panel-hd" style="margin-top:18px">In The Box Score this season<span class="label">${list.length}</span></div>
      <ul class="heads">${list.slice(0, 12).map((x) => `<li><small>${esc(x.where)} · edition ${x.number}</small>${esc(x.title)}${x.text ? `<div class="muted" style="font-weight:400;font-size:13px;margin-top:2px">${esc(x.text)}</div>` : ''}</li>`).join('')}</ul>`;
  }
  // PressBox's click on a team name or badge: that team's card in the popup
  // (a player's name inside it still opens the player).
  document.addEventListener?.('click', (e) => {
    if (e.target.closest?.('[data-close-card]')) {
      e.preventDefault();
      const go = e.target.closest('[data-go]')?.dataset.go;
      const focus = e.target.closest('[data-po-focus]')?.dataset.poFocus;
      document.getElementById('card')?.close();
      if (focus) { po.team = focus; po.draw?.(); }
      if (go) jumpToTab(go);
      return;
    }
    const tm = e.target.closest?.('[data-team]');
    if (!tm || !E) return;
    const pl = e.target.closest('[data-player]');
    if (pl && E.playerCards?.[pl.dataset.player]) return;
    e.stopPropagation(); e.preventDefault();
    openCard('Team', teamCardHtml(tm.dataset.team));
    loadTeamStory(tm.dataset.team);
  });
  // PressBox's data-scroll links: jump to a section on the page.
  document.addEventListener?.('click', (e) => { const a = e.target.closest?.('[data-scroll]'); if (!a) return; e.preventDefault(); document.getElementById(a.dataset.scroll)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); });

  // PressBox's addToLore(): a headline becomes a canon fact, edited first if
  // you like. Saved straight to the lore file; an open, unsaved Lore editor
  // gets the fact too.
  function addToLore(text, kind = 'Fact') {
    const d = openCard('lore', `<div class="kicker">Add to lore</div><h1 class="hed" style="margin:6px 0 10px">Make it canon</h1>
      <p class="note">Edit it into a plain fact if you like. From now on the writers treat it as established. Ctrl+Enter adds it.</p>
      <textarea id="atlText" rows="4" style="width:100%">${esc(text)}</textarea>
      <div class="row" style="display:flex;gap:10px;align-items:center;margin-top:10px"><label>Season <input id="atlSeason" value="${esc(E.schedule?.season ?? '')}" style="width:80px"></label>
        <select id="atlKind">${['Fact', 'Event', 'Person', 'Relationship', 'Storyline'].map((k) => `<option ${k === kind ? 'selected' : ''}>${k}</option>`).join('')}</select>
        <button class="btn" id="atlSave">Add to canon</button></div>`);
    const save = async () => {
      try {
        const fact = { text: $('#atlText').value.trim(), season: $('#atlSeason').value.trim() || null, kind: $('#atlKind').value, source: 'story' };
        if (!fact.text) return;
        const cur = await loreApi.get();
        if (cur.demo) throw new Error('Sample lore. Choose your export folder in Settings to edit your own.');
        const saved = await loreApi.save({ ...cur, canon: [...(cur.canon ?? []), fact] });
        if (loreEd.data && loreEd.dirty) loreEd.data.canon = [...(loreEd.data.canon ?? []), saved.canon.at(-1)]; else loreEd.data = saved;
        d.close(); toast('Added to canon.');
      } catch (err) { toast(String(err.message ?? err)); }
    };
    $('#atlSave').addEventListener('click', save);
    $('#atlText').addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); save(); } });
    $('#atlText').focus();
  }

  function renderHome() {
    const root = el('div');
    if (isDemo) root.appendChild(el('div', 'demo-badge', 'Sample edition — set your export folder in Settings for the real paper <button class="btn quiet small" data-open-settings>Open Settings</button>'));
    root.appendChild(el('div', 'cadence-note', E.cadenceNote ?? CADENCE_NOTE));
    if (lorePicksNudge()) root.appendChild(el('div', null, lorePicksNudge()));
    const h = heroGame();
    root.appendChild(el('div', 'grid home', `<div class="rail left">${programCardHtml()}${nextCardHtml()}${recordWatchCardHtml()}${top10CardHtml()}</div>
      <div>${heroHtml(h)}${flowHtml(h)}</div>
      <div class="rail">${headlinesHtml(h)}${storylinesCardHtml()}${standingsCardHtml(8)}</div>`));
    const leaders = leaderCardsHtml();
    if (leaders) { const row = el('div', 'grid row4', leaders); row.style.marginTop = '16px'; root.appendChild(row); }
    if (E.keyPlayers?.length) root.appendChild(el('div', null, keyPlayersHtml()));
    if (canRewrite() && E.frontPage?.lead) root.appendChild(el('div', null, '<button class="btn quiet rewrite-this" data-rewrite="frontPage">Rewrite the front page…</button>'));
    root.onclick = (e) => {
      const go = e.target.closest?.('[data-go]');
      if (go) { jumpToTab(go.dataset.go); return; }
      const b = e.target.closest?.('[data-add-lore]');
      if (b) addToLore(b.dataset.addLore, b.dataset.loreKind ?? 'Fact');
    };
    return root;
  }

  // ---------- Scores - PressBox's RENDER.scores() and gameCard() ----------
  // Every league game since the last edition (src/gen/scores.js): the Hornets'
  // games as heroes, the rest as cards by date; any one opens the game popup
  // with its team stats and full box score.
  const gameById = (id) => (E.scores?.games ?? []).find((g) => g.id === id) ?? null;
  const gameSides = (g) => (g.home.abbr === TEAM ? ['home', 'away'] : ['away', 'home']); // [ours, theirs] for a Hornets game
  const sumOf = (g, abbr, k) => g.players.filter((p) => p.team === abbr).reduce((a, p) => a + (p[k] ?? 0), 0);
  const pct = (m, a) => (a ? `${m}-${a} (${Math.round((100 * m) / a)}%)` : `${m}-${a}`);
  const otLabel = (g) => (g.overtimes > 1 ? `${g.overtimes}OT` : g.overtimes === 1 ? 'OT' : '');

  // PressBox's lineScore().
  function lineScoreHtml(g) {
    const n = Math.max(g.away.quarters.length, g.home.quarters.length);
    const hdr = Array.from({ length: n }, (_, i) => `<th>${i < 4 ? i + 1 : 'OT'}</th>`).join('');
    const row = (sd) => `<tr class="${g[sd].abbr === TEAM ? 'me' : ''}"><td><span class="tn" data-team="${g[sd].abbr}">${teamChip(g[sd].abbr)}${esc(nick(g[sd].abbr))}</span></td>${g[sd].quarters.map((x) => `<td>${x}</td>`).join('')}<td class="b">${g[sd].pts}</td></tr>`;
    return `<table class="t"><thead><tr><th></th>${hdr}<th>T</th></tr></thead><tbody>${row('away')}${row('home')}</tbody></table>`;
  }

  // PressBox's gameLeaders(): one side's leader in each part of the game.
  function gameLeadersHtml(g, sd) {
    const abbr = g[sd].abbr, ps = g.players.filter((p) => p.team === abbr && p.min > 0);
    const best = (f) => ps.slice().sort((a, b) => f(b) - f(a))[0];
    const L = (p, label, val, sub) => (p ? `<div class="leader"${pdata(p.name)}>${teamChip(abbr)}<div class="who"><b>${esc(p.name)}</b><span>${label}</span></div><div class="v num">${val}<small>${sub}</small></div></div>` : '');
    const sc = best((p) => p.pts), rb = best((p) => p.reb), as = best((p) => p.ast), df = best((p) => p.stl + p.blk);
    return [
      L(sc, 'Scoring', sc?.pts, `pts · ${sc?.fgm}-${sc?.fga} FG`),
      L(rb, 'Rebounding', rb?.reb, `reb · ${rb?.orb} off`),
      L(as, 'Playmaking', as?.ast, `ast · ${as?.tov} TO`),
      L(df, 'Defense', df ? df.stl + df.blk : '', `${df?.stl} stl · ${df?.blk} blk`),
    ].join('');
  }

  // PressBox's fullTeamStats(): the box score's totals, then the save's own team stats.
  function teamStatsHtml(g) {
    const A = g.away.abbr, H = g.home.abbr;
    const r = (k, f) => `<tr><td>${k}</td><td>${f(A, 'away')}</td><td>${f(H, 'home')}</td></tr>`;
    const st = (key) => (abbr, sd) => esc(g[sd].stats?.[key] ?? '-');
    const extra = ['Points in the paint', 'Fast break points', 'Second chance points', 'Points off turnovers', 'Bench points', 'Biggest lead', 'Possessions', 'Time of possession']
      .filter((k) => g.away.stats?.[k] != null || g.home.stats?.[k] != null);
    return `<table class="t"><thead><tr><th></th><th>${esc(A)}</th><th>${esc(H)}</th></tr></thead><tbody>
      ${r('Field goals', (t) => pct(sumOf(g, t, 'fgm'), sumOf(g, t, 'fga')))}${r('3-pointers', (t) => pct(sumOf(g, t, 'tpm'), sumOf(g, t, 'tpa')))}${r('Free throws', (t) => pct(sumOf(g, t, 'ftm'), sumOf(g, t, 'fta')))}
      ${r('Rebounds', (t) => `${sumOf(g, t, 'reb')} (${sumOf(g, t, 'orb')} off)`)}${r('Assists', (t) => sumOf(g, t, 'ast'))}${r('Turnovers', (t) => sumOf(g, t, 'tov'))}
      ${r('Steals', (t) => sumOf(g, t, 'stl'))}${r('Blocks', (t) => sumOf(g, t, 'blk'))}${r('Fouls', (t) => sumOf(g, t, 'pf'))}
      ${extra.map((k) => r(k, st(k))).join('')}</tbody></table>`;
  }

  // PressBox's boxTables(): basketball keeps one table a side, starters first.
  function boxTableHtml(g, sd) {
    const abbr = g[sd].abbr;
    const ps = g.players.filter((p) => p.team === abbr).sort((a, b) => b.starter - a.starter || b.min - a.min);
    if (!ps.length) return '<p class="note">No box score for this game yet.</p>';
    const row = (p) => `<tr${p.starter ? '' : ' class="bench"'}><td class="l"><span class="tn"${pdata(p.name)}>${esc(p.name)}</span></td>${p.min ? `<td>${p.min}</td><td class="b">${p.pts}</td><td>${p.reb}</td><td>${p.ast}</td><td>${p.stl}</td><td>${p.blk}</td><td>${p.fgm}-${p.fga}</td><td>${p.tpm}-${p.tpa}</td><td>${p.ftm}-${p.fta}</td><td>${p.tov}</td><td>${p.pf}</td><td>${p.pm > 0 ? '+' : ''}${p.pm}</td>` : '<td colspan="12" class="muted l">Did not play</td>'}</tr>`;
    const starters = ps.filter((p) => p.starter), bench = ps.filter((p) => !p.starter);
    const head = (label) => `<tr><th class="l">${label}</th><th>Min</th><th>Pts</th><th>Reb</th><th>Ast</th><th>Stl</th><th>Blk</th><th>FG</th><th>3P</th><th>FT</th><th>TO</th><th>PF</th><th>+/-</th></tr>`;
    return `<table class="t box-t"><thead>${head('Starters')}</thead><tbody>${starters.map(row).join('')}</tbody>${bench.length ? `<thead>${head('Bench')}</thead><tbody>${bench.map(row).join('')}</tbody>` : ''}</table>`;
  }

  // PressBox's ctabs(): tabs inside the popup.
  const ctabs = (tabs) => `<div class="ctabs">${tabs.map(([id, label], i) => `<button data-ctab="${id}" aria-selected="${i === 0}">${label}</button>`).join('')}</div>`;

  // PressBox's gameCard(): the band, the game's conditions row, then tabs.
  function gameCardHtml(g) {
    const hw = g.home.pts > g.away.pts;
    const side = (sd, right) => `<div class="sl-team ${right ? 'right' : ''}" data-team="${g[sd].abbr}">${teamChip(g[sd].abbr, 'lg')}<div><div class="sl-name">${rk(f30Rank(g[sd].abbr))}${esc(city(g[sd].abbr, g[sd].name))}</div><div class="sl-sub">${esc(nick(g[sd].abbr))}</div></div></div>`;
    const lead = E.frontPage?.matchup, isLead = lead && lead.away.abbr === g.away.abbr && lead.home.abbr === g.home.abbr && lead.away.pts === g.away.pts && lead.home.pts === g.home.pts;
    const story = isLead ? E.frontPage.lead : null;
    const conds = [['Tip-off', g.tipoff ?? '-'], ['Attendance', g.attendance ? g.attendance.toLocaleString('en-US') : '-'], ['TV', g.nationalTv ? 'National' : 'Local'],
      ['Biggest lead', g.away.stats?.['Biggest lead'] != null ? `${g.away.abbr} ${g.away.stats['Biggest lead']} · ${g.home.abbr} ${g.home.stats?.['Biggest lead'] ?? '-'}` : '-'], ['Stage', g.nbaCup ? `NBA Cup · ${g.nbaCup}` : g.stage ?? '-']];
    const tabs = [...(story ? [['story', 'Game story']] : []), ['team', 'Team'], ['players', 'Box score']];
    return `<div class="hero-band" style="border-radius:12px"><div class="kicker">${esc(shortDate(g.date))} · Final${otLabel(g) ? ` · ${otLabel(g)}` : ''}</div>
        <div class="scoreline">${side('away')}<div class="sl-mid"><div class="label">Final</div><div class="sl-score num"><span class="${hw ? 'lose' : ''}">${g.away.pts}</span><span class="${hw ? '' : 'lose'}">${g.home.pts}</span></div></div>${side('home', true)}</div>
        <p style="text-align:center;margin:14px 0 0;color:var(--ink-2);position:relative;z-index:1">${esc([g.date, g.tipoff].filter(Boolean).join(' · '))}<br>at ${esc(g.home.name)}</p></div>
      <div class="conds">${conds.map(([l, v]) => `<div><span class="label">${l}</span><b>${esc(v)}</b></div>`).join('')}</div>
      ${ctabs(tabs)}
      ${story ? `<div data-cpane="story"><h1 class="hed">${esc(story.headline)}</h1>${story.dek ? `<p class="dek">${esc(story.dek)}</p>` : ''}<div class="byline">By ${esc(story.byline)}</div><div class="story">${story.body.map((p) => `<p>${esc(p)}</p>`).join('')}</div></div>` : ''}
      <div data-cpane="team"${story ? ' hidden' : ''}><div class="grid row2"><div><div class="panel-hd">Quarter by quarter</div>${lineScoreHtml(g)}</div><div><div class="panel-hd">Team stats</div>${teamStatsHtml(g)}</div></div>${coverageHtml(g)}</div>
      <div data-cpane="players" hidden><div class="row-actions" style="justify-content:flex-start;margin:0 0 10px"><button class="btn quiet" data-print-cv="${esc(g.id)}">Print</button><span class="note" style="margin:0">The whole box score, every column the export keeps.</span></div><div class="panel-hd">${esc(g.away.name)}</div>${boxTableHtml(g, 'away')}<div class="panel-hd" style="margin-top:18px">${esc(g.home.name)}</div>${boxTableHtml(g, 'home')}</div>`;
  }

  // PressBox's "Coverage": where the game was written about (a Hornets game's edition).
  function coverageHtml(g) {
    const mine = g.away.abbr === TEAM || g.home.abbr === TEAM;
    const pp = mine ? paperFor(g.date) : null;
    return pp ? `<h2 class="panel-hd" style="margin-top:14px">Coverage</h2><div class="row-actions" style="justify-content:flex-start;flex-wrap:wrap"><button class="btn quiet" data-open-edition="${esc(pp.number)}">Read the game story (edition ${esc(pp.number)} paper)</button></div>` : '';
  }
  function openGame(id) {
    const g = gameById(id);
    if (!g) return;
    const d = openCard('Game', gameCardHtml(g));
    d.querySelectorAll('.ctabs').forEach((bar) => { bar.onclick = (e) => {
      const tab = e.target.closest?.('[data-ctab]')?.dataset.ctab; if (!tab) return;
      bar.querySelectorAll('[data-ctab]').forEach((b) => b.setAttribute('aria-selected', b.dataset.ctab === tab));
      d.querySelectorAll('[data-cpane]').forEach((x) => (x.hidden = x.dataset.cpane !== tab));
    }; });
  }
  document.addEventListener?.('click', (e) => {
    if (e.target.closest?.('[data-player], [data-team]')) return;
    const gm = e.target.closest?.('[data-game]');
    if (gm) openGame(gm.dataset.game);
  });

  // ---------- Past papers: the front page shelf, and a printable edition ----------
  // PressBox's openPapers()/printEdition()/data-print-cv (web/index.html), the
  // shelf from service.frontPages().
  let PAPERS = null;
  async function loadPapers() {
    try {
      PAPERS = window.boxscore?.frontPages ? await window.boxscore.frontPages()
        : isDemo ? null : await fetch('/api/frontpages').then((r) => (r.ok ? r.json() : null));
    } catch { PAPERS = null; }
    if (!Array.isArray(PAPERS)) PAPERS = null;
    return PAPERS;
  }
  // '2026-10-30' -> '2026-27' (an NBA season starts in the fall).
  const seasonOf = (d) => { const [y, m] = String(d ?? '').split('-').map(Number); return !y ? '' : m >= 7 ? `${y}-${String((y + 1) % 100).padStart(2, '0')}` : `${y - 1}-${String(y % 100).padStart(2, '0')}`; };
  const paperLabel = (x) => `Edition ${x.number}${Array.isArray(x.dateRange) ? ` · ${rangeText(x.dateRange)}` : ''}`;
  // The edition that covered a game (by its dates), for "Read the game story".
  const paperFor = (date) => (PAPERS ?? []).find((x) => Array.isArray(x.dateRange) && x.dateRange[0] <= date && date <= x.dateRange[1]) ?? null;
  async function openPapers() {
    openCard('Papers', '<p class="note">Loading the archive…</p>');
    const list = isDemo ? [{ number: E.number ?? 1, dateRange: E.dateRange, kicker: E.frontPage?.lead?.kicker, headline: E.frontPage?.lead?.headline, dek: E.frontPage?.lead?.dek,
      rank: f30Rank(TEAM), record: null, score: null }] : (await loadPapers()) ?? [];
    const cur = E?.number;
    const seasons = [...new Set(list.map((x) => seasonOf(x.dateRange?.[1])))];
    const card = (x) => {
      const sc = x.score ? `${x.score.us > x.score.them ? 'W' : 'L'} ${x.score.us}-${x.score.them}${x.score.overtimes ? ` ${x.score.overtimes > 1 ? `${x.score.overtimes}OT` : 'OT'}` : ''} ${esc(x.score.opponent)}` : '';
      return `<button class="paper ${x.number === cur ? 'on' : ''}" type="button" data-paper="${esc(x.number)}"><span class="pp-mast">The Box Score</span><span class="pp-date">${esc(paperLabel(x))}${x.rank ? ` · No. ${x.rank}` : ''}${x.record ? ` · ${x.record.w}-${x.record.l}` : ''}</span>
        <span class="pp-hed">${esc(x.headline ?? 'No front page written')}</span>${x.dek ? `<span class="pp-dek">${esc(x.dek)}</span>` : ''}
        <span class="pp-foot">${sc ? `<b>${sc}</b>` : ''}${x.seed ? `<span>${esc(ordinal(x.seed))} in the ${esc(x.conference ?? '')}</span>` : ''}</span></button>`;
    };
    byId('cardBody').innerHTML = `<div class="papers-top"><div><h1 class="hed" style="margin:0">Past papers</h1><p class="note" style="margin:4px 0 0">Every front page, newest first. Open one to read that edition.</p></div>
        ${E && !isDemo ? '<button class="btn" type="button" data-print-edition>Print this edition</button>' : ''}</div>
      ${seasons.map((y) => `<h2 class="wa-title" style="margin-top:18px">${esc(y)}</h2><div class="paper-shelf">${list.filter((x) => seasonOf(x.dateRange?.[1]) === y).map(card).join('')}</div>`).join('') || '<p class="note">No editions yet.</p>'}`;
  }
  // Open an edition and land on its front page.
  async function openEdition(n) {
    byId('card')?.close();
    await boot(Number(n));
    jumpToTab('Home');
  }
  document.addEventListener?.('click', (e) => {
    if (e.target.closest?.('#papersBtn')) { openPapers(); return; }
    const p = e.target.closest?.('[data-paper]') ?? e.target.closest?.('[data-open-edition]');
    if (p) { openEdition(p.dataset.paper ?? p.dataset.openEdition); return; }
    if (e.target.closest?.('[data-print-edition]')) { byId('card')?.close(); printEdition(E); return; }
    const cv = e.target.closest?.('[data-print-cv]');
    if (cv) { const g = gameById(cv.dataset.printCv); if (g) printView(`${printBoxHtml(g)}<div class="pr-foot">Printed from The Box Score · the box score as the 2K export keeps it.</div>`); }
  });

  // PressBox's print path: a #printView the print stylesheet shows alone.
  function printView(html) {
    let view = byId('printView');
    if (!view) { view = document.createElement('div'); view.id = 'printView'; document.body.appendChild(view); }
    view.innerHTML = html;
    document.documentElement.classList.add('printing');
    const done = () => { document.documentElement.classList.remove('printing'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(() => window.print(), 50);
  }
  // A game's whole box score (PressBox's coachViewHtml, printed).
  function printBoxHtml(g) {
    return `<div class="cv"><div class="cv-head"><div class="cv-title">${esc(g.away.name)} ${g.away.pts}, ${esc(g.home.name)} ${g.home.pts}${otLabel(g) ? ` (${otLabel(g)})` : ''}</div>
      <div class="cv-sub">${esc([g.date, g.tipoff, `at ${g.home.name}`].filter(Boolean).join(' · '))}</div>
      <div class="cv-sub">${esc([g.attendance ? `Attendance ${g.attendance.toLocaleString('en-US')}` : null, g.nationalTv ? 'National TV' : null, g.nbaCup ? `NBA Cup · ${g.nbaCup}` : null].filter(Boolean).join(' · '))}</div></div>
      <h4 class="cv-h">Quarter by quarter</h4>${lineScoreHtml(g)}<h4 class="cv-h">Team statistics</h4>${teamStatsHtml(g)}
      ${['away', 'home'].map((sd) => `<h4 class="cv-h">${esc(g[sd].name)}: individual statistics</h4>${boxTableHtml(g, sd)}`).join('')}</div>`;
  }
  // A clean, printable copy of the edition (the system print dialog can save it as a PDF).
  function printEdition(ed) {
    if (!ed) return;
    const P = (arr) => (arr ?? []).map((t) => `<p>${esc(t)}</p>`).join('');
    const sec = (kicker, title, body, by) => (body ? `<section class="pr-sec"><div class="pr-kick">${esc(kicker)}</div>${title ? `<h2>${esc(title)}</h2>` : ''}${by ? `<div class="pr-by">By ${esc(by)}</div>` : ''}<div class="pr-body${body.includes('class="pr-q"') || body.includes('class="pr-line"') ? ' one' : ''}">${body}</div></section>` : '');
    const said = (lines) => (lines ?? []).map((l) => `<p class="pr-line"><b>${esc(l.speaker)}:</b> ${esc(l.text)}</p>`).join('');
    const lead = ed.frontPage?.lead, rt = ed.frontPage?.routine, nb = ed.notebook, col = ed.column, f30 = ed.fairbanks30, sh = ed.shows ?? {}, td = sh.tenDay;
    const row = Object.values(ed.standings ?? {}).flat().find((t) => t.abbr === TEAM);
    const rank = (f30?.teams ?? []).find((t) => t.abbr === TEAM)?.rank;
    const talk = (s) => (s ? sec(s.subtitle ? `${s.title} · ${s.subtitle}` : s.title, null, said(s.lines)) : '');
    const html = `<div class="pr-mast"><div class="pr-name">The Box Score</div><div class="pr-line">${esc(teamFullName(TEAM))} edition · Edition ${esc(ed.number ?? '')}${Array.isArray(ed.dateRange) ? ` · ${esc(rangeText(ed.dateRange))}` : ''}${row ? ` · ${row.w}-${row.l}` : ''}${rank ? ` · Fairbanks 30 No. ${rank}` : ''}</div></div>
      ${lead ? `<section class="pr-lead">${lead.kicker ? `<div class="pr-kick">${esc(lead.kicker)}</div>` : ''}<h1>${esc(lead.headline)}</h1>${lead.dek ? `<p class="pr-dek">${esc(lead.dek)}</p>` : ''}<div class="pr-by">By ${esc(lead.byline ?? '')}</div><div class="pr-body">${P(lead.body)}</div></section>` : ''}
      ${rt ? sec(rt.kicker ?? 'Also', rt.headline, (rt.dek ? `<p><i>${esc(rt.dek)}</i></p>` : '') + P(rt.body), rt.byline) : ''}
      ${nb?.body?.length ? sec('The Notebook', null, P(nb.body), nb.byline) : ''}
      ${col?.body?.length ? sec('The Column', col.headline, P(col.body), col.byline) : ''}
      ${f30?.teams?.length ? sec('The Fairbanks 30', null, (f30.note ? `<p><i>${esc(f30.note)}</i></p>` : '') + f30.teams.map((t) => `<p><b>${t.rank}. ${esc(t.team)}</b> (${esc(t.record ?? '')})${t.lastRank && t.lastRank !== t.rank ? ` <i>was ${t.lastRank}</i>` : ''} ${esc(t.blurb ?? '')}</p>`).join(''), f30.byline) : ''}
      ${talk(sh.rebuttal)}${talk(sh.nightShift)}
      ${td ? sec('The Ten-Day', td.title, said(td.open)
        + (td.guests ?? []).map((g) => `<h3>${esc(g.name)}${g.nickname ? ` (${esc(g.nickname)})` : ''}${g.team ? `, ${esc(g.team)}` : ''}</h3>${said(g.lines)}`).join('')
        + (td.programSegment?.lines?.length ? `<h3>${esc(td.programSegment.name ?? 'The segment')}</h3>${said(td.programSegment.lines)}` : '')
        + (td.clips?.length ? `<h3>The clips</h3>${td.clips.map((c) => `<p><b>${esc(c.title)}.</b> ${esc(c.desc)}${c.views ? ` <i>${esc(c.views)} views</i>` : ''}</p>`).join('')}` : '')
        + (td.locks?.note ? `<h3>The locks</h3><p>${esc(td.locks.note)}</p>` : '')
        + (td.calls ?? []).map((c) => `<h3>Caller: ${esc(c.caller)}</h3>${said(c.lines)}${c.outcome ? `<p><i>${esc(c.outcome)}</i></p>` : ''}`).join('')
        + (td.signoff?.text ? `<p class="pr-line"><b>${esc(td.signoff.speaker ?? td.host ?? '')}:</b> ${esc(td.signoff.text)}</p>` : '')) : ''}
      <div class="pr-foot">Printed from The Box Score. Everything in this paper comes from your 2K exports.</div>`;
    printView(html);
  }

  // ---------- Rewrites: PressBox's openRewrite() and rewrite dialog ----------
  // Pick sections of the edition on screen to write again (with a note for the
  // writers), or redo the whole edition from the exports. service.rewrite().
  const REWRITE_SECTIONS = [['frontPage', 'Front page'], ['preview', 'The Preview'], ['notebook', 'The Notebook'], ['column', 'The Column'], ['fairbanks30', 'The Fairbanks 30'],
    ['rebuttal', 'The Rebuttal'], ['nightShift', 'The Night Shift'], ['tenDay', 'The Ten-Day'], ['ladders', 'The MVP and Rookie ladders']];
  // The usage labels each section's cost was recorded under (src/pipeline.js).
  const REWRITE_LABELS = { frontPage: ['gameStoryMarquee', 'gameStoryRoutine'], tenDay: ['tenDay', 'tenDayRyan'], ladders: ['mvpLadder', 'rookieLadder'] };
  const hasSection = (k) => (k === 'frontPage' ? !!E.frontPage?.lead : k === 'preview' ? !!E.preview : k === 'ladders' ? !!E.awards : ['rebuttal', 'nightShift', 'tenDay'].includes(k) ? !!E.shows?.[k] : !!E[k]);
  const canRewrite = () => !isDemo && HAS_KEY && !!E?.number;
  async function openRewrite(pre = null) {
    if (!E || isDemo) return;
    const dlg = byId('rewrite');
    const picks = pre ? String(pre).split(',') : null;
    const latest = E.number === LATEST;
    const spent = (E.rewrites ?? []).reduce((a, r) => a + (r.cost ?? 0), 0);
    byId('rewriteBody').innerHTML = `
      <div><b>Rewrite sections</b> <span class="muted">(everything you leave unticked stays as it is)</span>
        <div class="row">${REWRITE_SECTIONS.filter(([k]) => k !== 'ladders' || E.awards || E.number >= 3).map(([k, label]) => `<label class="check"><input type="checkbox" data-rw="${k}" ${(picks ? picks.includes(k) : hasSection(k)) ? 'checked' : ''}> ${label}</label>`).join('')}</div></div>
      <label>Direction for the writers (optional)<textarea id="rwNote" maxlength="600" placeholder="e.g. Lead with the bench. Less about the MVP race. Make The Rebuttal angrier about the fourth quarter."></textarea></label>
      <div><button class="btn" id="rwGo">Rewrite</button> <span class="muted" style="font-size:13px" id="rwCost">${spent ? `Rewrites so far on this edition: ${money(spent)}.` : ''}</span></div>
      <div class="redo"><b>Redo the whole edition</b><p class="note">Reads the exports again and writes every section of edition ${esc(E.number)} again from the archive. The paper as it is now is kept as a backup file beside it. ${latest ? '' : 'This is an older edition: its games stay the same, only the writing changes.'}</p>
        <button class="btn quiet" id="rwRedo">Redo the edition</button></div>`;
    if (!dlg.open) dlg.showModal?.();
    // What the ticked sections cost the first time (Settings > Budget's numbers).
    const cost = byId('rwCost');
    let byDesk = null;
    try { const r = window.boxscore ? await window.boxscore.usageReport() : await fetch('/api/usage').then((x) => x.json()); byDesk = (r.editions ?? []).find((x) => x.number === E.number)?.byDesk ?? null; } catch { byDesk = null; }
    const estimate = () => {
      if (!byDesk || !cost) return;
      const ks = [...document.querySelectorAll('[data-rw]')].filter((x) => x.checked).map((x) => x.dataset.rw);
      const labels = ks.flatMap((k) => REWRITE_LABELS[k] ?? [k]);
      const sum = Object.entries(byDesk).filter(([d]) => labels.includes(d.replace(/^rewrite:/, '').replace(/^factGate:/, ''))).reduce((a, [, d]) => a + (d.cost ?? 0), 0);
      cost.textContent = [ks.length && sum ? `These sections cost about ${money(sum)} the first time.` : '', spent ? `Rewrites so far on this edition: ${money(spent)}.` : ''].filter(Boolean).join(' ');
    };
    estimate();
    byId('rewriteBody').onchange = estimate;
    byId('rwGo').onclick = async () => {
      const sections = [...document.querySelectorAll('[data-rw]')].filter((x) => x.checked).map((x) => x.dataset.rw);
      if (!sections.length) return toast('Pick at least one section.');
      try { await rewriteApi(E.number, { sections, note: byId('rwNote').value }); dlg.close(); toast('Rewriting…'); }
      catch (err) { toast(errText(err)); }
    };
    byId('rwRedo').onclick = async () => {
      if (!confirm(`Redo all of edition ${E.number}? Every section is written again; the current paper is kept as a backup file.`)) return;
      try { await rewriteApi(E.number, { redo: true }); dlg.close(); toast('Redoing the edition…'); }
      catch (err) { toast(errText(err)); }
    };
  }
  let storyEdit = null;
  async function storyApi(id, patch) {
    if (window.boxscore?.editStoryline) return window.boxscore.editStoryline(id, patch);
    const r = await fetch('/api/storyline', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, ...patch }) });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(b.error ?? `HTTP ${r.status}`);
    return b;
  }
  async function rewriteApi(number, opts) {
    if (window.boxscore?.rewrite) return window.boxscore.rewrite(number, opts);
    const r = await fetch('/api/rewrite', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ number, ...opts }) });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(b.error ?? `HTTP ${r.status}`);
    return b;
  }
  document.addEventListener?.('click', (e) => {
    if (e.target.closest?.('#rewriteBtn')) { openRewrite(); return; }
    if (e.target.closest?.('#rewriteClose')) { byId('rewrite')?.close(); return; }
    const b = e.target.closest?.('[data-rewrite]');
    if (b) openRewrite(b.dataset.rewrite);
  });
  // PressBox's api.onStatus: what the service is doing, as a toast while it
  // works; when it finishes, the paper on screen is read again.
  let wasRunning = false, statusOn = false;
  function watchStatus() {
    if (statusOn) return;
    const on = (s) => {
      if (s.running) toast(s.message);
      if (wasRunning && !s.running) { toast(s.lastError ? `Couldn't finish: ${s.lastError}` : s.message || 'Done.'); if (!s.lastError) boot(E?.number); }
      wasRunning = s.running;
    };
    if (window.boxscore?.onStatus) { window.boxscore.onStatus(on); statusOn = true; }
    else if (!isDemo && typeof EventSource === 'function') { const es = new EventSource('/api/events'); es.onmessage = (m) => { try { on(JSON.parse(m.data)); } catch { /* ignore */ } }; statusOn = true; }
  }

  function renderScores() {
    const root = el('div');
    const sb = E.scores;
    if (!sb?.games?.length) { root.innerHTML = '<div class="panel"><p>No games played yet this season.</p></div>'; return root; }
    const range = sb.from === sb.through ? shortDate(sb.from)
      : sb.from.slice(5, 7) === sb.through.slice(5, 7) ? `${shortDate(sb.from)}–${Number(sb.through.slice(8))}` : `${shortDate(sb.from)}–${shortDate(sb.through)}`;
    const card = (g) => {
      const hw = g.home.pts > g.away.pts;
      const row = (sd, w) => `<tr><td><span class="tn" data-team="${g[sd].abbr}">${teamChip(g[sd].abbr)}${rk(f30Rank(g[sd].abbr))}${esc(nick(g[sd].abbr))}</span></td>${g[sd].quarters.map((x) => `<td class="muted">${x}</td>`).join('')}<td class="${w ? 'b' : 'muted'}">${g[sd].pts}</td></tr>`;
      return `<div class="panel" data-game="${esc(g.id)}"><div class="panel-hd"><span>Final${otLabel(g) ? ` · ${otLabel(g)}` : ''}</span><span class="label">at ${esc(g.home.abbr)}</span></div>
        <table class="t"><tbody>${row('away', !hw)}${row('home', hw)}</tbody></table></div>`;
    };
    const mineG = sb.games.filter((g) => g.mine), rest = sb.games.filter((g) => !g.mine);
    const dates = [...new Set(rest.map((g) => g.date))];
    root.innerHTML = `<h1 class="hed" style="margin:6px 0 16px">Scores · ${esc(range)}</h1>
      ${mineG.map((g) => { const [us, them] = gameSides(g); const h = { m: { overtimes: g.overtimes }, us: g[us], them: g[them], date: g.date };
        return `<div class="hero" style="margin-bottom:16px"><div data-game="${esc(g.id)}" title="Open the box score">${scorelineBand(h, '')}</div><div class="hero-body"><div class="grid row3"><div>${lineScoreHtml(g)}</div><div>${gameLeadersHtml(g, us)}</div><div>${gameLeadersHtml(g, them)}</div></div>
          <details class="box"><summary>Team stats and full box score</summary><div style="max-width:560px">${teamStatsHtml(g)}</div>
            <div class="panel-hd" style="margin-top:14px">${esc(g.away.name)}</div>${boxTableHtml(g, 'away')}<div class="panel-hd" style="margin-top:18px">${esc(g.home.name)}</div>${boxTableHtml(g, 'home')}</details></div></div>`; }).join('')}
      ${dates.map((d, i) => `<div class="panel-hd" style="margin:${i ? 22 : 10}px 0 10px">Around the league · ${esc(shortDate(d))}</div><div class="grid row3">${rest.filter((g) => g.date === d).map(card).join('')}</div>`).join('')}`;
    return root;
  }

  // The Schedule tab: the team's whole scheduled season (real final where played,
  // "Next up"/"Upcoming" otherwise) plus the league's slate on the next game day -
  // not a PressBox tab (CFB has no such schedule), built on its existing .panel/
  // table.t components per docs/START-HERE.md's open schedule-wiring task.
  function renderSchedule() {
    const root = el('div');
    if (isDemo) root.appendChild(el('div', 'demo-badge', 'Sample edition — set your export folder in Settings for the real paper <button class="btn quiet small" data-open-settings>Open Settings</button>'));
    const panel = el('div', 'panel');
    if (!SCHED?.games?.length) {
      panel.appendChild(el('h2', null, 'Schedule'));
      panel.appendChild(el('p', 'note', 'No scheduled games found yet - sync your exports first.'));
      root.appendChild(panel);
      return root;
    }
    panel.appendChild(el('h2', null, `${SCHED.team} schedule <span class="label">${SCHED.season}</span>`));
    const rows = SCHED.games.map((g) => {
      const home = g.home === SCHED.team;
      const oppAbbr = home ? g.away : g.home;
      const oppName = home ? g.awayName : g.homeName;
      const tv = g.nationalTv?.length ? ` <span class="muted">${g.nationalTv.join('/')}</span>` : '';
      let right;
      if (g.result) {
        const mine = home ? g.result.homePts : g.result.awayPts;
        const theirs = home ? g.result.awayPts : g.result.homePts;
        right = `<b class="b">${mine > theirs ? 'W' : 'L'} ${mine}-${theirs}</b>${g.result.overtimes ? ' <span class="muted">OT</span>' : ''}`;
      } else {
        right = g.date === SCHED.nextDate ? '<span class="label">Next up</span>' : '<span class="muted">Upcoming</span>';
      }
      const mine = g.date === SCHED.nextDate ? ' me' : '';
      return `<tr class="${mine}"><td class="muted">${g.date}</td><td>${home ? 'vs' : 'at'} <span class="tn" data-team="${oppAbbr}">${teamChip(oppAbbr)}${oppName}</span>${tv}</td><td>${right}</td></tr>`;
    }).join('');
    const table = el('table', 't');
    table.innerHTML = `<thead><tr><th>Date</th><th>Opponent</th><th>Result</th></tr></thead><tbody>${rows}</tbody>`;
    panel.appendChild(table);
    root.appendChild(panel);

    if (SCHED.nextDaySlate?.length) {
      const slate = el('div', 'panel');
      slate.appendChild(el('h2', null, `League slate <span class="label">${SCHED.nextDate}</span>`));
      const srows = SCHED.nextDaySlate.map((g) => {
        const tv = g.nationalTv?.length ? ` <span class="muted">${g.nationalTv.join('/')}</span>` : '';
        return `<tr><td><span class="tn" data-team="${g.away}">${teamChip(g.away)}${g.awayName}</span></td><td class="muted">at</td><td><span class="tn" data-team="${g.home}">${teamChip(g.home)}${g.homeName}</span>${tv}</td></tr>`;
      }).join('');
      const t2 = el('table', 't');
      t2.innerHTML = `<tbody>${srows}</tbody>`;
      slate.appendChild(t2);
      root.appendChild(slate);
    }
    return root;
  }

  // The Fairbanks 30 - PressBox's powerRankingsHtml() (The Wire's power
  // rankings): rank in the team's color, the move since the last board
  // (src/pipeline.js sets prev from the last edition), chip, team, record and
  // conference place (PressBox's AP rank), the columnist's line.
  const lum = (hex) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? ''); if (!m) return 0.5;
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const readableColor = (abbr) => { const { c1, c2 } = teamColors(abbr); return lum(c1) < 0.2 ? c2 : c1; };
  const ordinal = (n) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
  // ---------- League: PressBox's leagueHtml() (Top 10, then a view per conference) ----------
  // PressBox ranks by the AP poll; the NBA has none, so the Top 10 is the
  // Fairbanks 30's (or the best records, before the first board).
  let leagueView = 'top10';
  const confRec = (t) => (t?.confW != null ? `${t.confW}-${t.confL}` : '-');
  // PressBox's teamSeasonPanel(): the pills, then every result.
  function teamSeasonPanel(abbr) {
    const t = teamData(abbr);
    if (!t) return '';
    const r = f30Rank(abbr);
    const res = (t.games ?? []).slice().sort((a, b) => a.date.localeCompare(b.date)).map((g) => {
      const w = g.pts > g.oppPts;
      return `<span class="res ${w ? 'w' : 'l'}" title="${esc(shortDate(g.date))}"${gameById(g.id) ? ` data-game="${esc(g.id)}"` : ''}>${w ? 'W' : 'L'} ${f30Rank(g.opp) ? `#${f30Rank(g.opp)} ` : ''}${g.home ? '' : '@'}${esc(g.opp)} ${Math.max(g.pts, g.oppPts)}-${Math.min(g.pts, g.oppPts)}${g.overtimes ? ' OT' : ''}</span>`;
    }).join('');
    const pills = [['Record', `${t.w ?? 0}-${t.l ?? 0}`], ['Conference', confRec(t)], ['Fairbanks 30', r ? `#${r}` : 'NR'], ...(t.seed ? [[`${t.conference ?? ''} seed`, ordinal(t.seed)]] : []),
      ...(t.streak ? [['Streak', t.streak]] : []), ...(t.last10 ? [['Last 10', t.last10]] : [])];
    const leaders = Object.values(E.leaders?.categories ?? {}).flatMap((c) => (c.leaders ?? []).filter((x) => x.team === abbr && x.rank <= 10).map((x) => `<span${pdata(x.name)}>${esc(x.name)}</span> ${x.tied ? 'T' : ''}${x.rank} in ${esc(String(c.label).toLowerCase())}`));
    return `<div class="season-so-far"><div class="pills">${pills.map(([k, v]) => `<div class="pill"><b class="num">${esc(String(v))}</b><span>${esc(k)}</span></div>`).join('')}</div>
      ${res ? `<div class="res-strip">${res}</div>` : ''}${leaders.length ? `<p class="note" style="margin:6px 0 0">League top 10: ${leaders.slice(0, 5).join('; ')}.</p>` : ''}</div>`;
  }
  // PressBox's featuredPage / leagueTop10: three featured pages a paper, then
  // the rest of the top 10 with Pin (featured whenever it plays).
  const SLOT_LABEL = { headliner: 'The headliner', shock: 'The shock', wildcard: 'The wild card', pinned: 'Pinned' };
  let PINS = null;
  function featuredMissing() {
    if (E.errors?.featured) return `This team's page didn't come through (${E.errors.featured}). Rewrite > the featured teams to try again.`;
    return "The League section's featured pages are turned off in Settings > Budget, or this paper was written before them.";
  }
  function featuredPage(p, x, rankOf) {
    return `<article class="panel feat"><div class="feat-hd">${teamChip(p.team)}<div><span class="keytag">${esc(SLOT_LABEL[p.slot] ?? 'Featured')}</span> <span class="rk">${rankOf(p.team) ? `#${rankOf(p.team)}` : ''}</span> <b class="feat-team" data-team="${esc(p.team)}">${esc(teamFullName(p.team))}</b><div class="muted" style="font-size:12px">Why this paper: ${esc(p.why)}</div></div></div>
      ${x ? `<h1 class="hed" style="margin-top:10px;font-size:30px">${esc(x.headline)}</h1><p class="dek">${esc(x.dek ?? '')}</p><div class="story">${(x.story ?? []).map((q) => `<p>${esc(q)}</p>`).join('')}</div>
        <div class="grid row2" style="gap:12px;margin-top:10px"><div class="tt-ahead"><span class="label">Next${x.next?.opponent ? ` · ${esc(x.next.opponent)}` : ''}</span><p>${esc(x.next?.blurb ?? '')}</p></div><div class="tt-num">${x.keyNumber?.value && x.keyNumber?.label?.trim() ? `<b>${esc(x.keyNumber.value)}</b> ${esc(x.keyNumber.label)}` : ''}</div></div>` : `<p class="note">${esc(featuredMissing())}</p>`}
      ${teamSeasonPanel(p.team)}</article>`;
  }
  function leagueTop10() {
    const board = E.fairbanks30?.teams?.length ? E.fairbanks30.teams.map((t) => ({ abbr: t.abbr, rank: t.rank, blurb: t.blurb }))
      : Object.values(E.standings ?? {}).flat().slice().sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0)).map((t, i) => ({ abbr: t.abbr, rank: i + 1, blurb: null }));
    const rankOf = (abbr) => board.find((t) => t.abbr === abbr)?.rank ?? null;
    const top = board.filter((t) => t.abbr !== TEAM).slice(0, 10);
    const pins = PINS ?? [];
    const pick = E.featured?.pick;
    const feat = (pick?.teams ?? []).map((p) => featuredPage(p, (E.featured?.teams ?? []).find((x) => x.team === p.team), rankOf));
    const rest = top.filter((t) => !(pick?.teams ?? []).some((p) => p.team === t.abbr));
    const off = pins.filter((p) => !top.some((t) => t.abbr === p));
    return `${pick?.teams?.length ? `<div class="kicker" style="margin:4px 0 8px">Featured this paper · edition ${E.number}</div>${feat.join('')}` : `<div class="panel"><p class="note" style="margin:0">${E.featured === undefined ? 'Featured team pages start with the next paper.' : "No featured teams this paper: the top 10 haven't played since the last one."}</p></div>`}
      <div class="panel"><h2>${pick?.teams?.length ? 'The rest of the top 10' : 'The top 10'}<span class="label">${isDemo ? (E.fairbanks30?.teams?.length ? 'The Fairbanks 30' : 'By record') : 'Pin a team to feature it whenever it plays'}</span></h2>
        <div class="league-rest">${rest.map((t) => { const pinned = pins.includes(t.abbr); return `<div class="lr-team"><div class="tt-head">${teamChip(t.abbr)}<span class="rk">#${t.rank}</span> <b data-team="${esc(t.abbr)}">${esc(teamFullName(t.abbr))}</b>${isDemo ? '' : `<button class="btn quiet small" data-pin="${esc(t.abbr)}" aria-pressed="${pinned}">${pinned ? 'Pinned' : 'Pin'}</button>`}</div>${t.blurb ? `<p>${esc(t.blurb)}</p>` : ''}${teamSeasonPanel(t.abbr)}</div>`; }).join('')}</div></div>
      ${off.length ? `<p class="note">Pinned but outside the top 10 now: ${off.map((p) => esc(teamFullName(p))).join(', ')}.${isDemo ? '' : ` ${off.map((p) => `<button class="btn quiet small" data-pin="${esc(p)}" aria-pressed="true">Unpin ${esc(p)}</button>`).join(' ')}`}</p>` : ''}
      ${canRewrite() ? `<p><button class="btn quiet rewrite-this" data-rewrite="featured">Rewrite the featured teams…</button></p>` : ''}`;
  }
  function conferenceView(conf) {
    const rows = (E.standings?.[conf] ?? []).map((x, i) => ({ ...x, seed: i + 1, t: teamData(x.abbr) }));
    const abbrs = new Set(rows.map((x) => x.abbr));
    const stories = (E.storylines ?? []).filter((x) => (x.teams ?? []).some((a) => abbrs.has(a)) && x.status !== 'resolved');
    const lead = Object.values(E.leaders?.categories ?? {}).filter((c) => ['pts', 'reb', 'ast', 'stl', 'blk', 'tpm'].some((k) => E.leaders.categories[k] === c))
      .map((c) => ({ c, x: (c.leaders ?? []).find((p) => abbrs.has(p.team)) })).filter((r) => r.x);
    const line = (i) => (i === 6 ? ' class="cut"' : i === 10 ? ' class="cut out"' : '');
    return `<div class="wire-grid"><div class="grid" style="gap:16px">
        <div class="panel"><h2>${esc(confName(conf))} standings</h2><div class="tscroll"><table class="t"><thead><tr><th></th><th class="l">Team</th><th>W-L</th><th>GB</th><th>Conf</th><th>Home</th><th>Road</th><th>L10</th><th>Streak</th><th>F30</th></tr></thead><tbody>
          ${rows.map((x, i) => `<tr${x.abbr === TEAM ? ' class="me"' : ''}${line(i)}><td class="num">${x.seed}</td><td class="l"><span class="tcell" data-team="${esc(x.abbr)}">${teamChip(x.abbr)}${esc(teamFullName(x.abbr))}</span></td><td class="num">${x.w}-${x.l}</td><td class="num">${x.gb ? x.gb : '-'}</td><td class="num">${confRec(x.t)}</td><td class="num">${x.hw}-${x.hl}</td><td class="num">${x.aw}-${x.al}</td><td class="num">${esc(x.last10 ?? '')}</td><td>${esc(x.streak ?? '')}</td><td class="num">${f30Rank(x.abbr) ? `#${f30Rank(x.abbr)}` : ''}</td></tr>`).join('')}
        </tbody></table></div><p class="note">Seeds 1-6 go straight to the playoffs; 7-10 play in. Conference record is games against the ${esc(confName(conf))}.</p></div>
        ${stories.length ? `<div class="panel"><h2>Storylines</h2>${stories.map((x) => `<div class="rnews">${(x.teams ?? []).filter((a) => abbrs.has(a)).map((a) => teamChip(a)).join('')} <b>${esc(x.title)}</b><br><span class="muted">${esc(x.next ?? x.summary ?? '')}</span></div>`).join('')}</div>` : ''}
      </div><div class="rail">
        <div class="panel"><h2>The leaders<span class="label">Best in the ${esc(confName(conf))}</span></h2>${lead.map(({ c, x }) => `<div class="rnews">${teamChip(x.team)} <b${pdata(x.name)}>${esc(x.name)}</b> <span class="muted">${esc(x.value)} ${esc(c.unit ?? '')} · ${esc(c.label)}, ${x.tied ? 'T' : ''}${ordinal(x.rank)} in the league</span></div>`).join('') || '<p class="note">No leaders yet.</p>'}</div>
      </div></div>`;
  }
  function renderLeague() {
    const root = el('div');
    const confs = Object.keys(E.standings ?? {});
    if (leagueView !== 'top10' && !confs.includes(leagueView)) leagueView = 'top10';
    const draw = () => {
      root.innerHTML = `<div class="league-page"><div class="rival-pick">${[['top10', 'Top 10'], ...confs.map((c) => [c, confName(c)])].map(([k, l]) => `<button class="rp ${k === leagueView ? 'on' : ''}" data-league="${esc(k)}">${esc(l)}</button>`).join('')}</div>
        ${leagueView === 'top10' ? leagueTop10() : conferenceView(leagueView)}</div>`;
    };
    root.onclick = async (e) => {
      const v = e.target.closest?.('[data-league]'), pin = e.target.closest?.('[data-pin]');
      if (v) { leagueView = v.dataset.league; draw(); return; }
      if (!pin) return;
      const team = pin.dataset.pin, pins = PINS ?? [];
      const next = pins.includes(team) ? pins.filter((p) => p !== team) : [...pins, team].slice(-3);
      try {
        const r = window.boxscore?.setPins ? await window.boxscore.setPins(next) : await fetch('/api/pins', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pins: next }) }).then(async (x) => { const b = await x.json().catch(() => ({})); if (!x.ok) throw new Error(b.error ?? `HTTP ${x.status}`); return b; });
        PINS = r.pins; draw();
        toast(PINS.includes(team) ? `${teamFullName(team)} is pinned: it's featured whenever it plays (from the next paper).` : `${teamFullName(team)} unpinned.`);
      } catch (err) { toast(errText(err)); }
    };
    draw();
    return root;
  }

  // ---------- Playoff: PressBox's playoff predictor page (RENDER.playoff) ----------
  // service.predict(): the rest of the season simulated from the schedule;
  // pick results on a team's path and the odds run again with them.
  const po = { team: TEAM, forced: {}, base: null, result: null, busy: false, at: null, draw: null };
  async function predictApi(forced) {
    if (window.boxscore?.predict) return window.boxscore.predict(E?.number ?? null, forced);
    const r = await fetch('/api/predict', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ number: E?.number ?? null, forced }) });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(b.error ?? `HTTP ${r.status}`);
    return b;
  }
  const poPct = (x) => (x == null ? '-' : x >= 99.95 ? '>99%' : x > 0 && x < 0.5 ? '<1%' : `${Math.round(x)}%`);
  function playoffHtml() {
    const base = po.base, p = po.result ?? base;
    const was = (abbr, k) => (po.result ? base.teams.find((t) => t.abbr === abbr)?.[k] ?? null : null);
    const delta = (abbr, k, now) => { const b = was(abbr, k); if (b == null) return ''; const d = Math.round(now - b); return d ? `<em class="${d > 0 ? 'up' : 'dn'}">${d > 0 ? '+' : ''}${d}</em>` : ''; };
    const teams = p.teams;
    const sel = teams.find((t) => t.abbr === po.team) ?? teams.find((t) => t.abbr === TEAM) ?? teams[0];
    const picked = Object.keys(po.forced).length;
    const rec = (t) => `${t.w}-${t.l}`;
    const tiles = teams.filter((t) => t.playoff >= 1 || t.abbr === TEAM).slice(0, 24);
    const tile = (t) => `<button class="po-tile ${t.abbr === sel?.abbr ? 'on' : ''} ${t.abbr === TEAM ? 'mine' : ''}" data-po-team="${esc(t.abbr)}"><span class="po-pct">${poPct(t.playoff)}</span>${teamChip(t.abbr, 'lg')}<b>${esc(nick(t.abbr))}</b><span class="po-rec">${f30Rank(t.abbr) ? `#${f30Rank(t.abbr)} · ` : ''}${rec(t)}</span></button>`;
    const seedRow = (t, n) => `<div class="po-seed ${t.abbr === TEAM ? 'mine' : ''}"><span class="n">${n}</span>${teamChip(t.abbr)}<span data-team="${esc(t.abbr)}">${esc(teamFullName(t.abbr))}</span><em>${poPct(t.playoff)}</em></div>`;
    const bracket = Object.entries(p.field).map(([c, list]) => `<div class="panel-hd" style="margin-top:10px">${esc(confName(c))}</div>
      <div class="po-pair">${list.slice(0, 6).map((t, i) => seedRow(t, i + 1)).join('')}</div><div class="label" style="margin-top:6px">Play-in</div><div class="po-pair">${list.slice(6, 10).map((t, i) => seedRow(t, i + 7)).join('')}</div>`).join('');
    const path = sel?.path ?? [];
    const selPanel = sel ? `<div class="panel po-team">
        <div class="po-team-hd">${teamChip(sel.abbr, 'lg')}<div><h2 style="margin:0" data-team="${esc(sel.abbr)}">${esc(teamFullName(sel.abbr))}</h2><div class="muted">${f30Rank(sel.abbr) ? `#${f30Rank(sel.abbr)} · ` : ''}${rec(sel)} · ${esc(confName(sel.conference))} · projected ${sel.projected.w}-${sel.projected.l}</div></div></div>
        <div class="po-odds">${[['Make the playoffs', 'playoff'], ['Top 6, no play-in', 'top6'], ['Win the conference', 'finals'], ['Win it all', 'title']].map(([l, k]) => `<div><span class="label">${l}</span><b class="num">${poPct(sel[k])}</b>${delta(sel.abbr, k, sel[k])}<i style="--w:${Math.min(100, sel[k])}%"></i></div>`).join('')}</div>
        <div class="po-why">
          <span><b>#${sel.ratingRank}</b> power rating (${sel.rating > 0 ? '+' : ''}${sel.rating} per game)</span>
          ${sel.remaining ? `<span><b>${sel.remaining}</b> games left</span>` : ''}
          ${sel.streak ? `<span><b>${esc(sel.streak)}</b> streak</span>` : ''}
          ${sel.playIn ? `<span><b>${poPct(sel.playIn)}</b> to land in the play-in</span>` : ''}
          ${sel.swing ? `<span><b>Swing game:</b> ${esc(shortDate(sel.swing.date))} ${sel.swing.home ? 'vs' : 'at'} ${esc(nick(sel.swing.opp))}</span>` : ''}
        </div>
        <div class="panel-hd" style="margin-top:14px">The path<span class="label">The next ${path.length} games · pick results to see what changes</span></div>
        ${path.length ? path.map((g) => { const side = g.home ? 'home' : 'away', other = g.home ? 'away' : 'home'; return `<div class="po-game ${g.forced ? 'picked' : ''}">
          <span class="wk">${esc(shortDate(g.date))}</span>${teamChip(g.opp)}<span class="opp">${g.home ? '' : 'at '}<span data-team="${esc(g.opp)}">${esc(nick(g.opp))}</span></span>
          <span class="wp"><i style="--w:${g.winProb}%"></i>${poPct(g.winProb)} to win</span>
          <span class="ifs">${g.forced ? `Picked: <b>${g.forced === 'W' ? 'win' : 'loss'}</b>` : `Win: <b>${poPct(g.ifWin)}</b> · Loss: <b>${poPct(g.ifLose)}</b>`}</span>
          <span class="po-pick"><button data-po-pick="${esc(g.key)}" data-po-side="${side}" aria-pressed="${g.forced === 'W'}">W</button><button data-po-pick="${esc(g.key)}" data-po-side="${other}" aria-pressed="${g.forced === 'L'}">L</button></span></div>`; }).join('')
          : '<p class="note">No regular-season games left.</p>'}
      </div>` : '';
    return `<div class="po-top"><div><div class="kicker">Playoff picture · as of ${esc(shortDate(p.asOf))}</div><h1 class="hed" style="margin:6px 0">Who gets in</h1>
        <p class="dek" style="max-width:760px">Every remaining game simulated ${p.sims.toLocaleString('en-US')} times from the schedule: team strength from this season's point differential (pulled toward average while the sample is small), home court worth ${p.homeCourt} points, then the play-in and four best-of-seven rounds. Seeds 1-6 go straight in; 7-10 play in for the last two spots.</p></div>
        ${picked ? `<div class="po-whatif"><b>${picked} result${picked > 1 ? 's' : ''} picked</b> <button class="btn quiet" data-po-reset>Reset</button></div>` : ''}</div>
      <div class="po-tiles">${tiles.map(tile).join('')}</div>
      <div class="grid po-main">${selPanel}
        <div class="rail"><div class="panel"><h2>Projected seeds<span class="label">By average seed in the sims</span></h2>${bracket}</div></div></div>
      <div class="panel" style="margin-top:16px"><h2>The contenders</h2><div class="tscroll"><table class="t po-table"><thead><tr><th class="l">Team</th><th>Rec</th><th>Proj</th><th>Playoffs</th><th>Top 6</th><th>2nd round</th><th>Conf finals</th><th>Finals</th><th>Title</th><th>Power</th></tr></thead><tbody>
        ${teams.filter((t) => t.playoff >= 0.5 || t.abbr === TEAM).map((t) => `<tr class="${t.abbr === TEAM ? 'me' : ''}" data-po-team="${esc(t.abbr)}"><td class="l"><span class="tcell">${teamChip(t.abbr)}${rk(f30Rank(t.abbr))}${esc(teamFullName(t.abbr))}</span></td><td class="num">${rec(t)}</td><td class="num">${t.projected.w}-${t.projected.l}</td><td><b>${poPct(t.playoff)}</b>${delta(t.abbr, 'playoff', t.playoff)}</td><td>${poPct(t.top6)}</td><td>${poPct(t.round2)}</td><td>${poPct(t.confFinals)}</td><td>${poPct(t.finals)}</td><td>${poPct(t.title)}${delta(t.abbr, 'title', t.title)}</td><td class="num">#${t.ratingRank}</td></tr>`).join('')}
      </tbody></table></div></div>`;
  }
  function renderPlayoff() {
    const root = el('div');
    const draw = () => {
      if (isDemo) { root.innerHTML = '<div class="panel narrow"><h2>Playoff picture</h2><p class="note">The playoff picture runs on your own league: choose your export folder in Settings and it appears here.</p><button class="btn quiet" data-open-settings>Settings</button></div>'; return; }
      if (!po.base) { root.innerHTML = '<div class="panel narrow"><h2>Playoff picture</h2><p class="note">Running the rest of the season…</p></div>'; return; }
      root.innerHTML = playoffHtml();
      root.classList.toggle('busy', po.busy);
    };
    po.draw = draw;
    if (!isDemo && (!po.base || po.at !== E?.number)) {
      po.at = E?.number; po.base = null; po.result = null; po.forced = {};
      predictApi({}).then((r) => { po.base = r; draw(); }).catch((err) => { root.innerHTML = `<div class="panel narrow"><h2>Playoff picture</h2><p class="note">${esc(errText(err))}</p></div>`; });
    }
    root.onclick = async (e) => {
      const tile = e.target.closest?.('[data-po-team]');
      if (tile && !e.target.closest?.('[data-team]')) { po.team = tile.dataset.poTeam; draw(); return; }
      const reset = e.target.closest?.('[data-po-reset]'), pick = e.target.closest?.('[data-po-pick]');
      if (!reset && !pick) return;
      if (reset) po.forced = {};
      else { const k = pick.dataset.poPick, sd = pick.dataset.poSide; if (po.forced[k] === sd) delete po.forced[k]; else po.forced[k] = sd; }
      if (!Object.keys(po.forced).length) { po.result = null; draw(); return; }
      if (po.busy) return;
      po.busy = true; draw();
      try { po.result = await predictApi(po.forced); } catch (err) { toast(errText(err)); }
      po.busy = false; draw();
    };
    draw();
    return root;
  }

  // ---------- Rivals: PressBox's RENDER.rivals and rivalryHtml() ----------
  // One page per rival (service.rivalry / gen/rivalry.js), the Hawks first.
  let RIVAL_LIST = ['ATL', 'MIA', 'ORL', 'WAS'];
  let rivalPick = null;
  async function rivalryApi(opp) {
    if (window.boxscore?.rivalry) return window.boxscore.rivalry(opp, E?.number ?? null);
    const r = await fetch(`/api/rivalry?opponent=${encodeURIComponent(opp)}${E?.number ? `&edition=${E.number}` : ''}`);
    const b = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(b.error ?? `HTTP ${r.status}`);
    return b;
  }
  function rivalryHtml(r, lore) {
    const us = r.us, them = r.opponent, US = nick(us), THEM = nick(them);
    const rec = (x) => `${x.w}-${x.l}`;
    const tile = (k, v) => `<div class="pill"><b class="num">${esc(String(v))}</b><span>${esc(k)}</span></div>`;
    const n = r.upcoming?.[0], o = teamData(them);
    const ot = (m) => (m.overtimes ? ` (${m.overtimes > 1 ? `${m.overtimes}OT` : 'OT'})` : '');
    const score = (m) => `${m.us}-${m.them}${ot(m)}`;
    const stories = (E.storylines ?? []).filter((x) => (x.teams ?? []).includes(them));
    const facts = (lore?.canon ?? []).filter((f) => new RegExp(`\\b(${THEM}|${city(them, teamFullName(them))})\\b`, 'i').test(f.text ?? ''));
    const nextPanel = `<div class="panel"><h2>Next meeting</h2>${n ? `
        <div class="stat-row"><span class="k">When</span><span class="v">${esc(shortDate(n.date))} <small>${n.site === 'home' ? 'at home' : 'on the road'}${n.nationalTv?.length ? ` · ${esc(n.nationalTv.join(', '))}` : ''}</small></span></div>
        <div class="stat-row"><span class="k" data-team="${esc(them)}">${esc(teamFullName(them))}</span><span class="v">${f30Rank(them) ? `#${f30Rank(them)} · ` : ''}${o ? `${o.w}-${o.l}` : ''}</span></div>
        ${n.winProb != null ? `<div class="stat-row"><span class="k">Model's win chance</span><span class="v">${Math.round(n.winProb)}%</span></div>` : ''}
        ${n.ifWin != null ? `<div class="stat-row"><span class="k">Playoff odds if the ${esc(US)} win / lose</span><span class="v">${Math.round(n.ifWin)}% <small>/ ${Math.round(n.ifLose)}%</small></span></div>` : ''}
        ${r.upcoming.length > 1 ? `<div class="stat-row"><span class="k">After that</span><span class="v"><small>${r.upcoming.slice(1).map((g) => `${esc(shortDate(g.date))} ${g.site === 'home' ? 'vs' : 'at'}`).join(' · ')}</small></span></div>` : ''}
        <p class="note">From The Box Score's playoff model (the Playoff tab), not the game.</p>` : '<p class="note">Not on what\'s left of this season\'s schedule.</p>'}</div>`;
    if (!r.meetings.length) return `<div class="panel"><h1 class="hed">${esc(US)} vs ${esc(THEM)}</h1><p class="note">No meetings in the archive yet.</p></div><div style="margin-top:16px">${nextPanel}</div>`;
    const last = r.meetings[0];
    const head = r.record.w > r.record.l ? `${esc(US)} lead ${r.record.w}-${r.record.l}` : r.record.w < r.record.l ? `${esc(THEM)} lead ${r.record.l}-${r.record.w}` : `Series tied ${r.record.w}-${r.record.l}`;
    const stars = (list) => list.map((p) => `<div><b${pdata(p.name)}>${esc(p.name)}</b><div class="muted">${esc(p.line)}</div></div>`).join('');
    const owners = (list, t) => list.map((p) => `<div class="stat-row"><span class="k" style="text-transform:none;letter-spacing:0;font-size:14px;color:var(--ink)"><span${pdata(p.name)}>${esc(p.name)}</span> <span class="muted">${p.games} game${p.games > 1 ? 's' : ''}</span></span><span class="muted" style="font-size:13px;text-align:right">${p.ppg} pts · ${p.rpg} reb · ${p.apg} ast</span></div>`).join('') || `<p class="note">No ${esc(nick(t))} lines archived.</p>`;
    return `<div class="panel rival-hero">
        <div class="rh-teams">${teamChip(us, 'lg')}<span class="vs">vs</span>${teamChip(them, 'lg')}</div>
        <div class="label">Rivalry</div>
        <h1 class="hed">${head}</h1>
        <p class="dek">In the archive, since ${esc(r.meetings.at(-1).season)}. The ${esc(US)}' current streak: <b>${esc(r.streak)}</b>. Last meeting: ${esc(shortDate(last.date))}${last.stage ? `, ${esc(last.stage)}` : ''}, ${last.won ? 'won' : 'lost'} ${Math.max(last.us, last.them)}-${Math.min(last.us, last.them)}${ot(last)}.</p>
        <div class="pills">${tile('Series', rec(r.record))}${tile('Streak', r.streak)}${tile('At home', rec(r.splits.home))}${tile('On the road', rec(r.splits.away))}${tile('This season', rec(r.splits.thisSeason))}${r.splits.close.w + r.splits.close.l ? tile('Within 5 or OT', rec(r.splits.close)) : ''}${tile('Points', `${r.points.us}-${r.points.them}`)}${tile('Avg margin', `${r.avgMargin > 0 ? '+' : ''}${r.avgMargin}`)}</div>
      </div>
      <div class="grid row2" style="margin-top:16px">${nextPanel}
        <div class="panel"><h2>Defining games</h2>
          ${r.biggestWin ? `<div class="stat-row"><span class="k">Biggest win</span><span class="v"${gameById(r.biggestWin.id) ? ` data-game="${esc(r.biggestWin.id)}"` : ''}>${score(r.biggestWin)} <small>${esc(shortDate(r.biggestWin.date))} ${esc(r.biggestWin.season)}</small></span></div>` : ''}
          ${r.worstLoss ? `<div class="stat-row"><span class="k">Worst loss</span><span class="v"${gameById(r.worstLoss.id) ? ` data-game="${esc(r.worstLoss.id)}"` : ''}>${score(r.worstLoss)} <small>${esc(shortDate(r.worstLoss.date))} ${esc(r.worstLoss.season)}</small></span></div>` : ''}
          ${r.closest ? `<div class="stat-row"><span class="k">Closest</span><span class="v"${gameById(r.closest.id) ? ` data-game="${esc(r.closest.id)}"` : ''}>${score(r.closest)} <small>${esc(shortDate(r.closest.date))} · ${r.closest.won ? 'W' : 'L'}</small></span></div>` : ''}
          <div class="stat-row"><span class="k">Longest win streak</span><span class="v">${r.longestWinStreak}</span></div></div>
      </div>
      <div class="panel" style="margin-top:16px"><h2>Every meeting</h2>
        <div style="overflow-x:auto"><table class="t rival-games"><thead><tr><th class="l">Date</th><th class="l">Game</th><th class="l">Result</th><th class="l">${esc(US)} standouts</th><th class="l">${esc(THEM)} standouts</th></tr></thead><tbody>
        ${r.meetings.map((m) => `<tr${gameById(m.id) ? ` data-game="${esc(m.id)}"` : ''}><td class="l b">${esc(shortDate(m.date))}<div class="muted">${esc(m.season)}</div></td><td class="l">${m.stage ? `<b>${esc(m.stage)}</b><br>` : ''}${m.site === 'home' ? `vs ${esc(THEM)}` : `at ${esc(THEM)}`}</td>
          <td class="l b"><span class="res ${m.won ? 'w' : 'l'}">${m.won ? 'W' : 'L'}</span> ${score(m)}</td><td class="l">${stars(m.stars.us)}</td><td class="l">${stars(m.stars.them)}</td></tr>`).join('')}
        </tbody></table></div></div>
      <div class="grid row2" style="margin-top:16px">
        <div class="panel"><h2>Who's owned it · ${esc(US)}</h2>${owners(r.owners.us, us)}</div>
        <div class="panel"><h2>Who's owned it · ${esc(THEM)}</h2>${owners(r.owners.them, them)}</div>
      </div>
      ${stories.length || facts.length ? `<div class="panel" style="margin-top:16px"><h2>On the record</h2>
        ${stories.map((x) => `<div class="stat-row"><span>Storyline: <b>${esc(x.title)}</b></span><span class="muted">${esc(x.status)}</span></div>`).join('')}
        ${facts.map((f) => `<div class="stat-row"><span>${esc(f.text)}</span><span class="muted">${esc(f.kind ?? '')}${f.season ? ` · ${esc(f.season)}` : ''}</span></div>`).join('')}</div>` : ''}
      <div data-team-story="${esc(them)}"></div>`;
  }
  function renderRivals() {
    const root = el('div');
    if (!RIVAL_LIST.includes(rivalPick)) rivalPick = RIVAL_LIST[0];
    root.className = 'rival-page';
    const head = el('div'), bodyEl = el('div');
    bodyEl.id = 'rivalBody';
    root.appendChild(head); root.appendChild(bodyEl);
    const body = () => bodyEl;
    async function load() {
      if (isDemo) { body().innerHTML = '<div class="panel"><p class="note">Rivalry pages are built from your own league archive: choose your export folder in Settings.</p><button class="btn quiet" data-open-settings>Settings</button></div>'; return; }
      body().innerHTML = '<p class="note">Loading the series…</p>';
      try {
        const [r, lore] = await Promise.all([rivalryApi(rivalPick), loreApi.get().catch(() => null)]);
        body().innerHTML = rivalryHtml(r, lore);
        loadTeamStory(rivalPick);
      } catch (err) { body().innerHTML = `<p class="note">${esc(errText(err))}</p>`; }
    }
    const draw = () => {
      head.innerHTML = `<div class="rival-pick">${RIVAL_LIST.map((a, i) => `<button class="rp ${a === rivalPick ? 'on' : ''}" data-rival="${esc(a)}">${teamChip(a)} ${esc(teamFullName(a))}${i === 0 ? ' <span class="muted" style="font-size:11px">RIVAL</span>' : ''}</button>`).join('')}</div>
        <p class="note">The Hawks are the Hornets' rival (the lore); the rest are the Southeast Division. Each series counts the games in The Box Score's archive.</p>`;
      load();
    };
    root.onclick = (e) => { const b = e.target.closest?.('[data-rival]'); if (b) { rivalPick = b.dataset.rival; draw(); } };
    redrawRivals = draw;
    draw();
    return root;
  }
  let redrawRivals = null;
  // PressBox's data-rival-go: "Full rivalry page" from a rival's game or card.
  document.addEventListener?.('click', (e) => {
    const b = e.target.closest?.('[data-rival-go]');
    if (!b) return;
    e.preventDefault();
    rivalPick = b.dataset.rivalGo;
    byId('card')?.close();
    jumpToTab('Rivals');
    redrawRivals?.();
  });

  // ---------- Preview: PressBox's RENDER.preview (the next game) ----------
  // The hero and win bar, each side's season strip, then Overview / Tale of
  // the tape / Matchups / Availability. The written Preview is the preview
  // desk's (src/pipeline.js); everything else is archive arithmetic.
  let pvTab = 'overview';
  let INJURIES = {}, INJURIES_AS_OF = null;
  function renderPreview() {
    const root = el('div');
    const n = E.nextGame;
    if (!n) { root.innerHTML = '<div class="panel narrow"><div class="kicker">Preview</div><h2>No game to preview</h2><p class="note">There is no next game on the schedule yet.</p></div>'; return root; }
    const us = TEAM, them = n.opponent, away = n.home ? them : us, home = n.home ? us : them;
    const pv = E.preview?.opponent === them ? E.preview : null;
    const draw = () => {
      const A = teamData(away), H = teamData(home);
      const rating = (a) => po.base?.teams?.find((t) => t.abbr === a)?.rating;
      const ra = rating(away), rh = rating(home);
      const homeWin = ra != null && rh != null ? Math.round(normCdf((rh - ra + (po.base.homeCourt ?? 2.5)) / 12.5) * 100) : null;
      const sideHtml = (a, right) => { const t = teamData(a); return `<div class="pv-side ${right ? 'right' : ''}">${crest(a)}<div><div class="pv-name">${rk(f30Rank(a))}${tlink(a, teamFullName(a))}</div><div class="pv-sub">${t ? `${t.w}-${t.l}${t.confW != null ? ` (${t.confW}-${t.confL} ${esc(t.conference ?? '')})` : ''}` : ''}${t?.streak ? ` · ${esc(t.streak)}` : ''}</div></div></div>`; };
      const winBar = homeWin != null ? `<div class="pv-win"><div class="bar"><i style="width:${100 - homeWin}%;background:${esc(teamColors(away).c1)}"></i><i style="width:${homeWin}%;background:${esc(teamColors(home).c1)}"></i></div><div class="lbl"><span>${esc(away)} ${100 - homeWin}%</span><span class="muted">The Box Score's model (the Playoff tab)</span><span>${esc(home)} ${homeWin}%</span></div></div>` : '';
      const strip = (a) => { const t = teamData(a); return `<div class="pv-strip-row">${teamChip(a)}<b>${esc(a)}</b><div class="res-strip" style="margin:0">${(t?.games ?? []).slice().sort((x, y) => x.date.localeCompare(y.date)).map((g) => `<span class="res ${g.pts > g.oppPts ? 'w' : 'l'}" title="${esc(shortDate(g.date))}"${gameById(g.id) ? ` data-game="${esc(g.id)}"` : ''}>${g.pts > g.oppPts ? 'W' : 'L'} ${g.home ? '' : '@'}${esc(g.opp)}</span>`).join('')}</div></div>`; };
      const h = teamData(them)?.vsUs ?? [];
      const series = `<div class="panel"><h2>The series<span class="label">In the archive</span></h2>${h.length ? `<div class="stat-row"><span class="k">${esc(nick(us))}</span><span class="v num">${h.filter((x) => x.usPts > x.themPts).length}-${h.filter((x) => x.usPts < x.themPts).length}</span></div>
          ${h.slice(-5).reverse().map((m) => `<div class="stat-row"${gameById(m.id) ? ` data-game="${esc(m.id)}"` : ''}><span class="k">${esc(shortDate(m.date))} ${esc(m.season)} ${m.usHome ? 'vs' : 'at'} ${esc(nick(them))}</span><span class="v num" style="font-size:15px">${m.usPts > m.themPts ? 'W' : 'L'} ${m.usPts}-${m.themPts}</span></div>`).join('')}` : '<p class="note">First meeting in the archive.</p>'}
          ${RIVAL_LIST.includes(them) ? `<button class="btn quiet" data-rival-go="${esc(them)}" style="margin-top:10px">Full rivalry page</button>` : ''}</div>`;
      const f30 = (a) => (E.fairbanks30?.teams ?? []).find((t) => t.abbr === a);
      const word = [us, them].map(f30).filter(Boolean);
      const wordPanel = word.length ? `<div class="panel"><div class="kicker">The Fairbanks 30</div>${word.map((t) => `<div class="kt"><b>No. ${t.rank} ${esc(t.team)}</b>${esc(t.blurb ?? '')}</div>`).join('')}</div>` : '';
      const written = pv ? `<article class="panel"><div class="kicker">The Preview</div><h1 class="hed" style="margin-top:8px">${esc(pv.headline)}</h1>${pv.dek ? `<p class="dek">${esc(pv.dek)}</p>` : ''}<div class="byline">By ${esc(pv.byline ?? '')}</div>
          <div class="story">${(pv.paragraphs ?? []).map((p) => `<p>${esc(p)}</p>`).join('')}</div>
          ${pv.matchups?.length ? `<h3 style="margin-top:18px">Where it's decided</h3>${pv.matchups.map((m) => `<div class="pv-match"><b>${esc(m.title)}</b>${esc(m.body)}</div>`).join('')}` : ''}
          ${pv.keys ? `<h3 style="margin-top:18px">Keys to the game</h3><div class="pv-keys"><div><span class="tn">${teamChip(us)}<b>${esc(nick(us))}</b></span><ol>${(pv.keys.us ?? []).map((k) => `<li>${esc(k)}</li>`).join('')}</ol></div><div><span class="tn">${teamChip(them)}<b>${esc(nick(them))}</b></span><ol>${(pv.keys.them ?? []).map((k) => `<li>${esc(k)}</li>`).join('')}</ol></div></div>` : ''}
          ${pv.xFactor ? `<div class="kt" style="margin-top:14px"><b>X-factor</b>${esc(pv.xFactor)}</div>` : ''}</article>`
        : `<div class="panel"><div class="kicker">The Preview</div><p class="note">${E.errors?.preview ? `The preview didn't come through: ${esc(E.errors.preview)}` : "The beat writer's preview of the next game, where it's decided and the keys for each side, is written with each edition."}</p>${canRewrite() ? '<button class="btn" data-preview-write>Write the preview</button>' : ''}</div>`;
      const ranksA = teamData(us)?.ranks, ranksB = teamData(them)?.ranks;
      const TAPE = [['Scoring', ['points', 'allowed', 'margin']], ['Shooting', ['fgPct', 'tpPct', 'tpm']], ['The rest', ['reb', 'ast', 'tov', 'stl', 'blk']]];
      const cell = (x, right) => `<div class="nt-cell ${right ? 'r' : ''}"><b class="num">${x ? esc(x.text) : '–'}</b>${x ? `<span class="nt-rank">No. ${x.rank}</span>` : ''}<div class="nt-bar">${x ? `<i style="width:${Math.max(4, Math.round(((x.of - x.rank + 1) / x.of) * 100))}%"></i>` : ''}</div></div>`;
      const tape = ranksA && ranksB ? `<div class="panel ntape"><h2>Tale of the tape<span class="label">Per game · rank among 30 NBA teams</span></h2>
          <div class="nt-head"><span>${teamChip(us)} <b>${esc(nick(us))}</b></span><span><b>${esc(nick(them))}</b> ${teamChip(them)}</span></div>
          ${TAPE.map(([grp, keys]) => `<h3 class="label" style="margin:14px 0 6px">${grp}</h3>${keys.filter((k) => ranksA[k] || ranksB[k]).map((k) => { const a = ranksA[k], b = ranksB[k]; const edge = a && b && a.rank !== b.rank ? (a.rank < b.rank ? 'a' : 'b') : ''; return `<div class="nt-row edge-${edge}">${cell(a)}<div class="nt-k">${esc((a ?? b).label)}</div>${cell(b, true)}</div>`; }).join('')}`).join('')}
          <p class="note">For points allowed and turnovers, No. 1 is the fewest.</p></div>` : '<div class="panel"><p class="note">The tale of the tape comes with the league\'s numbers (sync your exports).</p></div>';
      const ranksOf = (name, a) => Object.values(E.leaders?.categories ?? {}).flatMap((c) => (c.leaders ?? []).filter((x) => x.name === name && x.team === a && x.rank <= 15).map((x) => `${x.tied ? 'T' : ''}${ordinal(x.rank)} in ${String(c.label).toLowerCase()}`));
      const watchCol = (a) => { const kp = teamData(a)?.keyPlayers ?? []; return `<div><h3 class="tn">${teamChip(a)} ${esc(nick(a))}</h3>${kp.slice(0, 4).map((p) => `<div class="pv-player"${pdata(p.name)}>${portrait(a, E.playerCards?.[p.name]?.bio?.jersey)}<div><div class="nm">${esc(p.name)}</div><div class="ln">${p.ppg} pts · ${p.rpg} reb · ${p.apg} ast · ${p.gp} games</div>${ranksOf(p.name, a).length ? `<p>League: ${esc(ranksOf(p.name, a).slice(0, 3).join(', '))}</p>` : ''}</div></div>`).join('') || '<p class="note">No lines yet.</p>'}</div>`; };
      const matchups = `${pv?.matchups?.length ? `<div class="panel"><h2>Where it's decided<span class="label">The Preview</span></h2>${pv.matchups.map((m) => `<div class="pv-match"><b>${esc(m.title)}</b>${esc(m.body)}</div>`).join('')}</div>` : ''}<div class="panel"><h2>Players to watch<span class="label">Top scorers, per game</span></h2><div class="grid row2" style="gap:16px">${watchCol(us)}${watchCol(them)}</div></div>`;
      const availCol = (a) => { const l = INJURIES[a] ?? []; return `<div><h3 class="tn">${teamChip(a)} ${esc(teamFullName(a))}</h3>${l.length ? l.map((p) => `<div class="rnews"><b${pdata(p.name)}>${esc(p.name)}</b> <span class="muted">${esc(p.position ?? '')}${p.overall ? `, ${Math.round(p.overall)} overall` : ''}</span><br><span class="loss">${p.injuries.map((i) => `${esc(i.type)}${i.days ? `, about ${i.days} days` : ''}`).join('; ')}</span></div>`).join('') : '<p class="note">Nobody listed as hurt.</p>'}</div>`; };
      const availability = `<div class="panel"><h2>Availability<span class="label">From the latest export${INJURIES_AS_OF ? ` · ${esc(shortDate(INJURIES_AS_OF))}` : ''}</span></h2>${isDemo ? '<p class="note">Injuries come from your own exports.</p>' : `<div class="grid row2" style="gap:16px">${availCol(us)}${availCol(them)}</div>`}</div>`;
      const overview = `<div class="pv-grid"><div>${written}</div><div>${wordPanel}${series}</div></div>`;
      const tabs = [['overview', 'Overview'], ['tape', 'Tale of the tape'], ['matchups', 'Matchups'], ['availability', 'Availability']];
      const body = pvTab === 'tape' ? tape : pvTab === 'matchups' ? matchups : pvTab === 'availability' ? availability : overview;
      const tv = (SCHED?.games ?? []).find((g) => g.date === n.date && (g.opponent === them || g.opp === them));
      root.innerHTML = `<div class="preview-page">
        <div class="kicker" style="margin-bottom:8px">Preview · ${esc(shortDate(n.date))}${n.tentative ? ' · date tentative' : ''}${tv?.nationalTv?.length ? ` · ${esc(tv.nationalTv.join(', '))}` : ''}</div>
        <div class="pv-hero" style="--pa:${esc(teamColors(away).c1)};--pb:${esc(teamColors(home).c1)}">${sideHtml(away)}<div class="pv-mid"><div class="at">AT</div><div class="meta">at ${esc(teamFullName(home))}</div></div>${sideHtml(home, true)}</div>
        ${winBar}
        <div class="pv-strip">${strip(away)}${strip(home)}</div>
        <div class="rival-pick pv-tabs">${tabs.map(([k, l]) => `<button class="rp ${pvTab === k ? 'on' : ''}" data-pvtab="${k}">${l}</button>`).join('')}</div>
        ${body}</div>`;
    };
    root.onclick = (e) => { const b = e.target.closest?.('[data-pvtab]'); if (b) { pvTab = b.dataset.pvtab; draw(); } };
    draw();
    // The win bar needs the model's ratings.
    if (!isDemo && !po.base) predictApi({}).then((r) => { po.base = r; po.at = E?.number; draw(); }).catch(() => {});
    return root;
  }
  const normCdf = (x) => { const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2); const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(x * x) / 2); return x >= 0 ? (1 + y) / 2 : (1 - y) / 2; };
  document.addEventListener?.('click', async (e) => {
    const b = e.target.closest?.('[data-preview-write]');
    if (!b) return;
    b.disabled = true;
    try { await rewriteApi(E.number, { sections: ['preview'] }); toast('Writing the preview…'); } catch (err) { b.disabled = false; toast(errText(err)); }
  });

  // ---------- The Press Room: PressBox's RENDER.presser, for Ryan Friend ----------
  // The owner plays Ryan and answers himself. Postgame questions come with the
  // paper; pregame, the sit-down and the mailbag open on request (one call
  // each). One question at a time (PressBox's stepper): pick a choice, say it
  // your way, or decline. Then it goes on the record and the media grades it.
  let prTab = 'week', PRESS_RECORD = null, PRESS_INFO = null;
  const prDraft = {};
  const PR_NAMES = { postgame: 'Postgame availability', pregame: 'Pregame availability', sitdown: 'The sit-down', mailbag: 'The mailbag' };
  const GPA = { 'A+': 4.3, A: 4, 'A-': 3.7, 'B+': 3.3, B: 3, 'B-': 2.7, 'C+': 2.3, C: 2, 'C-': 1.7, 'D+': 1.3, D: 1, 'D-': 0.7, F: 0 };
  const unquote = (t) => String(t ?? '').trim().replace(/^["“]|["”]$/g, '');
  async function pressApi(kind, opts) {
    if (window.boxscore?.press) return window.boxscore.press(E.number, kind, opts);
    const r = await fetch('/api/press', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ number: E.number, kind, ...opts }) });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(b.error ?? `HTTP ${r.status}`);
    return b;
  }
  async function pressRecordApi() {
    if (window.boxscore?.pressRecord) return window.boxscore.pressRecord();
    const r = await fetch('/api/pressrecord');
    return r.ok ? r.json() : [];
  }
  function renderPress() {
    const root = el('div');
    root.className = 'press-room';
    const latest = () => !isDemo && E.number === LATEST;
    const status = (k) => {
      const p = E.press?.[k], info = PRESS_INFO ?? {};
      if (p?.answers) return { st: `${k === 'mailbag' ? 'Answered' : 'Complete'}${p.grade?.overall ? ` · graded ${p.grade.overall}` : ''}`, cls: 'done', open: false };
      if (p?.skipped) return { st: 'Skipped', cls: '', open: false };
      if (p) return { st: 'Waiting on you', cls: 'now', open: true };
      if (k === 'postgame') return E.errors?.presser ? { st: "Didn't come through", cls: '', open: latest() && HAS_KEY } : { st: latest() && HAS_KEY ? 'Available' : 'None this edition', cls: latest() && HAS_KEY ? 'now' : '', open: latest() && HAS_KEY };
      if (k === 'pregame') return latest() && HAS_KEY && E.nextGame ? { st: 'Available', cls: 'now', open: true } : { st: 'Not yet', cls: '', open: false };
      if (k === 'sitdown') return latest() && HAS_KEY && info.sitdownMoment ? { st: `Available · ${info.sitdownMoment.label}`, cls: 'now', open: true } : { st: 'Not this edition', cls: '', open: false };
      return latest() && HAS_KEY ? (info.mailbagDue ? { st: 'Due', cls: 'now', open: true } : { st: 'Open it early', cls: '', open: true }) : { st: 'Not yet', cls: '', open: false };
    };
    const sub = {
      postgame: () => { const g = E.frontPage?.matchup; const us = g && (g.home.abbr === TEAM ? g.home : g.away), them = g && (us === g.home ? g.away : g.home); return `${g ? `${us === g.home ? 'vs' : 'at'} ${esc(nick(them.abbr))}, ${us.pts}-${them.pts}. ` : ''}Questions from the game, the stretch and what it means.`; },
      pregame: () => `${E.nextGame ? `${E.nextGame.home ? 'vs' : 'at'} ${esc(nick(E.nextGame.opponent))}, ${esc(shortDate(E.nextGame.date))}. ` : ''}Questions on the next opponent, the matchup and the stakes.`,
      sitdown: () => `${PRESS_INFO?.sitdownMoment ? `${esc(PRESS_INFO.sitdownMoment.label)}. ` : ''}One on one with Nadia Brightwater, eight questions.`,
      mailbag: () => 'Letters from the fans. Your answers go into the lore, word for word.',
    };
    const said = (t) => (t ? `<div class="said">${esc(t)}</div>` : '<div class="said declined">No comment.</div>');
    const choices = (q, i, mail) => `<div class="q" data-q="${i}"><div class="asker">${mail ? `${esc(q.from)}${q.where ? `, ${esc(q.where)}` : ''}` : `${esc(q.reporter)}${q.outlet ? `, ${esc(q.outlet)}` : ''}`}</div><p>${esc(mail ? q.letter : q.question)}</p>
      <div class="choices">${(q.options ?? []).map((o, j) => `<label class="choice"><input type="radio" name="q${i}" value="o${j}"><span><span class="tone">${esc(o.tone)}</span><p>${esc(unquote(o.text))}</p></span></label>`).join('')}
        <label class="choice"><input type="radio" name="q${i}" value="custom"><span><span class="tone">Your own words</span><textarea id="c${i}" placeholder="Say it your way…"></textarea></span></label>
        <label class="choice decline"><input type="radio" name="q${i}" value="decline"><span><span class="tone">${mail ? 'Leave it unanswered' : 'Decline to answer'}</span><p class="muted">${mail ? 'This letter stays in the pile.' : '"I\'m not going to get into that one."'}</p></span></label></div></div>`;
    const readOne = (form, q, i) => {
      const v = form.querySelector(`input[name="q${i}"]:checked`)?.value;
      if (!v) return null;
      if (v === 'decline') return '';
      if (v === 'custom') return document.getElementById(`c${i}`)?.value.trim() || null;
      return unquote(q.options[Number(v.slice(1))]?.text);
    };
    const stepper = (k, p) => {
      const d = prDraft[k] ??= [];
      const cur = d.length, n = p.questions.length;
      const transcript = p.questions.slice(0, cur).map((q, i) => `<div class="q done"><div class="asker">${esc(q.reporter)}${q.outlet ? `, ${esc(q.outlet)}` : ''}</div><p>${esc(q.question)}</p>${said(d[i])}</div>`).join('');
      const now = cur < n
        ? `<div class="step-progress"><span>Question ${cur + 1}</span><span class="muted">${n - cur - 1 > 0 ? `${n - cur - 1} more on the list` : 'Last one'}</span></div>
          <form class="pr-step" data-kind="${k}" data-i="${cur}">${choices(p.questions[cur], cur)}<div class="row-actions"><button class="btn" type="submit">Answer</button>${cur ? `<button class="btn quiet" type="button" data-pr-back="${k}">Back</button>` : ''}<button class="btn quiet" type="button" data-pr-skip="${k}">Skip it</button></div></form>`
        : `<div class="panel step-done"><h2>${k === 'sitdown' ? "That's the interview" : "That's the press conference"}</h2><p class="note">${d.filter(Boolean).length} answers on the record. The next paper quotes you from them, word for word.${HAS_KEY ? ' The media room grades it (one short call).' : ''}</p>
          <div class="row-actions"><button class="btn" type="button" data-pr-finish="${k}">Put it on the record</button><button class="btn quiet" type="button" data-pr-back="${k}">Back</button></div></div>`;
      return `<div class="narrow" style="margin-bottom:28px"><div class="kicker">${esc(PR_NAMES[k])}${p.opponent ? ` · ${p.home ? 'vs' : 'at'} ${esc(nick(p.opponent))}` : ''}${p.momentLabel ? ` · ${esc(p.momentLabel)}` : ''}</div><h1 class="hed">${k === 'sitdown' ? 'The sit-down' : k === 'pregame' ? 'Pregame press conference' : 'Postgame press conference'}</h1><p class="dek">${esc(p.setting ?? '')}</p>
        <div class="stepper">${transcript}<div>${now}</div></div></div>`;
    };
    const mailForm = (p) => `<div class="narrow" style="margin-bottom:28px"><div class="kicker">The mailbag · edition ${E.number}</div><h1 class="hed">Ryan Friend's mailbag</h1><p class="dek">${esc(p.intro ?? '')}</p>
      <form class="pr-mail">${p.letters.map((l, i) => choices(l, i, true)).join('')}<div class="row-actions"><button class="btn" type="submit">Send the answers</button></div><p class="note">No call to answer it: your words go into the lore as canon, word for word.</p></form></div>`;
    const offer = (k) => `<div class="panel narrow" style="margin-bottom:20px"><div class="kicker">${k === 'postgame' ? 'With this paper' : 'Optional'}${k === 'sitdown' && PRESS_INFO?.sitdownMoment ? ` · ${esc(PRESS_INFO.sitdownMoment.label)}` : ''}</div><h2 style="margin:4px 0 6px">${esc(PR_NAMES[k])}</h2>
      <p class="note">${k === 'mailbag' ? 'Four letters from the fans, with answer choices. Opening it is one short call; answering is free.' : k === 'pregame' ? 'Face the room before the game. Your answers go on the record, and the next paper quotes you from them.' : k === 'sitdown' ? 'A long-form one-on-one about where your rookie season is. Once at each moment of the season.' : 'The questions didn\'t come with this paper. Write them now.'}${E.errors?.presser && k === 'postgame' ? ` (${esc(E.errors.presser)})` : ''} One short call, a few cents.</p>
      <button class="btn" data-pr-setup="${k}">${k === 'mailbag' ? 'Open the mailbag' : k === 'sitdown' ? 'Sit down for it' : 'Hold the press conference'}</button></div>`;
    const folded = (k, p) => `<details class="panel narrow pastp-now"><summary><span class="label">${esc(PR_NAMES[k])}</span>${p.skipped ? ' <span class="muted">(skipped)</span>' : ''}${p.grade?.overall ? `<span class="gradetag">${esc(p.grade.overall)}</span>` : ''}<span class="muted">${esc(p.grade?.headline ?? '')}</span></summary>
      ${p.grade?.summary ? `<p class="note">${esc(p.grade.summary)}</p>` : ''}
      ${k === 'mailbag' ? p.letters.map((l, i) => `<div class="q"><div class="asker">${esc(l.from)}${l.where ? `, ${esc(l.where)}` : ''}</div><p>${esc(l.letter)}</p>${said(p.answers?.[i])}</div>`).join('')
        : p.questions.map((q, i) => { const g = (p.grade?.answers ?? []).find((x) => x.question === i + 1); return `<div class="q"><div class="asker">${esc(q.reporter)}, ${esc(q.outlet)}</div><p>${esc(q.question)}</p>${p.skipped ? '' : said(p.answers?.[i])}${g ? `<div class="ack"><b>${esc(g.grade)}</b> ${esc(g.note)}</div>` : ''}</div>`; }).join('')}</details>`;
    const recordHtml = () => {
      const list = (PRESS_RECORD ?? []).slice().reverse();
      if (!list.length) return '<p class="narrow note">Nothing on the record yet.</p>';
      return `<div class="narrow">${list.map((r) => `<details class="panel"><summary><span class="label">Edition ${r.edition} · ${esc(PR_NAMES[r.kind] ?? r.kind)}${r.opponent ? ` · ${esc(nick(r.opponent))}` : ''}${r.momentLabel ? ` · ${esc(r.momentLabel)}` : ''}</span>${r.grade?.overall ? `<span class="gradetag">${esc(r.grade.overall)}</span>` : ''}<b>${esc(r.grade?.headline ?? r.setting ?? '')}</b></summary>
        ${r.items.map((it) => `<div class="q"><div class="asker">${esc(it.reporter)}, ${esc(it.outlet)}</div><p>${esc(it.question)}</p>${said(it.answer)}</div>`).join('')}</details>`).join('')}</div>`;
    };
    const cardHtml = () => {
      const g = (PRESS_RECORD ?? []).filter((r) => r.grade?.overall && GPA[r.grade.overall] != null);
      if (!g.length) return '<p class="narrow note">The report card fills in once the media room has graded a press conference.</p>';
      const avg = g.reduce((s, r) => s + GPA[r.grade.overall], 0) / g.length;
      const letter = Object.entries(GPA).reduce((b, e) => (Math.abs(e[1] - avg) < Math.abs(b[1] - avg) ? e : b))[0];
      const best = g.slice().sort((a, b) => GPA[b.grade.overall] - GPA[a.grade.overall])[0], worst = g.slice().sort((a, b) => GPA[a.grade.overall] - GPA[b.grade.overall])[0];
      return `<div class="narrow"><div class="panel"><h2>Report card<span class="label">${g.length} graded</span></h2><div class="ph-grid"><div><span class="label">Season grade</span><b>${letter}</b></div><div><span class="label">Average</span><b class="num">${avg.toFixed(2)}</b></div><div><span class="label">Best</span><b>${esc(best.grade.overall)}</b></div><div><span class="label">Worst</span><b>${esc(worst.grade.overall)}</b></div></div>
        ${g.slice().reverse().map((r) => `<div class="stat-row"><span class="k">Edition ${r.edition} · ${esc(PR_NAMES[r.kind] ?? r.kind)}: ${esc(r.grade.headline ?? '')}</span><span class="v">${esc(r.grade.overall)}</span></div>`).join('')}</div></div>`;
    };
    const draw = () => {
      const kinds = ['postgame', 'pregame', 'sitdown', 'mailbag'];
      const st = Object.fromEntries(kinds.map((k) => [k, status(k)]));
      const open = kinds.filter((k) => st[k].open).map((k) => { const p = E.press?.[k]; return !p ? (HAS_KEY && latest() ? offer(k) : '') : k === 'mailbag' ? mailForm(p) : stepper(k, p); }).filter(Boolean);
      const done = kinds.map((k) => { const p = E.press?.[k]; return p && (p.answers || p.skipped) ? folded(k, p) : ''; }).filter(Boolean);
      const waiting = kinds.filter((k) => E.press?.[k] && !E.press[k].answers && !E.press[k].skipped).length;
      const bar = `<div class="feed-filters prtabs narrow">${[['week', 'This edition', waiting], ['record', 'On the record', null], ['card', 'Report card', null]].map(([k, l, n]) => `<button data-prtab="${k}" aria-pressed="${prTab === k}">${l}${n ? ` <span>${n}</span>` : ''}</button>`).join('')}</div>`;
      const sessions = `<div class="pc-sessions">${kinds.map((k) => `<button class="pc-session ${st[k].cls}" type="button" data-prtab="${st[k].cls === 'done' ? 'record' : 'week'}"><span class="st">${esc(st[k].st)}</span><b>${esc(PR_NAMES[k])}</b><small>${sub[k]()}</small></button>`).join('')}</div>`;
      const head = `<div class="narrow"><div class="kicker">Press room</div><h1 class="hed" style="margin:6px 0 4px">Ryan Friend's media availability</h1><p class="dek">You answer as Ryan, in your own words. The paper quotes him only from what you say here.</p></div>`;
      let body;
      if (isDemo) body = '<p class="narrow note">The press room works on your own editions.</p>';
      else if (prTab === 'record') body = PRESS_RECORD == null ? '<p class="narrow note">Loading the record…</p>' : recordHtml();
      else if (prTab === 'card') body = PRESS_RECORD == null ? '<p class="narrow note">Loading the record…</p>' : cardHtml();
      else body = (open.length ? open.join('') : `<div class="panel narrow" style="margin-bottom:18px"><p class="note" style="margin:0">${HAS_KEY || done.length ? 'Nothing waiting on you this edition.' : 'Add your Anthropic API key in Settings to open the press room.'}${done.length ? ' What you said is below.' : ''}</p></div>`)
        + (done.length ? `<div class="narrow"><div class="label" style="margin:18px 0 8px">Done this edition</div></div>${done.join('')}` : '');
      root.innerHTML = head + sessions + bar + body;
      if ((prTab === 'record' || prTab === 'card') && PRESS_RECORD == null) pressRecordApi().then((r) => { PRESS_RECORD = r ?? []; draw(); }).catch(() => { PRESS_RECORD = []; draw(); });
    };
    const busy = async (b, msg, fn) => {
      b.disabled = true; toast(msg);
      try { await fn(); PRESS_RECORD = null; await boot(E.number); jumpToTab('Press Room'); }
      catch (err) { b.disabled = false; toast(errText(err)); }
    };
    root.onclick = (e) => {
      const t = (s) => e.target.closest?.(s);
      const tab = t('[data-prtab]');
      if (tab) { prTab = tab.dataset.prtab; draw(); return; }
      const su = t('[data-pr-setup]');
      if (su) { const k = su.dataset.prSetup; busy(su, k === 'mailbag' ? 'Opening the mailbag…' : 'Writing the questions… about a minute.', () => pressApi(k, { setup: true })); return; }
      const sk = t('[data-pr-skip]');
      if (sk) { if (!confirm('Skip it? The questions stay on the record unanswered.')) return; busy(sk, 'Skipped.', () => pressApi(sk.dataset.prSkip, { skip: true })); return; }
      const bk = t('[data-pr-back]');
      if (bk) { prDraft[bk.dataset.prBack]?.pop(); draw(); return; }
      const fin = t('[data-pr-finish]');
      if (fin) { const k = fin.dataset.prFinish; busy(fin, HAS_KEY ? 'On the record. The media room is grading it…' : 'On the record.', async () => { await pressApi(k, { answers: prDraft[k] }); delete prDraft[k]; }); }
    };
    root.onsubmit = (e) => {
      e.preventDefault();
      const f = e.target;
      if (f.classList?.contains('pr-step')) {
        const k = f.dataset.kind, i = Number(f.dataset.i), q = E.press[k].questions[i];
        const a = readOne(f, q, i);
        if (a == null) { toast('Pick an answer, say it your way, or decline.'); return; }
        (prDraft[k] ??= [])[i] = a; draw();
      } else if (f.classList?.contains('pr-mail')) {
        const ls = E.press.mailbag.letters;
        const answers = ls.map((l, i) => readOne(f, l, i) ?? '');
        if (!answers.some(Boolean)) { toast('Answer at least one letter.'); return; }
        busy(f.querySelector('button[type=submit]'), 'Into the lore.', () => pressApi('mailbag', { answers }));
      }
    };
    draw();
    return root;
  }

  // ---------- The Locker Room: PressBox's RENDER.locker and teamRoomHtml ----------
  // Stories inside the Hornets, from Ryan Friend's side; each chapter, his
  // call. The room's temperature and each teammate's confidence move with
  // the players-only meeting.
  let SCENES = [], ROOM = null, SCENE_DUE = false, MEETING_DUE = false;
  const ROOM_LABEL = (t) => (t >= 75 ? 'Locked in' : t >= 60 ? 'Steady' : t >= 45 ? 'Uneasy' : t >= 30 ? 'Tense' : 'Fractured');
  async function lockerApi(path, body) {
    const bridge = path === 'locker' ? window.boxscore?.lockerRoom : window.boxscore?.teamMeeting;
    if (bridge) return bridge(E.number, body);
    const r = await fetch(`/api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ number: E.number, ...body }) });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(b.error ?? `HTTP ${r.status}`);
    return b;
  }
  function renderLocker() {
    const root = el('div');
    root.className = 'locker-page';
    const latest = !isDemo && E.number === LATEST;
    const paras = (t) => String(t ?? '').split(/\n+/).filter(Boolean).map((x) => `<p>${esc(x)}</p>`).join('');
    const decided = (c) => (c.answer ? (c.answer.text || c.choices?.[c.answer.pick]?.text || '') : '');
    const kicker = (x) => { const c = x.chapters.at(-1); return `${x.type === 'offcourt' ? 'Off the court' : x.kind === 'long' ? 'Long story' : 'Short story'} · Chapter ${c.n} of ${x.kind === 'long' ? 5 : 3}${c.choices?.length && !c.answer ? ' · Your call' : ''}`; };
    const who = (x) => ((x.players ?? []).length ? `<div class="lr-who">${x.players.map((n) => { const c = E.playerCards?.[n]?.bio; return `<span${pdata(n)}><b>${esc(n)}</b>${esc([c?.position, c?.overall ? `${Math.round(c.overall)} OVR` : ''].filter(Boolean).join(' · '))}</span>`; }).join('')}</div>` : '');
    const asks = (c) => (c.asks ?? []).map((a) => `<div class="lr-ask"><div class="q">You asked: “${esc(a.q)}”</div><div class="a"><b>${esc(a.who)}:</b> ${esc(a.a)}</div></div>`).join('');
    const card = (x) => {
      const c = x.chapters.at(-1);
      const waiting = c.choices?.length && !c.answer;
      return `<article class="panel lr-story ${x.kind}" data-lr-story="${esc(x.id)}">
        <div class="kicker">${esc(kicker(x))}</div><h3>${esc(x.title)}</h3><p class="lr-sub">${esc(c.heading)}</p>${who(x)}
        <div class="lr-scene">${paras(c.scene)}</div>${asks(c)}
        ${waiting ? `<div class="lr-choices">${c.choices.map((o, i) => `<button class="lr-choice" type="button" data-lr-pick="${i}"><span class="k">${'ABCD'[i]}</span><span><b>${esc(o.label)}${o.public === 'yes' ? ' <em class="lr-pub" title="Reporters will see this one: the next paper can write about it">Public</em>' : ''}</b><small>${esc(o.text)}</small></span></button>`).join('')}</div>
          ${latest ? `<div class="lr-own"><input type="text" maxlength="400" placeholder="Or type your own answer (or ask a question)" data-lr-text><button class="btn quiet" type="button" data-lr-ask ${(c.asks ?? []).length >= 3 || !HAS_KEY ? 'disabled title="Time to decide"' : ''}>Ask</button><button class="btn" type="button" data-lr-answer>Respond</button></div><label class="lr-publabel"><input type="checkbox" data-lr-public> Reporters will know about my own answer (the next paper can write about it)</label>` : ''}`
          : `<div class="lr-done">You decided: <b>${esc(decided(c))}</b>${c.answer?.public ? ' <em class="lr-pub">Public</em>' : ''}<br><span class="muted">The next chapter comes with the next paper's check.</span></div>`}
      </article>`;
    };
    const pastCard = (x) => `<details class="panel lr-past"><summary><span class="label">${esc(x.kind === 'long' ? 'Long story' : 'Short story')} · ${esc(x.season)}${x.closedEdition ? `, edition ${x.closedEdition}` : ''}</span><b>${esc(x.title)}</b></summary>
      ${x.ending ? `<p class="lr-scene" style="margin:10px 0">${esc(x.ending)}</p>` : ''}
      ${x.chapters.map((c) => `<div class="lr-ch"><span class="label">Chapter ${c.n} · edition ${c.edition}</span> <b>${esc(c.heading)}</b><div class="lr-scene" style="font-size:14px;margin-top:6px">${paras(c.scene)}</div>${asks(c)}${c.answer ? `<div class="muted">You decided: ${esc(decided(c))}</div>` : ''}</div>`).join('')}</details>`;
    const roomHtml = () => {
      const t = ROOM?.temperature ?? 60, m = E.teamMeeting;
      const players = Object.entries(ROOM?.players ?? {}).sort((a, b) => b[1].confidence - a[1].confidence);
      const conf = players.length ? `<div class="room-conf">${players.slice(0, 10).map(([n, p]) => `<div class="room-p" title="${esc(p.last?.note ?? '')}"><span>${esc(n)}</span><i><b style="width:${p.confidence}%" class="${p.confidence < 40 ? 'lo' : p.confidence >= 75 ? 'hi' : ''}"></b></i><em>${p.confidence}</em></div>`).join('')}</div>` : '<p class="note" style="margin:6px 0 0">Teammates\' confidence fills in as they speak up in players-only meetings.</p>';
      const meter = `<div class="room-meter"><div class="room-t"><span class="label">Locker room temperature</span><b>${esc(ROOM_LABEL(t))}</b><em>${t}</em></div><i><b style="left:${t}%"></b></i>${ROOM?.history?.length ? `<p class="note" style="margin:6px 0 0">${esc(ROOM.history.at(-1).note ?? '')}</p>` : ''}</div>`;
      let meeting = '';
      if (m && !m.answers) meeting = `<div class="meeting"><div class="kicker">Players-only meeting · edition ${E.number}</div><p class="dek" style="margin:6px 0">${esc(m.setting)}</p>
        <form data-tm-form>${m.points.map((p, i) => `<div class="q" data-q="${i}"><div class="asker">${esc(p.player)} · ${esc(p.role)} · ${esc(p.topic)}</div><p>${esc(p.said)}</p><div class="choices">${(p.options ?? []).map((o, j) => `<label class="choice"><input type="radio" name="t${i}" value="o${j}"><span><span class="tone">${esc(o.tone)}</span><p>${esc(String(o.text).replace(/^["“]|["”]$/g, ''))}</p></span></label>`).join('')}<label class="choice"><input type="radio" name="t${i}" value="custom"><span><span class="tone">Your own words</span><textarea id="t${i}c" placeholder="Say it your way…"></textarea></span></label><label class="choice decline"><input type="radio" name="t${i}" value="decline"><span><span class="tone">Let it pass</span><p class="muted">You nod and move on.</p></span></label></div></div>`).join('')}
        <div class="row-actions"><button class="btn" type="submit">Answer</button></div></form></div>`;
      else if (m?.answers) meeting = `<details class="pastp-now" open><summary><span class="label">Players-only meeting · edition ${E.number}</span><b>${esc(m.note ?? '')}</b>${m.shift ? `<span class="goal-st ${m.shift > 0 ? 'up' : 'down'}">${m.shift > 0 ? `Warmer +${m.shift}` : `Cooler ${m.shift}`}</span>` : ''}</summary>
        ${m.points.map((p, i) => { const r = (m.reactions ?? []).find((x) => x.player === p.player); return `<div class="q"><div class="asker">${esc(p.player)} · ${esc(p.role)} · ${esc(p.topic)}</div><p>${esc(p.said)}</p><div class="said ${m.answers[i] ? '' : 'declined'}">${m.answers[i] ? esc(m.answers[i]) : 'You let it pass.'}</div>${r ? `<p class="note" style="margin:6px 0 0">${esc(r.reaction)}${r.confidence ? ` <b>${r.confidence > 0 ? '+' : ''}${r.confidence} confidence</b>` : ''}</p>` : ''}</div>`; }).join('')}</details>`;
      else if (latest && MEETING_DUE && HAS_KEY) meeting = '<div class="row-actions"><button class="btn" type="button" data-tm-open>Call a players-only meeting</button><span class="note">Three teammates speak up; your answers move their confidence and the room.</span></div>';
      return `<div class="panel room-panel"><div class="room-grid"><div>${meter}${conf}</div><div>${meeting || '<p class="note">The players-only meeting comes once a paper, once it\'s out.</p>'}</div></div></div>`;
    };
    const draw = () => {
      const open = SCENES.filter((x) => x.status === 'open');
      const past = SCENES.filter((x) => x.status !== 'open').reverse();
      const head = `<div class="panel lr-head"><div><h2 style="margin:0">Locker Room</h2>
        <p class="note">Stories start from what happens in your save (a teammate in a slump, a bench player who broke out, a starter who lost his spot, a skid, rivalry week, a teammate hurt, a contract year) and run a couple of papers (short) or most of the season (long). Off the court it's the NBA: posts, nights out, endorsements, family, your agent, and those start on their own. Each chapter, pick one of four choices or answer in your own words; the next chapter comes with the next paper's check and follows from your choice and from what really happened. Your choices stay private unless they're public.</p></div>
        ${isDemo ? '<p class="note" style="margin:0">Works on your own league.</p>'
          : !latest ? '<p class="note" style="margin:0">Open the latest paper to check the locker room.</p>'
          : !HAS_KEY ? '<p class="note" style="margin:0">Add your Anthropic API key in Settings.</p>'
          : SCENE_DUE ? '<button class="btn" type="button" data-lr-check>Check the locker room</button>'
          : `<p class="note" style="margin:0">${open.some((x) => !x.chapters.at(-1).answer) ? 'Answer what\'s waiting below.' : 'Checked for this paper. Come back after the next one.'}</p>`}</div>`;
      root.innerHTML = `${isDemo ? '' : roomHtml()}${head}${open.length ? `<div class="lr-grid">${open.map(card).join('')}</div>` : ''}
        ${past.length ? `<div class="label" style="margin:22px 0 8px">Story library</div>${past.map(pastCard).join('')}` : ''}`;
    };
    const after = async (msg) => { await boot(E.number); jumpToTab('Locker Room'); if (msg) toast(msg); };
    root.onclick = async (e) => {
      const t = (s) => e.target.closest?.(s);
      const chk = t('[data-lr-check]');
      if (chk) { chk.disabled = true; toast('Walking through the locker room…'); try { await lockerApi('locker', {}); await after(); } catch (err) { toast(errText(err)); chk.disabled = false; } return; }
      const tm = t('[data-tm-open]');
      if (tm) { tm.disabled = true; toast('The team is filing in…'); try { await lockerApi('meeting', {}); await after(); } catch (err) { toast(errText(err)); tm.disabled = false; } return; }
      const cardEl = t('[data-lr-story]');
      if (!cardEl) return;
      const storyId = cardEl.dataset.lrStory;
      const pickBtn = t('[data-lr-pick]');
      if (pickBtn) {
        cardEl.querySelectorAll('.lr-choice').forEach((b) => b.classList.toggle('picked', b === pickBtn));
        const input = cardEl.querySelector('[data-lr-text]'); if (input) input.value = '';
        cardEl.dataset.lrPicked = pickBtn.dataset.lrPick;
        return;
      }
      const input = cardEl.querySelector('[data-lr-text]');
      const text = input?.value.trim() ?? '';
      const ask = t('[data-lr-ask]');
      if (ask) {
        if (!text) { toast('Type your question first.'); return; }
        ask.disabled = true;
        try { await lockerApi('locker', { storyId, ask: text }); await after(); } catch (err) { toast(errText(err)); ask.disabled = false; }
        return;
      }
      const ans = t('[data-lr-answer]');
      if (ans) {
        const pick = cardEl.dataset.lrPicked != null ? Number(cardEl.dataset.lrPicked) : null;
        if (!text && pick == null) { toast('Pick a choice or type your answer.'); return; }
        ans.disabled = true;
        try { await lockerApi('locker', { storyId, ...(text ? { text, public: !!cardEl.querySelector('[data-lr-public]')?.checked } : { pick }) }); await after('Decision made.'); } catch (err) { toast(errText(err)); ans.disabled = false; }
      }
    };
    root.oninput = (e) => {
      const tx = e.target.closest?.('[data-lr-text]');
      if (tx?.value.trim()) { const c = tx.closest('[data-lr-story]'); c.querySelectorAll('.lr-choice').forEach((b) => b.classList.remove('picked')); delete c.dataset.lrPicked; }
      const ta = e.target.closest?.('[data-tm-form] textarea');
      if (ta) { const r = ta.closest('.choice')?.querySelector('input'); if (r) r.checked = true; }
    };
    root.onsubmit = async (e) => {
      const f = e.target.closest?.('[data-tm-form]');
      if (!f) return;
      e.preventDefault();
      const m = E.teamMeeting;
      const answers = [];
      for (let i = 0; i < m.points.length; i++) {
        const v = f.querySelector(`input[name="t${i}"]:checked`)?.value;
        if (!v) { toast('Answer each teammate, say it your way, or let it pass.'); return; }
        answers.push(v === 'decline' ? '' : v === 'custom' ? (document.getElementById(`t${i}c`)?.value.trim() ?? '') : String(m.points[i].options[Number(v.slice(1))]?.text ?? '').replace(/^["“]|["”]$/g, ''));
      }
      f.querySelectorAll('button').forEach((x) => (x.disabled = true));
      toast('The meeting breaks up…');
      try { await lockerApi('meeting', { answers }); await after('The meeting breaks up.'); } catch (err) { toast(errText(err)); f.querySelectorAll('button').forEach((x) => (x.disabled = false)); }
    };
    draw();
    return root;
  }

  function renderRankings() {
    const pr = E.fairbanks30;
    const sec = el('section', 'panel pr');
    if (!pr?.teams) { sec.innerHTML = `<h2>The Fairbanks 30</h2><p class="note">${E.errors?.fairbanks30 ? `This edition's rankings didn't come through: ${esc(E.errors.fairbanks30)}` : 'The power rankings are turned off in Settings > Budget.'}</p><button class="btn quiet" data-open-settings>Settings</button>${canRewrite() ? ' <button class="btn quiet" data-rewrite="fairbanks30">Write this edition\'s Fairbanks 30</button>' : ''}`; return sec; }
    if (!pr?.teams?.length) { sec.innerHTML = '<h2>The Fairbanks 30</h2><p class="note">The power rankings run with every edition.</p>'; return sec; }
    const place = new Map();
    for (const [conf, rows] of Object.entries(E.standings ?? {})) rows.forEach((r, i) => place.set(r.abbr, { conf, n: i + 1, rec: `${r.w}-${r.l}` }));
    const move = (t) => (!pr.previous ? '' : t.prev == null ? '<span class="mv new">New</span>' : t.prev > t.rank ? `<span class="mv up">▲${t.prev - t.rank}</span>` : t.prev < t.rank ? `<span class="mv down">▼${t.rank - t.prev}</span>` : '<span class="mv same">–</span>');
    sec.innerHTML = `<h2>${esc(pr.byline)}'s power rankings<span class="label">All 30, not the standings</span></h2>
    ${pr.note ? `<p class="dek" style="margin:4px 0 12px;font-size:17px">${esc(pr.note)}</p>` : ''}
    <ol class="pr-list${pr.previous ? '' : ' first'}">${pr.teams.map((t) => { const p = place.get(t.abbr); return `<li style="--tc:${esc(readableColor(t.abbr))}"><span class="pr-n">${t.rank}</span><span class="pr-mv">${move(t)}</span>${teamChip(t.abbr)}<div class="pr-b"><b><span data-team="${esc(t.abbr)}">${esc(t.team)}</span></b> <span class="muted">${esc(p?.rec ?? t.record ?? '')}${p ? ` · ${ordinal(p.n)} in the ${esc(p.conf)}` : ''}</span><p>${esc(t.blurb)}</p></div></li>`; }).join('')}</ol>`;
    return sec;
  }

  function renderLines(lines) {
    const ul = el('ul', 'feed');
    for (const l of lines) {
      const li = el('li');
      li.appendChild(avatarEl(l.speaker));
      const body = el('div');
      body.appendChild(el('div', 'who', l.speaker));
      body.appendChild(el('p', null, l.text));
      li.appendChild(body);
      ul.appendChild(li);
    }
    return ul;
  }

  function renderChat(msgs) {
    const box = el('div', 'chat-box');
    for (const m of msgs) box.appendChild(el('div', null, '&gt; ' + m));
    return box;
  }

  // ---------- Read aloud: PressBox's, ported (web/index.html "Read aloud") ----------
  // Every writer, host and guest gets a steady voice of their own, from this
  // computer's English voices (free, offline) or OpenAI's (paid, Settings >
  // Read aloud, desktop app only: the key stays in the main process).
  const byId = (id) => document.getElementById?.(id) ?? null;
  const all = (sel) => [...(document.querySelectorAll?.(sel) ?? [])];
  const pref = (k, d) => { try { const v = localStorage.getItem(`bs.${k}`); return v == null ? d : JSON.parse(v); } catch { return d; } };
  const setPref = (k, v) => { try { localStorage.setItem(`bs.${k}`, JSON.stringify(v)); } catch { /* private window */ } };
  const voice = { on: pref('voiceOn', true), rate: pref('voiceRate', 1), playing: null };
  const synth = typeof window !== 'undefined' && window.speechSynthesis ? window.speechSynthesis : null;
  document.body?.classList?.toggle?.('no-voice', !voice.on);
  const hashStr = (x) => { let h = 7; for (const c of String(x)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
  function englishVoices() { return (synth?.getVoices?.() ?? []).filter((v) => /^en(-|_|$)/i.test(v.lang)); }
  function voiceFor(who) {
    const vs = englishVoices();
    if (!vs.length) return { voice: null, pitch: 1 };
    const h = hashStr(who || 'narrator');
    return { voice: vs[h % vs.length], pitch: [0.92, 1, 1.08][Math.floor(h / 7) % 3] };
  }
  let appSettings = null;
  const useOpenAI = () => !!window.boxscore?.ttsSpeak && appSettings?.voiceEngine === 'openai' && !!appSettings?.hasOpenaiKey;
  // How each kind of voice delivers its lines (the newer OpenAI model follows
  // these; craft.js describes the people).
  const OPENAI_STYLE = {
    moderator: 'A sharp morning debate-show moderator: brisk, in control and a little wry, keeping two loud voices on the clock.',
    skeptic: 'A gruff, contrarian NBA debate analyst: blunt, unimpressed by hype, leaning hard on every word.',
    believer: 'An energetic, all-in NBA debate analyst: fast, passionate and a little indignant.',
    analytics: 'A dry, precise analytics writer: calm and measured, lightly sardonic, crisp with numbers.',
    latehost: 'A smooth late-night studio host: relaxed, warm and amused, steering a table of old friends.',
    explayer: 'A retired NBA player on a late-night studio show: loose, laughing, talking like an old teammate.',
    streamer: 'A loud, joyful streaming-show host: big energy, fast, laughing, roasting his guests with affection.',
    player: 'An NBA player on a show: relaxed and confident, a little guarded, smiling through the questions.',
    caller: 'A fired-up fan calling in to a sports show: excited and a bit breathless.',
    writer: 'A newspaper sportswriter reading their story aloud: warm, measured, a storytelling pace.',
    room: 'A quiet narrator: soft and understated.',
  };
  const OPENAI_POOL = ['alloy', 'ash', 'coral', 'echo', 'fable', 'onyx', 'nova', 'sage', 'shimmer', 'ballad', 'verse', 'marin', 'cedar'];
  // The paper's named people (desks.js, craft.js): who they are on air, and
  // the OpenAI voice they start with (Settings can change any of them).
  const CAST = {
    'Dana Whitlock': ['moderator', 'coral'], 'Rodney Albrecht': ['skeptic', 'onyx'], 'Simone Batiste': ['believer', 'nova'], 'Nadia Brightwater': ['analytics', 'sage'],
    'Gil Ferraro': ['latehost', 'ash'], 'Terrance "T-Mab" Mabry': ['explayer', 'ballad'], 'Benny Okonkwo': ['explayer', 'echo'], 'Lukas Sorensen': ['explayer', 'fable'],
    'Jace Rudd': ['streamer', 'verse'], 'Priya Sandoval': ['writer', 'marin'], 'Theo Whitfield': ['writer', 'cedar'], 'Dorian Fairbanks': ['writer', 'alloy'],
  };
  const CAST_TOKENS = (() => {
    const map = {};
    for (const full of Object.keys(CAST)) {
      const clean = full.replace(/["']/g, '');
      map[clean.toLowerCase()] = full;
      for (const tok of clean.split(/\s+/)) if (tok.length > 1) map[tok.toLowerCase()] ??= full;
    }
    return map;
  })();
  // "Dana", "T-Mab" or the full name: the cast member it means, or the name as given.
  const fullName = (name) => CAST_TOKENS[String(name ?? '').trim().toLowerCase().replace(/["']/g, '')] ?? String(name ?? '').trim();
  const roleFor = (name, fallback) => CAST[fullName(name)]?.[0] ?? fallback;
  function openaiCast(parts) {
    const cast = new Map(), used = new Set(), over = appSettings?.voiceCast ?? {};
    for (const x of parts) {
      if (cast.has(x.who)) continue;
      const pick = [over[x.who], over[x.role]].find((o) => o && o !== 'mixed');
      let v = pick ?? CAST[x.who]?.[1] ?? OPENAI_POOL[hashStr(x.who || x.role || 'narrator') % OPENAI_POOL.length];
      if (used.has(v) && !pick) v = OPENAI_POOL.find((c) => !used.has(c)) ?? v;
      used.add(v);
      cast.set(x.who, v);
    }
    return cast;
  }
  const openai = { token: 0, audio: null };
  function voiceCastRows() {
    return [...Object.entries(CAST).map(([name, [, v]]) => [name, name, v]),
      ['player', 'Guests (players)', 'mixed'], ['caller', 'Callers', 'mixed']];
  }
  function playClip(bytes, token) {
    return new Promise((done) => {
      if (token !== openai.token) return done();
      const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }));
      const a = new Audio(url);
      openai.audio = a;
      let timer = null, over = false;
      const end = () => { if (over) return; over = true; clearTimeout(timer); URL.revokeObjectURL(url); done(); };
      // A clip that stalls without ever ending would hold the reading forever.
      const guard = (ms) => { clearTimeout(timer); timer = setTimeout(() => { try { a.pause(); } catch { /* gone */ } end(); }, ms); };
      guard(120_000);
      a.onloadedmetadata = () => { if (Number.isFinite(a.duration)) guard(a.duration * 1000 + 8000); };
      a.onended = end; a.onerror = end;
      a.play().catch(end);
    });
  }
  const inTime = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('The OpenAI voice took too long to answer.')), ms))]);
  const errText = (err) => String(err?.message ?? err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  // PressBox's rule: an OpenAI reading stays in the OpenAI voices. A line that
  // fails is asked for again (twice); three failing in a row stop the reading.
  async function speakOpenAI(parts, id) {
    const token = ++openai.token;
    voice.playing = id; listenButtons();
    const cast = openaiCast(parts);
    const once = (x) => inTime(window.boxscore.ttsSpeak({ text: x.text, voice: cast.get(x.who), instructions: OPENAI_STYLE[x.role] ?? OPENAI_STYLE.writer, speed: voice.rate }), 75_000);
    const clip = async (x) => {
      for (let n = 0; ; n++) {
        try { return await once(x); } catch (err) {
          if (n >= 2 || token !== openai.token) throw err;
          await new Promise((r) => setTimeout(r, 1500 * (n + 1)));
        }
      }
    };
    let next = clip(parts[0]), failed = 0;
    next.catch(() => {});
    for (let i = 0; i < parts.length; i++) {
      let c = null;
      try { c = await next; failed = 0; } catch (err) {
        if (token !== openai.token) return;
        if (++failed >= 3) { toast(`${errText(err)} Stopped reading aloud.`); break; }
        toast(`${errText(err)} Skipped a line.`);
      }
      if (token !== openai.token) return;
      next = i + 1 < parts.length ? clip(parts[i + 1]) : null;
      next?.catch(() => {});
      if (!c) continue;
      nowPart(parts[i]);
      await playClip(c.audio, token);
      if (token !== openai.token) return;
    }
    if (voice.playing === id) { voice.playing = null; listenButtons(); }
  }
  async function speak(segments, id) {
    if (window.boxscore && !appSettings) { try { appSettings = await window.boxscore.getSettings(); } catch { /* this computer's voices then */ } }
    const parts = segments.map((x) => ({ ...x, text: String(x.text ?? '').replace(/\s+/g, ' ').trim() })).filter((x) => x.text);
    if (!parts.length) return;
    if (!voice.on) { toast('Read aloud is off in Settings.'); return; }
    stopSpeaking(false);
    if (useOpenAI()) return speakOpenAI(parts, id);
    return speakWindows(parts, id);
  }
  function speakWindows(parts, id) {
    if (!synth) { toast("This computer doesn't have text-to-speech voices."); voice.playing = null; listenButtons(); return; }
    synth.cancel();
    voice.playing = id;
    // Different speakers in one reading get different voices while there are enough to go round.
    const vs = englishVoices(), cast = new Map(), used = new Set();
    for (const x of parts) {
      if (cast.has(x.who)) continue;
      const v = voiceFor(x.who);
      let k = vs.indexOf(v.voice);
      for (let n = 0; k >= 0 && used.has(k) && n < vs.length; n++) k = (k + 1) % vs.length;
      if (k >= 0) used.add(k);
      cast.set(x.who, { voice: k >= 0 ? vs[k] : null, pitch: v.pitch });
    }
    // One sentence-sized piece at a time, with a watchdog (PressBox: Chromium's
    // voices can go quiet partway through a long utterance and never say so).
    const pieces = parts.flatMap((x) => speechChunks(x.text).map((text, k) => ({ x, text, first: k === 0 })));
    const token = ++winSpeech.token;
    let i = 0;
    const finish = () => { clearInterval(winSpeech.timer); if (token === winSpeech.token && voice.playing === id) { voice.playing = null; listenButtons(); } };
    const next = () => {
      if (token !== winSpeech.token || voice.playing !== id) return finish();
      if (i >= pieces.length) return finish();
      const p = pieces[i++];
      const u = new SpeechSynthesisUtterance(p.text);
      const v = cast.get(p.x.who) ?? voiceFor(p.x.who);
      if (v.voice) { try { u.voice = v.voice; } catch { /* the default voice then */ } }
      u.pitch = v.pitch; u.rate = voice.rate;
      let done = false, quiet = 0;
      const started = Date.now();
      const limit = 8000 + (p.text.length / (8 * Math.max(0.5, voice.rate))) * 1000;
      const move = () => { if (done) return; done = true; clearInterval(winSpeech.timer); if (token === winSpeech.token) setTimeout(next, 0); };
      u.onstart = () => { if (p.first) nowPart(p.x); };
      u.onend = move;
      u.onerror = move;
      winSpeech.current = u; // held so it can't be let go of before it ends
      clearInterval(winSpeech.timer);
      winSpeech.timer = setInterval(() => {
        if (done || token !== winSpeech.token) return clearInterval(winSpeech.timer);
        quiet = synth.speaking || synth.pending ? 0 : quiet + 1;
        if (synth.paused) synth.resume();
        if (quiet >= 2 || Date.now() - started > limit) { synth.cancel(); move(); }
      }, 1000);
      synth.speak(u);
    };
    next();
    listenButtons();
  }
  const winSpeech = { token: 0, timer: null, current: null };
  function speechChunks(text, max = 180) {
    const out = [];
    for (const s of String(text).split(/(?<=[.!?]["')\]]*)\s+/)) {
      let t = s.trim();
      while (t.length > max) {
        let cut = Math.max(t.lastIndexOf(', ', max), t.lastIndexOf('; ', max));
        if (cut < max / 3) cut = t.lastIndexOf(' ', max);
        if (cut < max / 3) cut = max - 1;
        out.push(t.slice(0, cut + 1).trim());
        t = t.slice(cut + 1).trim();
      }
      if (!t) continue;
      if (out.length && out[out.length - 1].length + t.length < max) out[out.length - 1] += ` ${t}`;
      else out.push(t);
    }
    return out.length ? out : [String(text)];
  }
  // What's playing now: the show and chapter in the bar, its segment and line lit up.
  // Only touches the page when something changed (the page watches itself).
  function nowPart(x) {
    const lbl = byId('npText');
    const text = x?.show ? `${x.show}${x.chapterTitle ? ` · ${x.chapterTitle}` : ''}` : 'Reading aloud';
    if (lbl && lbl.textContent !== text) lbl.textContent = text;
    const scope = x?.scope ? `[data-ep="${x.scope}"] ` : null;
    const wantSeg = scope && x.chapter != null ? document.querySelector?.(`${scope}.seg[data-chapter="${x.chapter}"]`) : null;
    const wantLine = scope && x.line != null ? document.querySelector?.(`${scope}.tline[data-line="${x.line}"]`) : null;
    all('.seg.playing').forEach((n) => { if (n !== wantSeg) n.classList.remove('playing'); });
    all('.tline.playing').forEach((n) => { if (n !== wantLine) n.classList.remove('playing'); });
    if (wantSeg && !wantSeg.classList.contains('playing')) wantSeg.classList.add('playing');
    if (wantLine && !wantLine.classList.contains('playing')) wantLine.classList.add('playing');
  }
  function stopSpeaking(update = true) { openai.token++; winSpeech.token++; clearInterval(winSpeech.timer); try { openai.audio?.pause(); } catch { /* gone */ } openai.audio = null; synth?.cancel(); voice.playing = null; if (update) listenButtons(); }
  function listenButtons() {
    all('[data-listen]').forEach((b) => {
      const on = voice.playing === b.dataset.listen, label = on ? '■ Stop' : '▶ Listen';
      if (b.textContent !== label) b.textContent = label;
      if (b.getAttribute('aria-pressed') !== String(on)) b.setAttribute('aria-pressed', on);
    });
    const bar = byId('nowPlaying');
    if (bar && bar.hidden !== !voice.playing) bar.hidden = !voice.playing;
    if (!voice.playing) nowPart(null);
    all('[data-ep-play][data-from="0"]').forEach((b) => { const label = voice.playing === `ep:${b.dataset.epPlay}` ? '■ Stop the episode' : '▶ Play the episode'; if (b.textContent !== label) b.textContent = label; });
  }
  const listenBtn = (id) => `<button class="btn quiet listen" type="button" data-listen="${esc(id)}">▶ Listen</button>`;
  const canSpeak = () => !!synth || useOpenAI();

  // ---------- The shows: PressBox's The Take (.onair) and the host's show (.stream) ----------
  // The Rebuttal and The Night Shift are one run of lines each; PressBox's
  // Take has titled segments. The craft (craft.js) gives every episode the
  // same beats, opened by the host, so the host's line that opens a beat
  // starts its chapter.
  const SHOWS = {
    rebuttal: { name: 'The Rebuttal', first: 'The question', marks: [[/number that matters|give us the number/i, 'The number'], [/\breceipts\b/i, 'Receipts'], [/lightning round/i, 'Lightning round'], [/final takes?\b/i, 'The final take']] },
    nightShift: { name: 'The Night Shift', first: 'Best of the stretch', marks: [[/graveyard shift/i, 'The Graveyard Shift'], [/\bthe bet\b/i, 'The bet']] },
  };
  function showSegments(key) {
    const sh = E.shows?.[key], spec = SHOWS[key];
    const host = fullName(String(sh.cast ?? '').split(',')[0]);
    const segs = [{ title: spec.first, lines: [] }];
    let m = 0;
    (sh.lines ?? []).forEach((l, i) => {
      if (fullName(l.speaker) === host) {
        for (let k = m; k < spec.marks.length; k++) if (spec.marks[k][0].test(l.text)) { segs.push({ title: spec.marks[k][1], lines: [] }); m = k + 1; break; }
      }
      segs[segs.length - 1].lines.push({ ...l, i });
    });
    return { host, segs: segs.filter((s) => s.lines.length) };
  }
  function talkShowParts(key, from = 0) {
    const sh = E.shows[key], { name } = SHOWS[key], { host, segs } = showSegments(key);
    const base = { show: name, scope: key };
    const parts = [{ ...base, who: host, role: roleFor(host, 'room'), chapter: 1, chapterTitle: segs[0]?.title, text: `${name}.` }];
    segs.forEach((sg, c) => sg.lines.forEach((l) => parts.push({ ...base, who: fullName(l.speaker), role: roleFor(l.speaker, 'room'), chapter: c + 1, chapterTitle: sg.title, line: l.i, text: l.text })));
    return parts.filter((x) => x.chapter >= Math.max(1, from));
  }
  const speakerColor = (name) => avatarFor(fullName(name)).color ?? 'var(--ink)';
  const tline = (l, i) => `<div class="tline"${i != null ? ` data-line="${i}"` : ''}><b style="color:${speakerColor(l.speaker)}">${esc(l.speaker)}</b><p>${esc(l.text)}</p></div>`;
  function talkShowHtml(key) {
    const sh = E.shows?.[key], { name } = SHOWS[key];
    if (!sh) return `<div class="onair"><div class="onair-hd"><div><span class="live">On air</span><h2>${name}</h2></div></div><div class="seg"><p class="note">${E.errors?.[key] ? `This edition's episode didn't come through: ${esc(E.errors[key])}` : 'This show is turned off in Settings > Budget, or this edition was written before it.'}</p><button class="btn quiet small" data-open-settings>Settings</button>${canRewrite() ? ` <button class="btn quiet small" data-rewrite="${key}">Write this edition's episode</button>` : ''}</div></div>`;
    const { segs } = showSegments(key), audio = canSpeak();
    return `<div class="onair" data-ep="${key}"><div class="onair-hd"><div><span class="live">On air</span><span class="show-name">${name}</span><h2>${esc(sh.subtitle ?? sh.title)}</h2>
        <div class="muted" style="font-size:13px;margin-top:4px">${esc(sh.cast ?? '')}</div></div>
        ${audio ? `<button class="btn episode-btn" type="button" data-ep-play="${key}" data-from="0">▶ Play the episode</button>` : ''}</div>
      ${segs.map((sg, c) => `<div class="seg" data-chapter="${c + 1}"><h3>${esc(sg.title)}${audio ? ` <button class="chapter-btn" type="button" data-ep-play="${key}" data-from="${c + 1}" title="Play from here">▶</button>` : ''}</h3>
        ${sg.lines.map((l) => tline(l, l.i)).join('')}</div>`).join('')}</div>`;
  }

  // The Ten-Day is PressBox's streaming show (showHtml): top clips, who's on,
  // the host's locks, the phones, the full episode, live chat.
  const abbrOf = (team) => Object.keys(NICK).find((a) => String(team ?? '').endsWith(NICK[a])) ?? null;
  let showFull = false;
  // "Thunder 118, Rockets 109 — why; ..." (the desk writes the locks as one note).
  function parseLocks(note) {
    const out = [];
    const re = /([A-Z][\w.' ]*?) (\d{2,3}), ([A-Z][\w.' ]*?) (\d{2,3})\s*[—–-]+\s*([^;]+)/g;
    for (const m of String(note ?? '').matchAll(re)) {
      const team = (nick) => Object.keys(NICK).find((a) => NICK[a].toLowerCase() === nick.trim().toLowerCase().replace(/^the /, '')) ?? null;
      out.push({ winner: m[1].trim(), ws: +m[2], loser: m[3].trim(), ls: +m[4], why: m[5].trim().replace(/\.$/, ''), wa: team(m[1]), la: team(m[3]) });
    }
    return out;
  }
  function tenDaySegments() {
    const sh = E.shows.tenDay, ps = sh.programSegment;
    return [
      { title: 'The open', lines: sh.open ?? [] },
      ...(sh.guests ?? []).map((g) => ({ title: g.name, guest: g, lines: g.lines ?? [] })),
      ...(ps ? [{ title: ps.name, program: true, lines: ps.lines ?? [] }] : []),
      ...((sh.calls ?? []).length ? [{ title: 'The phones', calls: sh.calls }] : []),
      ...(sh.signoff ? [{ title: 'Sign-off', lines: [sh.signoff] }] : []),
    ];
  }
  function tenDayParts() {
    const sh = E.shows.tenDay, host = sh.host ?? 'Jace Rudd', base = { show: 'The Ten-Day', scope: 'tenDay' };
    const parts = [{ ...base, who: host, role: 'streamer', chapter: 1, chapterTitle: 'The open', text: `The Ten-Day. ${sh.title ?? ''}.` }];
    tenDaySegments().forEach((sg, c) => {
      const at = { ...base, chapter: c + 1, chapterTitle: sg.title };
      if (sg.calls) {
        for (const call of sg.calls) for (const l of call.lines ?? []) {
          const caller = l.speaker === call.caller || !CAST[fullName(l.speaker)];
          parts.push({ ...at, who: caller ? call.caller : fullName(l.speaker), role: caller ? 'caller' : roleFor(l.speaker, 'room'), text: l.text });
        }
        return;
      }
      for (const l of sg.lines) parts.push({ ...at, who: fullName(l.speaker), role: roleFor(l.speaker, /crew/i.test(l.speaker) ? 'room' : 'player'), text: l.text });
      if (sg.title === 'The open' && sh.locks?.note) parts.push({ ...at, who: host, role: 'streamer', chapterTitle: 'The locks', text: `My locks. ${sh.locks.note}` });
    });
    return parts;
  }
  function ryanParts() {
    const rs = E.shows.ryanSegment, base = { show: "Ryan's Ten-Day segment", scope: 'ryan' };
    const line = (l) => ({ ...base, who: fullName(l.speaker), role: roleFor(l.speaker, 'player'), text: l.text });
    return [{ ...base, who: 'Jace Rudd', role: 'streamer', text: rs.title }, ...(rs.intro ? [line(rs.intro)] : []),
      ...(rs.qas ?? []).flatMap((qa) => [{ ...base, who: 'Jace Rudd', role: 'streamer', text: qa.q }, { ...base, who: 'Ryan Friend', role: 'player', text: qa.a }]),
      ...(rs.reaction ?? []).map(line), ...(rs.outro ? [line(rs.outro)] : [])];
  }
  function tenDayHtml() {
    const sh = E.shows?.tenDay;
    if (!sh) return `<div class="stream"><div class="stream-hd"><div><span class="live">Live</span><h2>The Ten-Day</h2></div></div><p class="note" style="padding:16px 22px">${E.errors?.tenDay ? `This edition's show didn't come through: ${esc(E.errors.tenDay)}` : 'The Ten-Day is turned off in Settings > Budget, or this edition was written before it.'}</p><p style="padding:0 22px 16px"><button class="btn quiet small" data-open-settings>Settings</button>${canRewrite() ? ' <button class="btn quiet small" data-rewrite="tenDay">Write this edition\'s Ten-Day</button>' : ''}</p></div>`;
    const host = sh.host ?? 'Jace Rudd';
    const colorOf = (team) => { const a = abbrOf(team); return a ? readableColor(a) : 'var(--accent)'; };
    const lower = (g, big = false) => `<div class="l3${big ? ' big' : ''}" style="--tc:${esc(colorOf(g.team))}">${abbrOf(g.team) ? teamChip(abbrOf(g.team)) : ''}<div><b>${esc(g.name)}</b><span>${g.nickname ? `“${esc(g.nickname)}” · ` : ''}${esc(g.team ?? '')}</span></div></div>`;
    const ps = sh.programSegment;
    const locks = parseLocks(sh.locks?.note);
    const chat = [...(sh.guests ?? []).flatMap((g) => (g.chat ?? []).map((t) => ({ t, c: colorOf(g.team), who: g.name }))), ...(ps?.chat ?? []).map((t) => ({ t, c: readableColor(TEAM), who: ps.name }))];
    const callLine = (c) => (c.lines ?? []).find((l) => l.speaker === c.caller || !CAST[fullName(l.speaker)])?.text;
    const ending = { hungup: 'Hung up on', happy: 'Went away happy', polite: 'Polite goodbye' };
    const segs = tenDaySegments();
    return `<section class="stream" data-ep="tenDay">
    <div class="stream-hd"><div><span class="live">Live</span><span class="stream-name">The Ten-Day with ${esc(host)}</span><h2>${esc(sh.title)}</h2>
      <div class="muted" style="font-size:13px;margin-top:4px">Guests: ${(sh.guests ?? []).map((g) => esc(g.name)).join(', ')}</div></div>
      <div class="row-actions">${canSpeak() ? listenBtn('tenDay') : ''}<button class="btn quiet" type="button" data-show-full>${showFull ? 'Hide the full episode' : 'Watch the full episode'}</button></div></div>
    <div class="stream-body">
      <div class="stream-main">
        <div class="kicker" style="margin-bottom:8px">Top clips</div>
        <div class="clips">${(sh.clips ?? []).map((c) => `<div class="clip"><div class="clip-top"><span class="clip-views">▶ ${esc(c.views)} views</span></div><h4>${esc(c.title)}</h4><p>${esc(c.desc)}</p></div>`).join('')}</div>
        <div class="kicker" style="margin:18px 0 8px">On the show this week</div>
        <div class="guests">${(sh.guests ?? []).map((g) => `<div class="guest${abbrOf(g.team) === TEAM ? ' ours' : ''}">${lower(g, true)}</div>`).join('')}${ps ? `<div class="guest ours"><div class="l3 big" style="--tc:${esc(readableColor(TEAM))}">${teamChip(TEAM)}<div><b>${esc(ps.name)}</b><span>The Hornets segment</span></div></div></div>` : ''}</div>
        ${locks.length ? `<div class="kicker" style="margin:18px 0 8px">${esc(host)}'s locks</div>
        <div class="locks">${locks.map((lk, i) => { const st = stanceById(`${E.number}:tenDay:${i}`); return `<div class="lock">${lk.wa ? teamChip(lk.wa) : ''}<div><b>${esc(lk.winner)} ${lk.ws}-${lk.ls}</b><span>over ${esc(lk.loser)}</span><p>${esc(lk.why)}</p>${st ? `<div>${verdictTag(st)}${st.ruling ? ` <span class="muted" style="font-size:12px">${esc(st.ruling.why)}</span>` : ''}</div>` : ''}</div></div>`; }).join('')}</div>`
          : sh.locks?.note ? `<div class="kicker" style="margin:18px 0 8px">${esc(host)}'s locks</div><p class="note">${esc(sh.locks.note)}</p>` : ''}
        ${(sh.calls ?? []).length ? `<div class="kicker" style="margin:18px 0 8px">On the phones</div><div class="calls">${sh.calls.map((c) => `<div class="call"><div class="call-hd" style="margin:0"><span class="call-ico">☎</span><b>${esc(c.caller)}</b></div>${callLine(c) ? `<p>“${esc(callLine(c))}”</p>` : ''}${ending[c.outcome] ? `<p class="muted" style="font-size:12px">${ending[c.outcome]}</p>` : ''}</div>`).join('')}</div>` : ''}
        ${showFull ? `<div class="episode">${segs.map((sg, c) => `<div class="seg" data-chapter="${c + 1}">${sg.guest ? lower(sg.guest, true) : `<h3>${esc(sg.title)}</h3>`}
          ${sg.calls ? sg.calls.map((call) => `<div class="call-hd"><span class="call-ico">☎</span><b>${esc(call.caller)}</b></div>${(call.lines ?? []).map((l) => tline(l)).join('')}`).join('') : sg.lines.map((l) => tline(l)).join('')}</div>`).join('')}</div>` : ''}
      </div>
      ${chat.length ? `<aside class="chat"><div class="chat-hd">Live chat</div>${chat.map((m) => `<div class="msg" style="--tc:${esc(m.c)}"><b>●</b> ${esc(m.t)}</div>`).join('')}</aside>` : ''}
    </div></section>`;
  }
  function renderRyanSegment() {
    const rs = E.shows.ryanSegment;
    const root = el('div', 'panel');
    root.setAttribute?.('data-ep', 'ryan');
    root.appendChild(el('div', 'row-actions', canSpeak() ? listenBtn('ryan') : ''));
    root.appendChild(el('h1', 'hed', rs.title));
    root.appendChild(renderLines([rs.intro]));
    for (const qa of rs.qas) {
      const block = el('div', 'qa-block');
      block.appendChild(el('div', 'label', qa.label));
      block.appendChild(el('div', 'qa-q', 'JACE: ' + qa.q));
      block.appendChild(el('div', 'qa-a', 'RYAN: “' + qa.a + '”'));
      root.appendChild(block);
    }
    root.appendChild(el('p', 'note', rs.rapidFireNote));
    root.appendChild(renderLines(rs.reaction));
    root.appendChild(renderChat(rs.chat));
    root.appendChild(el('p', 'dek', '<b>Clipped:</b> “' + rs.clip + '”'));
    root.appendChild(renderLines([rs.outro]));
    return root;
  }

  // ---------- Receipts (PressBox's stances) and "Who actually won?" ----------
  let RECEIPTS = null, receiptsAt = null;
  const SOURCE_LABEL = { tenDay: 'The Ten-Day', rebuttal: 'The Rebuttal', nightShift: 'The Night Shift' };
  const verdictTag = (s) => `<span class="ruling r-${s.status === 'right' ? 'kept' : s.status === 'wrong' ? 'broken' : 'open'}">${s.status === 'right' ? 'Called it' : s.status === 'wrong' ? 'Busted' : 'Open'}${s.ruling ? ' · by the numbers' : ''}</span>`;
  async function loadReceipts() {
    if (isDemo) { RECEIPTS = { cast: [], stances: [] }; return RECEIPTS; }
    if (RECEIPTS && receiptsAt === E.number) return RECEIPTS;
    try { RECEIPTS = window.boxscore?.receipts ? await window.boxscore.receipts() : await fetch('/api/receipts').then((r) => (r.ok ? r.json() : { cast: [], stances: [] })); }
    catch { RECEIPTS = { cast: [], stances: [] }; }
    receiptsAt = E.number;
    return RECEIPTS;
  }
  const stanceById = (id) => (RECEIPTS?.stances ?? []).find((x) => x.id === id);
  function receiptsPanel() {
    const r = RECEIPTS?.cast ?? [];
    if (!r.length) return `<div class="panel receipts"><h2>Receipts<span class="label">Every take, settled by the numbers</span></h2><p class="note" style="margin:0">${isDemo ? 'Receipts are kept per league.' : 'The cast\'s takes and locks show up here and settle as the games are played.'}</p></div>`;
    const settled = (RECEIPTS.stances ?? []).filter((s) => s.ruling).sort((a, b) => (a.ruling.date < b.ruling.date ? 1 : -1)).slice(0, 3);
    return `<div class="panel receipts"><h2>Receipts<span class="label">All seasons</span></h2>
      ${r.map((p) => `<div class="rcpt"><div class="who"><b>${esc(p.name)}</b><span>${p.right}-${p.wrong}${p.rate != null ? ` · ${p.rate}%` : ''}${p.open ? ` · ${p.open} open` : ''}${p.viewerWins ? ` · ${p.viewerWins} viewer win${p.viewerWins > 1 ? 's' : ''}` : ''}</span></div>
        <div class="rbar"><i class="r" style="flex:${p.right}"></i><i class="w" style="flex:${p.wrong}"></i><i class="o" style="flex:${p.open}"></i></div></div>`).join('')}
      ${settled.length ? `<div class="label" style="margin:12px 0 4px">Just settled</div>${settled.map((s) => `<div class="rset">${verdictTag(s)} <b>${esc(s.name)}</b>: “${esc(s.claim)}”<div class="muted" style="font-size:12px">${esc(s.ruling.why ?? '')}</div></div>`).join('')}` : ''}
      <button class="btn quiet" data-receipts style="margin-top:10px">Every take</button></div>`;
  }
  document.addEventListener?.('click', (e) => {
    if (!e.target.closest?.('[data-receipts]')) return;
    const list = (RECEIPTS?.stances ?? []).slice().reverse();
    openCard('Receipts', `<div class="kicker">Receipts</div><h1 class="hed" style="margin:6px 0 12px">Every take, and how it held up</h1>
      ${list.map((s) => `<div class="rset">${verdictTag(s)} <b>${esc(s.name)}</b> · <span class="label">Edition ${s.edition} · ${esc(SOURCE_LABEL[s.source] ?? s.source)}</span><p style="margin:4px 0">“${esc(s.claim)}”</p><div class="muted" style="font-size:13px">${esc(s.ruling?.why ?? s.progress ?? '')}</div></div>`).join('') || '<p class="note">No takes yet.</p>'}`);
  });
  function verdictHtml(key) {
    const sh = E.shows?.[key];
    if (isDemo || !sh) return '';
    const cast = String(sh.cast ?? '').split(',').map((c) => c.trim()).filter(Boolean);
    const mine = (RECEIPTS?.cast ?? []).filter((p) => p.viewerWins).map((p) => `${esc(p.name)} ${p.viewerWins}`).join(' · ');
    return `<div class="seg verdict-seg"><div class="verdict"><span class="label">Who actually won?</span>${cast.map((n) => `<button class="btn quiet" data-verdict="${esc(n)}" data-verdict-show="${key}" aria-pressed="${sh.userVerdict === n}">${esc(n)}</button>`).join('')}</div>
      <p class="note verdict-note">${sh.userVerdict ? `Your call on this episode: <b>${esc(sh.userVerdict)}</b> won it.${mine ? ` Your picks so far: ${mine}.` : ''} Next paper's show will bring it up.` : "Pick who really won this episode. It goes on the cast's record now, and next paper's show brings it up."}</p>
      ${(sh.takes ?? []).length ? `<div class="label" style="margin:10px 0 4px">On the record from this episode</div>${sh.takes.map((t, i) => { const st = stanceById(`${E.number}:${key}:${i}`); return `<div class="rset">${st ? verdictTag(st) : '<span class="ruling r-open">Not checkable</span>'} <b>${esc(t.by)}</b>: “${esc(t.claim)}”${st ? `<div class="muted" style="font-size:12px">${esc(st.ruling?.why ?? st.progress ?? '')}</div>` : ''}</div>`; }).join('')}` : ''}</div>`;
  }
  document.addEventListener?.('click', async (e) => {
    const b = e.target.closest?.('[data-verdict]');
    if (!b) return;
    const key = b.dataset.verdictShow, name = b.dataset.verdict;
    try {
      if (window.boxscore?.setVerdict) await window.boxscore.setVerdict(E.number, key, name);
      else { const r = await fetch('/api/verdict', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ number: E.number, show: key, name }) }); const x = await r.json().catch(() => ({})); if (!r.ok) throw new Error(x.error ?? `HTTP ${r.status}`); }
      E.shows[key].userVerdict = name;
      RECEIPTS = null; await loadReceipts();
      redrawShows?.();
      toast(`Noted: ${name} won this episode.`);
    } catch (err) { toast(errText(err)); }
  });

  function renderShows() {
    const root = el('div');
    const select = el('div', 'show-select');
    const body = el('div');
    const views = {
      'The Rebuttal': () => el('div', null, talkShowHtml('rebuttal') + verdictHtml('rebuttal')),
      'The Night Shift': () => el('div', null, talkShowHtml('nightShift') + verdictHtml('nightShift')),
      'The Ten-Day': () => el('div', null, tenDayHtml()),
      ...(E.shows?.ryanSegment ? { "Ryan's Ten-Day segment": renderRyanSegment } : {}),
    };
    let active = pref('show', 'The Rebuttal');
    if (!views[active]) active = 'The Rebuttal';
    function draw() {
      select.innerHTML = '';
      for (const name of Object.keys(views)) {
        const tile = el('div', 'show-tile' + (name === active ? ' active' : ''));
        if (name === active) tile.appendChild(el('span', 'on-air', '&#9679; On air'));
        tile.appendChild(el('div', 'show-tile-name', name));
        const cast = el('div', 'show-tile-cast');
        for (const person of SHOW_CAST[name] ?? []) cast.appendChild(avatarEl(person, 'mini-avatar'));
        tile.appendChild(cast);
        tile.onclick = () => { active = name; setPref('show', name); draw(); };
        select.appendChild(tile);
      }
      body.innerHTML = '';
      body.appendChild(views[active]());
      body.appendChild(el('div', 'receipts-wrap', receiptsPanel()));
      listenButtons();
    }
    root.appendChild(select);
    root.appendChild(body);
    draw();
    loadReceipts().then(() => draw());
    redrawShows = draw;
    return root;
  }
  let redrawShows = null;

  // What each Listen button reads.
  function listenSegments(id, btn) {
    if (id === 'tenDay' && E.shows?.tenDay) return tenDayParts();
    if (id === 'ryan' && E.shows?.ryanSegment) return ryanParts();
    // An article: what's on the page, headline to last paragraph, in its writer's voice.
    const art = btn?.closest('[data-cpane], .hero-body, article, .panel');
    if (!art) return [];
    const by = fullName((art.querySelector('.byline')?.textContent ?? '').replace(/^By\s+/i, '').replace(/Add to lore|▶ Listen|■ Stop/g, '').trim());
    const head = art.querySelector('h1');
    const dek = art.querySelector('.dek');
    const paras = [...art.querySelectorAll('.story p, .story blockquote')].map((p) => p.textContent);
    return [{ who: by, role: 'writer', show: head?.textContent?.slice(0, 60), text: [head?.textContent, dek?.textContent].filter(Boolean).join('. ') }, ...paras.map((t) => ({ who: by, role: 'writer', show: head?.textContent?.slice(0, 60), text: t }))];
  }
  // A Listen button next to every story's byline (PressBox's decorateListen).
  let listenCount = 0;
  function decorateListen() {
    if (!canSpeak()) return;
    document.querySelectorAll('.byline').forEach((b) => {
      if (b.querySelector('[data-listen]') || !/^By /.test(b.textContent)) return;
      b.insertAdjacentHTML('beforeend', ' ' + listenBtn(`art:${listenCount++}`));
    });
    listenButtons();
  }
  if (typeof document.addEventListener === 'function') {
    document.addEventListener('click', (e) => {
      const b = e.target.closest?.('[data-listen]');
      if (b) { e.stopPropagation(); if (voice.playing === b.dataset.listen) stopSpeaking(); else speak(listenSegments(b.dataset.listen, b), b.dataset.listen); return; }
      if (e.target.closest?.('#nowPlayingStop')) { stopSpeaking(); return; }
      const ep = e.target.closest?.('[data-ep-play]');
      if (ep) {
        const key = ep.dataset.epPlay, from = Number(ep.dataset.from ?? 0);
        if (voice.playing === `ep:${key}` && from === 0) { stopSpeaking(); return; }
        speak(talkShowParts(key, from), `ep:${key}`);
        return;
      }
      if (e.target.closest?.('[data-show-full]')) { showFull = !showFull; redrawShows?.(); }
    });
    synth?.addEventListener?.('voiceschanged', () => {});
    if (typeof MutationObserver === 'function') new MutationObserver(() => decorateListen()).observe(document.documentElement, { childList: true, subtree: true });
  }

  // PressBox's real Storylines page (web/index.html RENDER.storylines and
  // storyCard()), ported line for line. Left out, each because this project
  // doesn't have what it needs yet: the "On the radar" strip (PressBox's
  // signals engine), the heat sparkline (heat history), "Around the league"
  // (a league-stories desk) and Edit/Close/Add to lore (a storyline ledger to
  // save to) - in demo mode PressBox hides those buttons too.
  let storyFilter = 'active';
  const STORY_STATUS_LABEL = (s) => (s === 'dormant' ? 'gone quiet' : s);
  function storyCard(x, open) {
    const hist = (x.history ?? []).slice().reverse();
    const pills = (games) => games.map((g) => `<span class="pill mini">${esc(g.date)} · ${esc(g.away)} ${g.awayPts}-${g.homePts} ${esc(g.home)}</span>`).join('');
    return `<article class="story-card v2 ${x.status === 'open' || x.status === 'advanced' ? '' : 'quiet'}" data-story="${esc(x.id)}">
    <div class="sc-top"><span class="status">${esc(STORY_STATUS_LABEL(x.status))}</span>${heat(x.heat ?? 1)}<span class="label sc-since">${x.openedIn ? `Since ${esc(x.openedIn)}` : ''}</span></div>
    <h3>${esc(x.title)}</h3><p>${esc(x.summary)}</p>${isDemo ? '' : `<button class="atl" data-add-lore="${esc(x.summary)}" data-lore-kind="Storyline">Add to lore</button>${x.status !== 'resolved' ? ` <button class="atl" data-story-edit="${esc(x.id)}">Edit</button> <button class="atl" data-story-close="${esc(x.id)}">Close</button>` : ''}`}${x.editedByOwner ? ' <span class="label">Edited by you</span>' : ''}
    ${storyEdit?.id === x.id ? `<div class="story-edit">${storyEdit.mode === 'close'
      ? `<label>How it ended (optional)<textarea id="seEnding" maxlength="400" placeholder="e.g. Friend took the rookie lead for good in March."></textarea></label><div class="row"><button class="btn" data-story-save="close">Close the storyline</button><button class="btn quiet" data-story-cancel>Cancel</button></div>`
      : `<label>Title<input id="seTitle" maxlength="120" value="${esc(x.title)}"></label><label>Summary<textarea id="seSummary" maxlength="600">${esc(x.summary ?? '')}</textarea></label><label>What answers it<input id="seNext" maxlength="300" value="${esc(x.next ?? '')}"></label><div class="row"><button class="btn" data-story-save="edit">Save</button><button class="btn quiet" data-story-cancel>Cancel</button></div><p class="note">The writers pick up your version from the next paper.</p>`}</div>` : ''}
    ${x.next ? `<p class="sc-next"><b>${x.status === 'resolved' ? 'How it ended' : 'Next'}</b>${esc(x.next)}</p>` : ''}
    ${(x.teams?.length || x.players?.length) ? `<div class="sc-who">${(x.teams ?? []).slice(0, 6).map((t) => `<span class="tcell">${teamChip(t)}${esc(t)}</span>`).join('')}${(x.players ?? []).slice(0, 5).map((n) => `<span class="pill mini">${esc(n)}</span>`).join('')}</div>` : ''}
    ${hist.length ? `<details ${open ? 'open' : ''}><summary>Timeline · ${hist.length} meeting${hist.length > 1 ? 's' : ''}</summary><ol class="timeline">${hist.map((h) => `<li><span class="label">${esc(h.label)}</span>
        <p>${esc(h.beat)}</p>
        ${pills(h.games ?? [])}</li>`).join('')}</ol></details>` : ''}
  </article>`;
  }
  function renderStorylines() {
    const wrap = el('div');
    const draw = () => {
      const all = Array.isArray(E.storylines) ? E.storylines : [];
      if (!all.length) {
        wrap.innerHTML = `<div class="narrow"><div class="kicker">Storylines</div><h1 class="hed">The season's running stories</h1><p class="note">Storylines open when coverage is written: the writers pick up the events above and follow them edition to edition, season to season.</p></div>`;
        return;
      }
      const groups = { active: all.filter((x) => !x.upcoming && (x.status === 'open' || x.status === 'advanced')), quiet: all.filter((x) => x.status === 'dormant'), resolved: all.filter((x) => x.status === 'resolved'), next: all.filter((x) => x.upcoming && x.status !== 'resolved') };
      const list = (groups[storyFilter] ?? groups.active).slice().sort((a, b) => (b.heatScore ?? (b.heat ?? 0) * 20) - (a.heatScore ?? (a.heat ?? 0) * 20));
      wrap.innerHTML = `<div class="story-page"><div class="kicker">Storylines</div><h1 class="hed" style="margin:6px 0 4px">The season's running stories</h1>
      <p class="dek" style="margin-bottom:14px">Open-ended threads the writers follow edition to edition and season to season. Untouched stories cool off and go quiet.</p>
      <div class="feed-filters" style="margin-top:14px">${[['active', 'Active'], ['quiet', 'Gone quiet'], ['resolved', 'Resolved'], ...(groups.next.length ? [['next', 'Next season']] : [])].map(([k, l]) => `<button data-story-filter="${k}" aria-pressed="${storyFilter === k}">${l} <span>${groups[k].length}</span></button>`).join('')}</div>
      ${list.map((x, i) => storyCard(x, i < 2 && storyFilter === 'active')).join('') || '<p class="note">Nothing here yet.</p>'}</div>`;
      wrap.querySelectorAll('[data-story-filter]').forEach((b) => { b.onclick = () => { storyFilter = b.dataset.storyFilter; draw(); }; });
    };
    // PressBox's storyline editing: Edit / Close open a form on the card.
    wrap.onclick = async (e) => {
      const t = (sel) => e.target.closest?.(sel);
      const ed = t('[data-story-edit]'), cl = t('[data-story-close]'), sv = t('[data-story-save]'), cn = t('[data-story-cancel]');
      if (ed) { storyEdit = { id: ed.dataset.storyEdit, mode: 'edit' }; draw(); return; }
      if (cl) { storyEdit = { id: cl.dataset.storyClose, mode: 'close' }; draw(); return; }
      if (cn) { storyEdit = null; draw(); return; }
      if (!sv || !storyEdit) return;
      const v = (id) => document.getElementById(id)?.value ?? '';
      const patch = sv.dataset.storySave === 'close' ? { close: true, ending: v('seEnding') } : { title: v('seTitle'), summary: v('seSummary'), next: v('seNext') };
      sv.disabled = true;
      try {
        await storyApi(storyEdit.id, patch);
        toast(patch.close ? 'Storyline closed.' : 'Storyline updated. The writers use your version from the next paper.');
        storyEdit = null;
        await boot(E.number); jumpToTab('Storylines');
      } catch (err) { toast(errText(err)); sv.disabled = false; }
    };
    draw();
    return wrap;
  }

  // ---- PressBox's card helpers (web/index.html teamColors/portrait/ring/
  // cardHero/columnChart), literal. No team logos or player photos here, so
  // the crest mark and the photo branch of portrait() never render. ----
  const teamColors = (abbr) => { const [c1, c2] = TEAM_COLORS[abbr] ?? ['#2a3140', '#dfe4ec']; return { c1, c2 }; };
  function portrait(teamAbbr, jersey) {
    const { c1, c2 } = teamColors(teamAbbr);
    return `<div class="portrait" aria-hidden="true" style="--pc1:${esc(c1)};--pc2:${esc(c2)}"><svg viewBox="0 0 120 120"><defs><linearGradient id="pg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${esc(c2)}" stop-opacity=".92"/><stop offset="1" stop-color="${esc(c2)}" stop-opacity=".6"/></linearGradient></defs>
    <circle cx="60" cy="60" r="58" fill="${esc(c1)}" fill-opacity=".55" stroke="${esc(c2)}" stroke-opacity=".6" stroke-width="2"/>
    <path d="M60 22 c14 0 23 10 23 24 c0 14-9 26-23 26 s-23-12-23-26 c0-14 9-24 23-24z" fill="url(#pg)"/>
    <path d="M18 112 c4-24 20-36 42-36 s38 12 42 36z" fill="url(#pg)"/>
    ${jersey != null ? `<text x="60" y="104" text-anchor="middle" font-family="Oswald, Barlow Condensed, sans-serif" font-weight="700" font-size="22" fill="${esc(c1)}">${esc(jersey)}</text>` : ''}</svg></div>`;
  }
  function ring(value, label, stars) {
    const pct = Math.max(0, Math.min(100, value));
    return `<div class="ring" style="--p:${pct}"><div class="rv"><b>${esc(value)}</b><span>${esc(label)}</span></div>${stars ? `<span class="stars">${'★'.repeat(stars)}</span>` : ''}</div>`;
  }
  function cardHero({ teamAbbr, left, kicker = '', title, sub = '', badges = [], right = '' }) {
    const { c1 } = teamColors(teamAbbr);
    return `<div class="card-hero" style="--h1:${esc(c1)}">
    <div class="ch-left">${left}</div>
    <div class="ch-main">${kicker ? `<div class="label ch-kick">${kicker}</div>` : ''}<h1>${title}${sub ? `<span>${sub}</span>` : ''}</h1>
      ${badges.length ? `<div class="ch-badges">${badges.filter(Boolean).map((b) => `<span>${b}</span>`).join('')}</div>` : ''}</div>
    ${right ? `<div class="ch-right">${right}</div>` : ''}</div>`;
  }
  function columnChart(points, { height = 130, label = '', signed = false } = {}) {
    if (!points.length) return '';
    const W = Math.max(560, points.length * 56), padB = 20, padT = 18, band = W / points.length, bw = Math.min(24, band * 0.6);
    const max = Math.max(1, ...points.map((p) => Math.abs(p.v)));
    const neg = signed && points.some((p) => p.v < 0), pos = !signed || points.some((p) => p.v > 0);
    const plot = height - padT - padB, span = neg && pos ? plot / 2 : plot;
    const zero = !neg ? height - padB : !pos ? padT : padT + span;
    const r = 4;
    const bar = (x, v) => {
      const h = Math.max(2, (Math.abs(v) / max) * span), up = v >= 0, y0 = zero, y1 = up ? zero - h : zero + h, rr = Math.min(r, h / 2);
      return up ? `M${x} ${y0} V${y1 + rr} Q${x} ${y1} ${x + rr} ${y1} H${x + bw - rr} Q${x + bw} ${y1} ${x + bw} ${y1 + rr} V${y0} Z`
        : `M${x} ${y0} V${y1 - rr} Q${x} ${y1} ${x + rr} ${y1} H${x + bw - rr} Q${x + bw} ${y1} ${x + bw} ${y1 - rr} V${y0} Z`;
    };
    const top = points.reduce((a, p, i) => (Math.abs(p.v) > Math.abs(points[a].v) ? i : a), 0);
    return `<figure class="colchart"><svg viewBox="0 0 ${W} ${height}" preserveAspectRatio="xMinYMid meet" role="img" aria-label="${esc(label)}">
    <line x1="0" x2="${W}" y1="${zero}" y2="${zero}" class="axis"/>
    ${points.map((p, i) => { const x = i * band + (band - bw) / 2; const cls = signed ? (p.v >= 0 ? 'pos' : 'neg') : 'one';
      return `<g class="col" data-tip="${esc(p.tip)}"><rect x="${i * band}" y="0" width="${band}" height="${height}" fill="transparent"/><path d="${bar(x, p.v)}" class="${cls}"/>
        ${i === top ? `<text x="${x + bw / 2}" y="${p.v >= 0 ? zero - Math.max(2, (Math.abs(p.v) / max) * span) - 5 : zero + Math.max(2, (Math.abs(p.v) / max) * span) + 13}" text-anchor="middle" class="val">${esc(p.label ?? p.v)}</text>` : ''}
        <text x="${x + bw / 2}" y="${height - 5}" text-anchor="middle" class="tick">${esc(p.x)}</text></g>`; }).join('')}
  </svg></figure>`;
  }

  // Player Stats - PressBox's playerCard(key) for the owner's player, as a
  // page instead of a dialog (src/gen/players.js playerCard).
  // PressBox's playerCard(): the Player Stats page and the popup on any name.
  function playerCardHtml(c) {
    const r = c.bio ?? {};
    const parts = c.name.split(' ');
    const draft = r.draft ? `Pick ${r.draft.pick}, ${r.draft.year}` : null;
    const pills = c.season ? [['PPG', c.season.ppg], ['RPG', c.season.rpg], ['APG', c.season.apg], ['SPG', c.season.spg], ['BPG', c.season.bpg], ['MPG', c.season.mpg],
      ['FG%', c.season.fgPct], ['3P%', c.season.tpPct], ['FT%', c.season.ftPct]].filter(([, v]) => v != null) : [];
    const perGame = c.log.map((g) => ({ x: g.date.slice(5), v: g.pts, label: String(g.pts), tip: `${g.date} ${g.home ? 'vs' : 'at'} ${g.opp}: ${g.line}` }));
    return `${cardHero({ teamAbbr: c.team, left: portrait(c.team, r.jersey), kicker: esc(parts.slice(0, -1).join(' ')), title: esc(parts.at(-1)),
        badges: [r.position ? `<b>${esc(r.position)}</b>` : '', r.experience ? esc(r.experience) : '', r.height ? esc(r.height) : '', r.weight ? esc(r.weight) : '', r.jersey != null ? `#${esc(r.jersey)}` : '', `${teamChip(c.team)} ${esc(c.teamName ?? c.team)}`, draft ? esc(draft) : ''],
        right: r.overall != null ? ring(r.overall, 'Overall') : '' })}
      ${perGame.length > 1 ? `<div class="panel-hd" style="margin-top:18px">Points by game<span class="label">${esc(c.year)}</span></div>${columnChart(perGame, { label: `${c.name} points by game` })}` : ''}
      ${r.injury ? `<div class="banner warn"><p>Injured: ${esc(r.injury.type)}${r.injury.days ? ` (${esc(r.injury.days)} days)` : ''}</p></div>` : ''}
      <div class="grid row2" style="margin-top:16px">
        <div class="panel"><h2>Profile</h2>${[['Position', r.position], ['Experience', r.experience], ['Height', r.height], ['Weight', r.weight], ['Born', r.born], ['Draft', r.draft ? `${r.draft.year}, round ${r.draft.round}, pick ${r.draft.pick}` : null], ['Potential', r.potential]]
          .filter(([, v]) => v != null && v !== '').map(([k, v]) => `<div class="kv"><span>${k}</span><b>${esc(v)}</b></div>`).join('') || '<p class="note">No profile details in this export.</p>'}</div>
        <div class="panel"><h2>${esc(c.year)} season<span class="label">${c.gamesPlayed} game${c.gamesPlayed === 1 ? '' : 's'} · ${c.gamesStarted} start${c.gamesStarted === 1 ? '' : 's'}</span></h2>
          ${pills.length ? `<div class="pills">${pills.map(([k, v]) => `<div class="pill"><span>${k}</span><b class="num">${esc(v)}</b></div>`).join('')}</div>` : '<p class="note">No stats yet this season.</p>'}</div></div>
      ${c.log.length ? `<div class="panel" style="margin-top:16px"><h2>Game log</h2><table class="t"><thead><tr><th class="l">Date</th><th class="l">Opponent</th><th class="l">Line</th></tr></thead><tbody>
        ${c.log.map((g) => `<tr><td class="l">${esc(g.date)}</td><td><span class="tn" data-team="${g.opp}">${teamChip(g.opp)}${g.home ? '' : '@ '}${esc(g.opp)}</span></td><td class="l wrap-ok">${esc(g.line)}</td></tr>`).join('')}</tbody></table></div>` : ''}
      ${c.career.length ? `<div class="panel" style="margin-top:16px"><h2>Career<span class="label">From the game's records</span></h2><table class="t"><thead><tr><th class="l">Season</th><th>G</th><th class="l">Stats</th></tr></thead><tbody>
        ${c.career.map((x) => `<tr><td class="l">${esc(x.season)}${x.team && x.team !== c.team ? ` <span class="muted">${esc(x.team)}</span>` : ''}</td><td>${x.games}</td><td class="l wrap-ok">${esc(x.line)}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
  }

  function renderPlayerStats() {
    const c = E.playerCard;
    const page = el('div', 'player-page');
    if (!c) { page.appendChild(el('div', 'panel narrow', '<h2>Player</h2><p class="note">No tracked games yet.</p>')); return page; }
    page.innerHTML = playerCardHtml(c);
    return page;
  }

  // Leaders - PressBox's leadersHtml() (its National leaders page), for the
  // league: src/gen/players.js leagueLeaders, LEADER_GROUPS the same.
  const LEADER_GROUPS = { Offense: ['pts', 'ast', 'tpm', 'min'], Shooting: ['fgPct', 'tpPct', 'ftPct'], Defense: ['reb', 'stl', 'blk', 'orb'] };
  let leaderTab = 'Offense', leaderAll = null;
  function renderLeaders() {
    const wrap = el('div');
    const draw = () => {
      const nl = E.leaders;
      if (!nl?.categories) { wrap.innerHTML = `<div class="panel narrow"><h2>League leaders</h2><p class="note">The league leaders are read from every box score with each sync: every player's season, ranked in ${Object.values(LEADER_GROUPS).flat().length} categories. Sync your save to see them.</p></div>`; return; }
      const card = (key) => {
        const c = nl.categories[key];
        if (!c?.leaders?.length) return '';
        const [top, ...rest] = c.leaders;
        const more = leaderAll === key ? rest : rest.slice(0, 4);
        return `<section class="ldr"><div class="ldr-hd"><h3>${esc(c.label)}</h3><button class="link-btn" type="button" data-leader-all="${esc(key)}">${leaderAll === key ? 'Top 5' : 'Top 10'}</button></div>
        <div class="ldr-body"><div class="ldr-top"><div class="ldr-face" style="--tc:${esc(teamColors(top.team).c1)}">${teamChip(top.team, 'xl')}<span class="ldr-rank">${top.tied ? 'T1' : '1'}</span></div>
          <div class="ldr-name ${top.team === TEAM ? 'mine' : ''}"><b>${esc(top.name)}</b><span>${esc(top.position ?? '')} · ${esc(top.team)}</span></div><div class="ldr-val"><b class="num">${esc(top.value)}</b> <span>${esc(c.unit)}</span></div></div>
          <ol class="ldr-list">${more.map((x) => `<li class="${x.team === TEAM ? 'mine' : ''}"><span class="n">${x.tied ? `T${x.rank}` : x.rank}</span><div><b>${esc(x.name)}</b><span>${esc(x.position ?? '')} · ${esc(x.team)}</span></div><em class="num">${esc(x.value)}</em></li>`).join('')}</ol></div></section>`;
      };
      const mine = nl.ours ?? [];
      wrap.innerHTML = `<div class="leaders-page">
      <div class="ldr-top-bar"><h1>League leaders</h1><span class="ldr-badge">${Object.values(LEADER_GROUPS).flat().length} categories</span><span class="ldr-badge">${(nl.players ?? 0).toLocaleString('en-US')} players</span><p class="note">Per game, from every box score · 70% of team games to qualify · ties share a rank</p></div>
      ${mine.length ? `<div class="ldr-ours"><h2>Hornets in the league top 25</h2><ol>${mine.slice(0, 16).map((x) => `<li><span class="n">${x.tied ? 'T' : ''}${x.rank}</span><div><b>${esc(x.name)}</b> <span>${esc(x.label)}</span></div><em class="num">${esc(x.value)}</em></li>`).join('')}</ol></div>` : ''}
      <div class="ldr-tabs">${Object.keys(LEADER_GROUPS).map((g) => `<button class="${g === leaderTab ? 'on' : ''}" data-leader-tab="${esc(g)}">${esc(g)}</button>`).join('')}</div>
      <div class="ldr-grid">${LEADER_GROUPS[leaderTab].map(card).join('')}</div></div>`;
    };
    wrap.onclick = (e) => {
      const t = e.target.closest?.('[data-leader-tab]'), a = e.target.closest?.('[data-leader-all]');
      if (t) { leaderTab = t.dataset.leaderTab; leaderAll = null; draw(); }
      if (a) { leaderAll = leaderAll === a.dataset.leaderAll ? null : a.dataset.leaderAll; draw(); }
    };
    draw();
    return wrap;
  }

  // A writers' ladder - PressBox's "Heisman watch" panel (The Wire's rail):
  // rank, chip, name, team · position, the case, and the move since the last
  // edition's ladder (src/pipeline.js sets lastRank; null = new to the board).
  function ladderHtml(key, title) {
    const ladder = E.awards?.[key];
    if (!ladder?.entries?.length) return '';
    const rows = ladder.entries.map((h) => {
      const mv = h.lastRank == null ? '<span class="mv up">NEW</span>' : h.lastRank > h.rank ? `<span class="mv up">▲${h.lastRank - h.rank}</span>` : h.lastRank < h.rank ? `<span class="mv dn">▼${h.rank - h.lastRank}</span>` : '<span class="muted">–</span>';
      return `<div class="mvline${h.team === TEAM ? ' mine' : ''}"${pdata(h.name)}><span class="n">${h.rank}</span>${teamChip(h.team)}<div class="who"><b>${esc(h.name)}</b><span>${esc(h.team)}${h.position ? ` · ${esc(h.position)}` : ''}</span>${h.blurb ? `<div class="muted" style="font-size:13px;margin-top:3px">${esc(h.blurb)}</div>` : ''}</div>${mv}</div>`;
    }).join('');
    return `<div class="panel"><h2>${title}<span class="label">${esc(ladder.byline)}'s ranking</span></h2>${rows}</div>`;
  }

  // PressBox's awardsHtml(): this season's winners once the save announces them.
  function seasonAwardsHtml() {
    const w = E.seasonAwards;
    if (!w) return '';
    const row = (x) => `<div class="wa-row${x.ours ? ' mine' : ''}"${pdata(x.name)}>${x.team ? teamChip(x.team) : ''}<div><b>${esc(x.label)}</b><div class="muted" style="font-size:13px">${esc(x.name)}${x.position ? ` · ${esc(x.position)}` : ''}${x.team ? ` · ${esc(x.team)}` : ''}</div></div></div>`;
    const nat = w.national.slice().sort((a, b) => b.ours - a.ours).map(row).join('');
    const team = w.teams.map((g) => `<div class="label" style="margin-top:12px">${esc(g.label)}</div><div class="wa-chips">${g.players.map((p) => `<span${pdata(p.name)}><b>${esc(p.name)}</b> <span class="muted">${esc(p.position ?? '')}</span></span>`).join('')}</div>`).join('');
    return `<section class="panel wa"><h2>The awards<span class="label">Announced · from your save</span></h2>${nat}${w.teams.length ? '<div class="label" style="margin-top:14px">The Hornets\' honors</div>' : ''}${team}</section>`;
  }

  // PressBox's honorsHtml() ("Program honors"): every award won in a Hornets
  // uniform, season by season (src/gen/honors.js franchiseHonors).
  function honorsHtml() {
    const honors = E.honors ?? [];
    if (!honors.length) return '';
    const seasons = [...new Set(honors.map((a) => a.season))].sort((a, b) => b.localeCompare(a));
    const person = (x) => `<div class="honor ${x.big ? 'gold' : ''}"${x.onRoster ? pdata(x.name) : ''}><span class="avatar">${esc(x.name[0] ?? '?')}</span>
      <div><b>${esc(x.name)}</b>${x.position ? ` <span class="muted">${esc(x.position)}</span>` : ''}${x.onRoster ? '<span class="label" style="display:block;color:var(--accent);margin-top:2px">Still on the roster</span>' : ''}
      <div class="honor-list">${x.list.map((a) => `<span class="${a.award === 'MVP' ? 'trophy' : ''}">${a.award === 'MVP' ? '🏆 ' : ''}${esc(a.label)}</span>`).join('')}</div></div></div>`;
    const group = (list) => { const m = new Map(); for (const a of list) (m.get(a.name) ?? m.set(a.name, { name: a.name, position: a.position, onRoster: a.onRoster, big: false, list: [] }).get(a.name)).list.push(a); for (const x of m.values()) x.big = x.list.some((a) => a.big); return [...m.values()].sort((x, y) => y.big - x.big || y.list.length - x.list.length); };
    return `<div class="panel" id="honors" style="margin-top:16px"><h2>Franchise honors<span class="label">${honors.length} award${honors.length === 1 ? '' : 's'} since ${esc(seasons.at(-1))}</span></h2>
    ${seasons.map((y) => `<div class="honor-season"><div class="hs-year">${Number(y.slice(0, 4)) + 1}<small>${esc(y)} season</small></div><div class="honor-grid">${group(honors.filter((a) => a.season === y)).map(person).join('')}</div></div>`).join('')}
  </div>`;
  }

  // PressBox's recordsHtml() (its Program page): the chase, then the record
  // book by scope and the team's marks (src/gen/records.js), since the archive began.
  function recordsHtml() {
    const r = E.records;
    if (!r) return '';
    const pctOf = (c) => Math.min(100, Math.round((c.current / c.target) * 100));
    const who = (x) => `<b${x.current ? pdata(x.name) : ''}>${esc(x.name)}</b>${x.current ? '' : ' <span class="muted" style="font-size:12px">(former)</span>'}`;
    const table = (scope) => `<div class="panel"><h2>${SCOPE_LABEL[scope]}</h2><table class="t rec-t"><tbody>${r.records.filter((x) => x.scope === scope).map((x) => {
      const fresh = r.broken.some((b) => b.stat === x.stat && b.scope === scope);
      return `<tr class="${fresh ? 'me' : ''}"><td>${esc(x.label)}</td><td class="num b">${x.value}</td><td>${who(x)}${fresh ? ' <span class="keytag">New</span>' : ''}${x.inProgress ? ' <span class="muted" style="font-size:11px">· active</span>' : ''}</td><td class="muted">${scope === 'career' ? '' : scope === 'game' ? `${esc(shortDate(x.date))}${x.opponent ? ` vs ${esc(x.opponent)}` : ''}` : esc(x.season ?? '')}</td></tr>`; }).join('')}</tbody></table></div>`;
    const chases = r.chases.length ? `<div class="panel"><h2>The chase<span class="label">Current players</span></h2><div class="chases">${r.chases.map((c) => `<div class="chase"><div class="ch-top"><b${pdata(c.name)}>${esc(c.name)}</b><span class="muted">${esc(c.label)} · ${c.scope}</span></div>
        <div class="ch-bar"><i style="width:${pctOf(c)}%"></i></div><div class="ch-bot"><span class="num"><b>${c.current}</b> / ${c.target}</span><span>${c.kind === 'record' ? `Record: ${esc(c.holder)}${c.holderSeason && c.scope === 'season' ? ` (${esc(c.holderSeason)})` : ''}` : 'Milestone'}</span><span class="num">${c.need} to go${c.pace ? ` · pace ${c.pace}` : ''}</span></div></div>`).join('')}</div></div>` : '';
    const team = `<div class="panel"><h2>Team</h2><table class="t rec-t"><tbody>${r.teamRecords.map((t) => `<tr class="${t.isNew ? 'me' : ''}"><td>${esc(t.label)}</td><td class="num b">${t.value}</td><td>${esc(t.detail ?? '')}${t.opponent ? ` vs ${esc(t.opponent)}` : ''}${t.isNew ? ' <span class="keytag">New</span>' : ''}${t.inProgress ? ' <span class="muted" style="font-size:11px">· active</span>' : ''}</td><td class="muted">${esc(t.season)}</td></tr>`).join('')}
        <tr><td>Record since ${esc(r.since)}</td><td class="num b">${r.totals.w}-${r.totals.l}</td><td>Current streak: ${r.current.streak ? `W${r.current.streak}` : '–'}</td><td></td></tr></tbody></table></div>`;
    return `<section class="records" id="records"><h2 class="wa-title" style="margin-top:28px">Hornets records<span class="muted" style="font:400 13px var(--sans);text-transform:none;margin-left:10px">Since ${esc(r.since)}, from every game the paper has archived. The archive doesn't know the franchise's history before that.</span></h2>
      ${chases}<div class="grid rec-grid" style="margin-top:16px">${table('game')}${table('season')}${table('career')}${team}</div></section>`;
  }

  // ---- The Season tab - PressBox's seasonHtml / nextSeasonHtml / pbAwardsHtml (web/index.html) ----
  let seasonPick = null;
  async function seasonApi(fn, ...args) {
    const b = window.boxscore;
    if (b?.[fn]) return b[fn](...args);
    const [season, opts] = args;
    const r = fn === 'seasonReview' && !opts ? await fetch(`/api/season${season ? `?season=${encodeURIComponent(season)}` : ''}`)
      : await fetch({ seasonReview: '/api/season', seasonAwards: '/api/seasonawards', nextSeason: '/api/nextseason', carryStorylines: '/api/carry', openNextSeason: '/api/carry' }[fn], { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(fn === 'carryStorylines' || fn === 'openNextSeason' ? { season, picks: opts, next: fn === 'openNextSeason' } : { season, ...opts }) });
    const x = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(x.error ?? `HTTP ${r.status}`);
    return x;
  }
  const verdictOf = (r) => (r.champion?.winner === r.team ? 'NBA champions' : r.complete ? 'Season complete' : `In progress · ${r.remaining} game${r.remaining === 1 ? '' : 's'} left`);
  function nextSeasonHtml(r) {
    if (!r.complete || isDemo) return '';
    const y = r.nextSeason, ns = r.next;
    const pick = ns?.storylines?.length ? `${['team', 'league'].map((scope) => { const list = ns.storylines.map((s, i) => [s, i]).filter(([s]) => (s.scope === 'league') === (scope === 'league')); return list.length ? `<h3 class="label" style="margin-top:12px">${scope === 'team' ? esc(teamFullName(r.team)) : 'Around the league'}</h3>${list.map(([s, i]) => { const done = (ns.opened ?? []).includes(i); return `<label class="check" style="display:flex;gap:10px;align-items:flex-start;margin:8px 0"><input type="checkbox" data-next="${i}" ${done ? 'checked disabled' : 'checked'}><span><b>${esc(s.title)}</b>${done ? ' <span class="keytag">Opened</span>' : ''}<div class="muted" style="font-size:13px">${esc(s.why)}</div>${s.watch ? `<div class="muted" style="font-size:12px">Watch: ${esc(s.watch)}</div>` : ''}</span></label>`; }).join('')}` : ''; }).join('')}
      ${ns.storylines.some((_, i) => !(ns.opened ?? []).includes(i)) ? `<button class="btn" data-next-go="${esc(r.season)}">Open the ticked storylines in ${esc(y)}</button>` : ''}` : '';
    return `<div class="panel" style="margin-top:16px"><h2>Headed into ${esc(y)}</h2>
      ${pick || `<p class="note">${r.canPropose ? `Propose the storylines headed into ${esc(y)}: the Hornets' and the league's, from the season, the standings and the season in review's carry-over picks (about $0.05).` : `The ${esc(r.season)} season is behind you.`}</p>`}
      ${r.canPropose && HAS_KEY ? `<textarea id="nextNote" maxlength="600" placeholder="Direction (optional): e.g. More on the East contenders. A storyline about the bench." style="width:100%;min-height:50px;margin-top:8px;background:var(--bg);color:var(--ink);border:1px solid var(--line);border-radius:8px;padding:8px;font:inherit"></textarea>
        <button class="btn ${pick ? 'quiet' : ''}" data-next-write="${esc(r.season)}" style="margin-top:8px">${pick ? 'Propose them again' : `Propose the storylines headed into ${esc(y)}`}</button>` : ''}</div>`;
  }
  function pbAwardsHtml(r) {
    const a = r.pbAwards;
    if (!a) return '';
    const nat = a.stored?.national;
    const voter = (id) => ({ beat: 'Priya Sandoval', notebook: 'Theo Whitfield', column: 'Dorian Fairbanks', nadia: 'Nadia Brightwater', dana: 'Dana Whitlock', rodney: 'Rodney Albrecht', simone: 'Simone Batiste', gil: 'Gil Ferraro', tmab: 'Terrance "T-Mab" Mabry', benny: 'Benny Okonkwo', lukas: 'Lukas Sorensen', jace: 'Jace Rudd' }[id] ?? id);
    const list = nat?.results ?? a.finalists?.awards?.map((x) => ({ ...x, finalists: x.finalists.map((f, i) => ({ ...f, n: i + 1 })) })) ?? [];
    const card = (x) => `<div class="stat-row" style="display:block"><div class="label" style="margin-bottom:4px">${esc(x.label)}</div>
      ${x.finalists.map((f) => `<div style="display:flex;gap:8px;align-items:baseline;${nat && x.winner === f.n ? 'color:var(--accent)' : ''}"><b>${nat && x.winner === f.n ? '★ ' : ''}${esc(f.name)}</b><span class="muted" style="font-size:13px">${esc(f.position ?? '')} · ${esc(f.team)}${f.stats ? ` · ${esc(f.stats)}` : ''}</span>${nat ? `<span class="muted" style="margin-left:auto;font-size:12px;white-space:nowrap" title="${esc(`${f.votes} of 12 first-place votes`)}"><span class="aw-bar${x.winner === f.n ? ' win' : ''}" style="width:${Math.max(2, f.votes * 6)}px"></span>${f.votes}</span>` : ''}</div>`).join('')}
      ${x.presentation ? `<p style="margin:6px 0 0">${esc(x.presentation)}</p>` : ''}${x.voice?.text ? `<p class="muted" style="margin:4px 0 0">${esc(voter(x.voice.speaker))}: "${esc(x.voice.text)}"</p>` : ''}</div>`;
    const natHtml = `<div class="panel"><h2>The Box Score awards<span class="label">${nat ? 'Voted by the panel' : 'Finalists'}</span></h2>
      ${nat?.intro ? `<p>${esc(nat.intro)}</p>` : `<p class="note">The paper's own awards, separate from the game's: finalists from the season's numbers and the team's record, then the 12-voter panel (the whole cast) picks the winners${r.complete ? '' : ' once the season is over'}.</p>`}
      ${list.map(card).join('') || '<p class="note">No season lines archived for this season yet.</p>'}
      ${!isDemo && list.length && HAS_KEY && r.complete ? `<button class="btn${nat ? ' quiet' : ''}" data-pb-vote="${esc(r.season)}" style="margin-top:8px">${nat ? 'Vote again' : 'Run the vote'}</button>` : ''}</div>`;
    const team = a.stored?.team;
    const picks = team?.picks ?? {};
    const opts = (cur) => `<option value="">-</option>${a.candidates.map((c) => `<option ${c.name === cur ? 'selected' : ''} value="${esc(c.name)}">${esc(c.name)} (${esc(c.position ?? '-')}${c.stats ? `: ${esc(c.stats)}` : ''})</option>`).join('')}`;
    const teamHtml = `<div class="panel"><h2>Hornets team awards<span class="label">Your picks</span></h2>
      <p class="note">The room's awards: you pick the winners. Add a line of Ryan Friend's if you like: the banquet story quotes it word for word, and it's the only thing he says.</p>
      ${a.teamAwards.map((aw) => `<div class="stat-row" style="display:block"><div class="label" style="margin-bottom:4px">${esc(aw.label)}</div>
        <select data-ta="${aw.id}" style="width:100%" ${isDemo ? 'disabled' : ''}>${opts(picks[aw.id]?.name)}</select>
        <input data-ta-note="${aw.id}" maxlength="300" placeholder="Ryan Friend's words (optional)" value="${esc(picks[aw.id]?.note ?? '')}" style="width:100%;margin-top:4px;box-sizing:border-box;background:var(--bg);color:var(--ink);border:1px solid var(--line);border-radius:8px;padding:6px 8px" ${isDemo ? 'disabled' : ''}></div>`).join('')}
      ${isDemo ? '' : `<button class="btn" data-ta-save="${esc(r.season)}" style="margin-top:8px">Hand them out</button>`}
      ${team?.story ? `<div style="margin-top:14px"><h3 style="margin:0">${esc(team.story.headline)}</h3><p class="dek" style="margin:4px 0">${esc(team.story.dek)}</p>${team.story.paragraphs.map((x) => `<p>${esc(x)}</p>`).join('')}</div>` : ''}</div>`;
    return `<div class="grid row2" style="margin-top:16px">${natHtml}${teamHtml}</div>`;
  }
  function seasonHtml(r) {
    const rec = (x) => (x ? `${x.w}-${x.l}` : '-');
    const tile = (k, v) => `<div class="pill"><b class="num">${v}</b><span>${k}</span></div>`;
    const piece = r.written?.piece;
    const us = teamFullName(r.team);
    const champs = r.champion?.winner === r.team;
    const carriedFor = (i, c) => r.carriedStories.find((x) => x.proposalIndex === i && x.id.startsWith('carry-')) ?? r.carriedStories.find((x) => x.title === c.title || x.originalTitle === c.title);
    return `
    <div class="rival-pick">${r.seasons.map((y) => `<button class="rp ${y === r.season ? 'on' : ''}" data-season="${esc(y)}">${esc(y)}</button>`).join('')}</div>
    <div class="panel rival-hero">
      <div class="label">${esc(r.season)} season${r.complete ? '' : ' so far'}</div>
      <h1 class="hed">${esc(us)} ${rec(r.record)}${champs ? ', NBA champions' : ''}</h1>
      <p class="dek">${esc(verdictOf(r))}.${r.champion && !champs ? ` Champion: ${esc(teamFullName(r.champion.winner) ?? r.champion.winner)}${r.champion.series ? ` (${esc(r.champion.series)})` : ''}.` : ''}${r.champion?.finalsMvp ? ` Finals MVP: ${esc(r.champion.finalsMvp)}.` : ''}</p>
      <div class="pills">${tile('Record', rec(r.record))}${tile('Home', rec(r.home))}${tile('Road', rec(r.away))}${r.confRank ? tile(`${esc(String(r.conference).replace(/ern Conference$|ern$/, ''))} rank`, ordinal(r.confRank)) : ''}${tile('Within 5', rec(r.close))}${tile('Best streak', `W${r.streaks.longestWin}`)}${r.points ? tile('Points', `${r.points.us}-${r.points.them}`) : ''}</div>
    </div>
    ${piece ? `<article class="panel" style="margin-top:16px"><h1 class="hed">${esc(piece.headline)}</h1><p class="dek">${esc(piece.dek)}</p><div class="byline">By ${esc(piece.byline)}${r.written.complete ? '' : ' · written before the season ended'}</div>
      <div class="story">${piece.paragraphs.map((p) => `<p>${esc(p)}</p>`).join('')}</div>
      <div class="grid row4" style="margin-top:16px">${piece.grades.map((g) => `<div class="pill" style="min-width:0"><b class="num">${esc(g.grade)}</b><span>${esc(g.unit)}</span><p class="note" style="margin-top:6px">${esc(g.why)}</p></div>`).join('')}</div>
      <div class="grid row2" style="margin-top:16px"><div><h2>Turning point</h2><p><b>${esc(shortDate(piece.turningPoint.date) ?? piece.turningPoint.date)}, ${esc(piece.turningPoint.opponent)}.</b> ${esc(piece.turningPoint.why)}</p></div><div><h2>MVP</h2><p><b>${esc(piece.mvp.name)}.</b> ${esc(piece.mvp.why)}</p></div></div>
      <h2 style="margin-top:12px">Next year</h2><p>${esc(piece.lookAhead)}</p>
      ${piece.storylineEndings?.length ? `<h2 style="margin-top:12px">How the storylines ended</h2>${piece.storylineEndings.map((e) => `<p><b>${esc(e.title)}.</b> ${esc(e.ending)}</p>`).join('')}` : ''}
      ${piece.carryForward?.length ? `<div class="panel" style="margin-top:12px"><h2>Carry into ${esc(r.nextSeason)}</h2><p class="note">Storylines the beat writer thinks aren't finished. Tick the ones to open as next season's first storylines; the rest close with the season.</p>
        ${piece.carryForward.map((c, i) => { const done = (r.written.carried ?? []).includes(i); const st = done ? carriedFor(i, c) : null; return `<label class="check" style="display:flex;gap:10px;align-items:flex-start;margin:8px 0"><input type="checkbox" data-carry="${i}" ${done ? 'checked disabled' : ''}><span><b>${esc(st?.title ?? c.title)}</b>${done ? ` <span class="keytag">Carried</span>${st && !isDemo ? (st.status === 'resolved' ? ' <span class="muted">Closed</span>' : ` <button class="btn quiet small" data-carry-edit="${esc(st.id)}">Edit</button><button class="btn quiet small" data-carry-edit="${esc(st.id)}" data-mode="close">Close</button>`) : ''}` : ''}<div class="muted" style="font-size:13px">${esc(st?.summary ?? c.why)}</div></span></label>`; }).join('')}
        ${piece.carryForward.some((_, i) => !(r.written.carried ?? []).includes(i)) && !isDemo ? `<button class="btn" data-carry-go="${esc(r.season)}">Carry the ticked ones into ${esc(r.nextSeason)}</button>` : ''}</div>` : ''}
      ${r.written.verification?.cut?.length ? `<p class="note">The copy desk cut ${r.written.verification.cut.length} sentence${r.written.verification.cut.length > 1 ? 's' : ''} it couldn't check against the archive.</p>` : ''}
    </article>` : ''}
    ${nextSeasonHtml(r)}
    ${HAS_KEY && !isDemo ? `<div class="panel" style="margin-top:16px"><h2>${piece ? 'Rewrite the season in review' : 'Write the season in review'}</h2>
      <p class="note">Priya Sandoval's long read on the year: the verdict, the turning point, unit grades, the MVP and what's next. One call, about $0.15, fact-checked against the archive like the rest of the paper.${r.complete ? '' : " The season isn't over, so it's written as the season so far."}</p>
      <textarea id="reviewNote" maxlength="600" placeholder="Direction (optional): e.g. Be harsher on the defense. Make it about the road trips." style="width:100%;min-height:60px;margin-top:8px;background:var(--bg);color:var(--ink);border:1px solid var(--line);border-radius:8px;padding:8px;font:inherit"></textarea>
      <button class="btn" data-write-review="${esc(r.season)}" style="margin-top:8px">${piece ? 'Rewrite it' : 'Write it'}</button></div>` : ''}
    <div class="panel" style="margin-top:16px"><h2>Results</h2><div style="overflow-x:auto"><table class="t rival-games"><thead><tr><th>Date</th><th>Opponent</th><th>Result</th></tr></thead><tbody>
      ${r.games.map((g) => `<tr><td class="b">${esc(shortDate(g.date) ?? g.date)}${g.stage && !/regular/i.test(g.stage) ? `<div class="muted">${esc(g.stage)}</div>` : ''}</td><td>${g.site === 'home' ? 'vs' : 'at'} ${teamChip(g.opponent)} ${esc(g.opponentName)}</td><td class="b"><span class="res ${g.won ? 'W' : 'L'}">${g.won ? 'W' : 'L'}</span> ${g.us}-${g.them}${g.ot ? ` <span class="muted">${g.ot > 1 ? `${g.ot}OT` : 'OT'}</span>` : ''}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">No games archived for this season.</td></tr>'}
    </tbody></table></div></div>
    <div class="grid row2" style="margin-top:16px">
      <div class="panel"><h2>Season leaders</h2>${r.leaders.map((x) => `<div class="stat-row"><span class="k">${esc(x.label)}</span><span style="text-align:right"><b>${esc(x.name)}</b> <span class="muted">${esc(x.position ?? '')}</span><div class="muted" style="font-size:13px">${esc(x.line)}</div></span></div>`).join('') || '<p class="note">No player lines archived for this season.</p>'}</div>
      <div class="panel"><h2>The game's awards</h2>${[...(r.awards.national ?? []).filter((a) => a.ours), ...(r.awards.teams ?? []).flatMap((g) => g.players.map((p) => ({ label: g.label, name: p.name, position: p.position })))].map((a) => `<div class="stat-row"><span>${esc(a.label)}</span><span><b>${esc(a.name)}</b> <span class="muted">${esc(a.position ?? '')}</span></span></div>`).join('') || `<p class="note">${r.complete ? 'No league awards for the Hornets this season.' : 'Awards are handed out after the season.'}</p>`}</div>
    </div>
    ${pbAwardsHtml(r)}
    ${r.storylines.length || r.ryanWords.length || r.cast.length ? `<div class="panel" style="margin-top:16px"><h2>The year in The Box Score</h2>
      ${r.ryanWords.slice(-4).map((k) => `<div class="stat-row" style="display:block"><div class="muted" style="font-size:12px">${esc(k.label ?? 'Press room')} · asked "${esc(k.question)}"</div><blockquote class="pull" style="margin:6px 0"><p>${esc(k.answer)}</p></blockquote></div>`).join('')}
      ${r.storylines.map((x) => `<div class="stat-row"><span><b>${esc(x.title)}</b></span><span class="muted">${esc(STORY_STATUS_LABEL(x.status))}</span></div>`).join('')}
      ${r.cast.length ? `<div class="stat-row"><span class="k">The cast's takes</span><span>${r.cast.map((c) => `${esc(c.name)} ${c.right}-${c.wrong}${c.open ? ` (${c.open} open)` : ''}`).join(' · ')}</span></div>` : ''}
    </div>` : ''}`;
  }
  function renderSeason() {
    const wrap = el('div', 'season-page');
    let busy = null;
    const load = async () => {
      if (isDemo) { wrap.innerHTML = '<div class="panel narrow"><p class="note">The season in review is built from your league archive. Point Settings at your exports.</p></div>'; return; }
      wrap.innerHTML = '<p class="note">Loading the season…</p>';
      try { wrap.innerHTML = seasonHtml(await seasonApi('seasonReview', seasonPick)); }
      catch (err) { wrap.innerHTML = `<div class="panel narrow"><p class="note">${esc(errText(err))}</p></div>`; }
    };
    const working = (b, text) => { busy = b; b.disabled = true; b.dataset.was = b.textContent; b.textContent = text; };
    const done = () => { if (busy) { busy.disabled = false; busy.textContent = busy.dataset.was; busy = null; } };
    wrap.onclick = async (e) => {
      const at = (sel) => e.target.closest?.(sel);
      const pick = at('[data-season]');
      if (pick) { seasonPick = pick.dataset.season; load(); return; }
      const ce = at('[data-carry-edit]');
      if (ce) { e.preventDefault(); storyEdit = { id: ce.dataset.carryEdit, mode: ce.dataset.mode === 'close' ? 'close' : 'edit' }; storyFilter = 'next'; jumpToTab('Storylines'); return; }
      try {
        const w = at('[data-write-review]');
        if (w) { working(w, 'Writing…'); toast('Writing the season in review…'); await seasonApi('seasonReview', w.dataset.writeReview, { write: true, note: wrap.querySelector('#reviewNote')?.value ?? '' }); toast('The season in review is written.'); return load(); }
        const cg = at('[data-carry-go]');
        if (cg) {
          const picks = [...wrap.querySelectorAll('[data-carry]')].filter((x) => x.checked && !x.disabled).map((x) => Number(x.dataset.carry));
          if (!picks.length) return toast('Tick at least one storyline to carry over.');
          working(cg, 'Carrying…');
          const out = await seasonApi('carryStorylines', cg.dataset.carryGo, picks);
          toast(`Carried into next season: ${out.added.join('; ') || 'already there'}.`); await boot(E.number); return;
        }
        const nw = at('[data-next-write]');
        if (nw) { working(nw, 'Proposing…'); await seasonApi('nextSeason', nw.dataset.nextWrite, { write: true, note: wrap.querySelector('#nextNote')?.value ?? '' }); toast("Next season's storylines are proposed."); return load(); }
        const ng = at('[data-next-go]');
        if (ng) {
          const picks = [...wrap.querySelectorAll('[data-next]')].filter((x) => x.checked && !x.disabled).map((x) => Number(x.dataset.next));
          if (!picks.length) return toast('Tick at least one storyline.');
          working(ng, 'Opening…');
          const out = await seasonApi('openNextSeason', ng.dataset.nextGo, picks);
          toast(`Opened for next season: ${out.added.join('; ') || 'already open'}.`); await boot(E.number); return;
        }
        const v = at('[data-pb-vote]');
        if (v) { working(v, 'The panel is voting…'); await seasonApi('seasonAwards', v.dataset.pbVote, { vote: true }); toast('The votes are in.'); return load(); }
        const t = at('[data-ta-save]');
        if (t) {
          const picks = {};
          wrap.querySelectorAll('[data-ta]').forEach((sel) => { if (sel.value) picks[sel.dataset.ta] = { name: sel.value, note: wrap.querySelector(`[data-ta-note="${sel.dataset.ta}"]`)?.value ?? '' }; });
          if (!Object.keys(picks).length) return toast('Pick at least one winner.');
          working(t, HAS_KEY ? 'Writing up the banquet…' : 'Saving…');
          await seasonApi('seasonAwards', t.dataset.taSave, { picks }); toast(HAS_KEY ? 'Handed out, and the banquet story is written.' : 'Handed out.'); return load();
        }
      } catch (err) { toast(errText(err)); done(); }
    };
    load();
    return wrap;
  }

  function renderAwards() {
    const root = el('div');
    const ladders = ladderHtml('mvpLadder', 'MVP ladder') + ladderHtml('rookieLadder', 'Rookie ladder');
    root.innerHTML = `${ladders ? `<div class="grid row2">${ladders}</div>` : '<div class="panel"><p class="note">The MVP and Rookie ladders start with the third edition, once there\'s enough of the season to rank.</p></div>'}
      ${seasonAwardsHtml() ? `<div style="margin-top:16px">${seasonAwardsHtml()}</div>` : ''}${honorsHtml()}${recordsHtml()}`;
    return root;
  }

  // ---- The lore editor - PressBox's loreHtml() (web/index.html). Everything
  // the save can't know: canon facts (each tagged with a season, so earlier
  // pieces never see later facts), Ryan's background and the owner's account,
  // the recurring cast, and details still being settled. Saved through
  // src/lore.js (data/lore.json); every desk reads it from the next edition.
  // With no app or server (the bundled sample), the sample's own lore shows,
  // read-only. ----
  const loreEd = { data: null, loading: false, dirty: false, filter: '', tab: 'canon', msg: '' };
  const loreApi = {
    async get() {
      if (window.boxscore?.getLore) return window.boxscore.getLore();
      try { const r = await fetch('/api/lore'); if (r.ok) return await r.json(); } catch { /* no server */ }
      return { ...(window.EDITION?.lore ?? {}), demo: true };
    },
    async save(d) {
      if (window.boxscore?.saveLore) return window.boxscore.saveLore(d);
      const r = await fetch('/api/lore', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(d) });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error ?? 'Could not save the lore.');
      return body;
    },
  };
  const LORE_KINDS = ['Fact', 'Event', 'Person', 'Relationship', 'On the record', 'Storyline'];
  // ---------- Lore picks: what this paper created, ready to make canon ----------
  const lorePending = () => (E?.loreCandidates?.items ?? []).filter((c) => !c.status);
  async function loreCall(path, body) {
    const b = window.boxscore;
    if (path === 'find' && b?.findLorePicks) return b.findLorePicks(E.number);
    if (path === 'settle' && b?.settleLorePicks) return b.settleLorePicks(E.number, body);
    if (path === 'draft' && b?.draftLore) return b.draftLore();
    const r = await fetch(path === 'draft' ? '/api/loredraft' : '/api/lorepicks', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ number: E.number, ...(path === 'find' ? { find: true } : body) }) });
    const x = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(x.error ?? `HTTP ${r.status}`);
    return x;
  }
  function lorePicksHtml() {
    const list = E?.loreCandidates;
    if (isDemo || !E) return '';
    if (!list?.items?.length) return HAS_KEY ? `<div class="panel lore-picks"><div class="kicker">Edition ${E.number}'s paper</div><p class="note" style="margin:4px 0 10px">Pull the nicknames, feuds, promises and lines worth keeping out of this paper, ready to tick. About a cent.</p><button class="btn quiet" data-lp-find>Find lore picks in this paper</button></div>` : '';
    const open = list.items.map((c, i) => ({ c, i })).filter(({ c }) => !c.status);
    const added = list.items.filter((c) => c.status === 'added').length, set = list.items.filter((c) => c.status === 'dismissed').length;
    const done = `${added ? `${added} added to canon` : ''}${added && set ? ', ' : ''}${set ? `${set} set aside` : ''}`;
    if (!open.length) return `<p class="note lp-done">From edition ${E.number}'s paper: ${done || 'all reviewed'}.${HAS_KEY ? ' <button class="btn quiet small" data-lp-find>Look again</button>' : ''}</p>`;
    return `<section class="panel lore-picks"><div class="kicker">From edition ${E.number}'s paper · lore picks</div>
      <p class="note" style="margin:4px 0 10px">Things this paper created that the save can't know. Untick what you don't want, edit any wording, then add them all at once.${done ? ` Already: ${done}.` : ''}</p>
      ${open.map(({ c, i }) => `<div class="lp" data-lp="${i}"><label class="lp-check"><input type="checkbox" checked data-lp-on="${i}"></label>
        <div class="lp-body"><div class="lp-meta"><select data-lp-kind="${i}">${['Fact', 'Event', 'Person', 'Relationship', 'Storyline'].map((k) => `<option ${k === c.kind ? 'selected' : ''}>${k}</option>`).join('')}</select><span class="label">${esc(c.from ?? '')}${c.why ? ` · ${esc(c.why)}` : ''}</span></div>
        <textarea data-lp-text="${i}" rows="${Math.min(4, Math.ceil(c.text.length / 110) + 1)}">${esc(c.text)}</textarea></div></div>`).join('')}
      <div class="row-actions" style="justify-content:flex-start;margin-top:10px"><button class="btn" data-lp-add>Add the ticked ones to canon</button><button class="btn quiet" data-lp-dismiss>Set the rest aside</button></div></section>`;
  }
  // Home: a nudge when this paper's picks are waiting.
  function lorePicksNudge() {
    const n = lorePending().length;
    if (!n || isDemo || E.number !== LATEST) return '';
    return `<div class="kt" style="margin-bottom:18px"><b>${n} lore pick${n > 1 ? 's' : ''} from this paper</b>Nicknames, feuds, promises and lines worth keeping. <a href="#lore" class="linkish" data-go="Lore">Review them</a></div>`;
  }

  function renderLore() {
    const wrap = el('div');
    const draw = () => {
      const l = loreEd.data;
      if (!l) { wrap.innerHTML = '<div class="narrow"><p class="note">Loading lore…</p></div>'; return; }
      const off = l.demo ? ' disabled' : '';
      const q = loreEd.filter.toLowerCase();
      const canon = (l.canon ?? []).map((f, i) => ({ f, i })).filter(({ f }) => !q || `${f.text} ${f.kind} ${f.season ?? ''}`.toLowerCase().includes(q))
        .sort((a, b) => String(b.f.season ?? '').localeCompare(String(a.f.season ?? '')) || a.i - b.i);
      const tab = (id, label, n) => `<button data-lore-tab="${id}" aria-pressed="${loreEd.tab === id}">${label}${n != null ? ` <span>${n}</span>` : ''}</button>`;
      const body = {
        canon: `${lorePicksHtml()}<div class="lore-tools"><input type="search" id="loreFilter" placeholder="Search canon…" value="${esc(loreEd.filter)}"><button class="btn quiet" data-lore-add="canon"${off}>Add a fact</button></div>
          <p class="note">Canon outranks everything except the save. A fact with a season is only known from that season on; leave it blank for facts that were always true.</p>
          ${canon.map(({ f, i }) => `<div class="lore-fact">
            <div class="lf-meta"><input class="lf-season" data-lore="canon.${i}.season" value="${esc(f.season ?? '')}" placeholder="Season"${off}>
              <select data-lore="canon.${i}.kind"${off}>${[...new Set([...LORE_KINDS, f.kind])].filter(Boolean).map((k) => `<option ${k === f.kind ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select>
              ${f.source && f.source !== 'manual' ? `<span class="gradetag">${esc(f.source)}</span>` : ''}
              <button class="lf-del" data-lore-del="canon.${i}" title="Delete"${off}>Delete</button></div>
            <textarea data-lore="canon.${i}.text" rows="${Math.min(6, Math.ceil((f.text?.length ?? 0) / 110) + 1)}"${off}>${esc(f.text)}</textarea></div>`).join('') || '<p class="note">No facts match.</p>'}`,
        story: `<div class="field"><h3>Ryan Friend's background</h3><p class="hint">Who he is. Canon wins on any detail.</p><textarea data-lore="background" rows="10"${off}>${esc(l.background ?? '')}</textarea></div>
          <div class="field"><h3>The season in your words</h3><p class="hint">Tone and backstory for the writers. Canon wins on any detail.${l.demo || !HAS_KEY ? '' : ' <button class="btn quiet small" data-lore-draft>Draft an update</button>'}</p><textarea data-lore="narrative" rows="12"${off}>${esc(l.narrative ?? '')}</textarea></div>`,
        cast: `<div class="lore-tools"><span class="note">Invented recurring people. Real players and coaches play themselves.</span><button class="btn quiet" data-lore-add="cast"${off}>Add someone</button></div>
          ${(l.cast ?? []).map((c, i) => `<div class="lore-cast"><div class="lc-top"><span class="avatar">${esc((c.name ?? '?').trim()[0] ?? '?')}</span>
            <input data-lore="cast.${i}.name" value="${esc(c.name)}" placeholder="Name"${off}><input data-lore="cast.${i}.role" value="${esc(c.role ?? '')}" placeholder="Role (e.g. analytics writer)"${off}><input data-lore="cast.${i}.outlet" value="${esc(c.outlet ?? '')}" placeholder="Outlet"${off}>
            <span class="label">id: ${esc(c.id || '(new)')}</span><button class="lf-del" data-lore-del="cast.${i}"${off}>Delete</button></div>
            <textarea data-lore="cast.${i}.voice" rows="2" placeholder="How they sound"${off}>${esc(c.voice ?? '')}</textarea></div>`).join('')}
          <p class="note">The id stays put when you rename someone: it's how the desks know the voice.</p>`,
        conflicts: `<div class="lore-tools"><span class="note">Details the sources disagree on. Until one is settled, the writers are told not to state it.</span><button class="btn quiet" data-lore-add="conflicts"${off}>Add one</button></div>
          ${(l.conflicts ?? []).map((c, i) => `<div class="lore-fact ${c.resolved ? '' : 'open'}"><div class="lf-meta"><label class="check"><input type="checkbox" data-lore="conflicts.${i}.resolved" ${c.resolved ? 'checked' : ''}${off}> Settled</label><button class="lf-del" data-lore-del="conflicts.${i}"${off}>Delete</button></div>
            <textarea data-lore="conflicts.${i}.topic" rows="2" placeholder="What's disputed"${off}>${esc(c.topic ?? '')}</textarea>
            <textarea data-lore="conflicts.${i}.resolution" rows="2" placeholder="How it was settled"${off}>${esc(c.resolution ?? '')}</textarea></div>`).join('') || '<p class="note">Nothing in dispute.</p>'}`,
      }[loreEd.tab];
      wrap.innerHTML = `<div class="narrow lore-page"><div class="kicker">Lore</div><h1 class="hed" style="margin:6px 0 4px">What the save can't know</h1>
        <p class="dek">The paper's canon, story and cast. Everything here reaches the writers every edition.</p>
        <div class="feed-filters">${tab('canon', 'Canon', l.canon?.length ?? 0)}${tab('story', 'Background and narrative')}${tab('cast', 'Cast', l.cast?.length ?? 0)}${tab('conflicts', 'Unsettled', (l.conflicts ?? []).filter((c) => !c.resolved).length)}</div>
        ${body}
        ${l.demo ? '<div class="lore-save"><span>Sample lore. Choose your export folder in Settings to edit your own.</span></div>'
          : `<div class="lore-save ${loreEd.dirty ? 'dirty' : ''}"><span>${esc(loreEd.msg || (loreEd.dirty ? 'Unsaved changes' : 'All changes saved'))}</span><button class="btn quiet" data-lore-revert ${loreEd.dirty ? '' : 'disabled'}>Discard</button><button class="btn" data-lore-save ${loreEd.dirty ? '' : 'disabled'}>Save lore</button></div>`}</div>`;
    };
    const set = (pathStr, value) => {
      const parts = pathStr.split('.');
      let o = loreEd.data;
      for (const k of parts.slice(0, -1)) o = o[k];
      o[parts.at(-1)] = value;
      loreEd.dirty = true; loreEd.msg = '';
      const bar = wrap.querySelector('.lore-save');
      if (bar && !loreEd.data.demo) { bar.classList.add('dirty'); bar.querySelector('span').textContent = 'Unsaved changes'; bar.querySelectorAll('button').forEach((b) => (b.disabled = false)); }
    };
    wrap.oninput = (e) => {
      const t = e.target.closest?.('[data-lore]');
      if (t && t.tagName !== 'SELECT' && t.type !== 'checkbox') set(t.dataset.lore, t.value);
      if (e.target.id === 'loreFilter') { loreEd.filter = e.target.value; draw(); const f = wrap.querySelector('#loreFilter'); f?.focus(); f?.setSelectionRange(f.value.length, f.value.length); }
    };
    wrap.onchange = (e) => { const t = e.target.closest?.('select[data-lore], input[type=checkbox][data-lore]'); if (t) set(t.dataset.lore, t.type === 'checkbox' ? t.checked : t.value); };
    wrap.onclick = async (e) => {
      const t = e.target.closest?.('[data-lore-tab]'); if (t) { loreEd.tab = t.dataset.loreTab; draw(); return; }
      if (loreEd.data?.demo) return;
      const add = e.target.closest?.('[data-lore-add]');
      if (add) {
        const k = add.dataset.loreAdd;
        const blank = { canon: { kind: 'Fact', season: E.playerCard?.year ?? '', text: '', source: 'manual' }, cast: { id: '', name: '', role: '', voice: '' }, conflicts: { topic: '', resolved: false } }[k];
        loreEd.data[k] = k === 'canon' ? [blank, ...(loreEd.data[k] ?? [])] : [...(loreEd.data[k] ?? []), blank];
        loreEd.dirty = true; loreEd.filter = ''; draw();
        wrap.querySelector(k === 'canon' ? '.lore-fact textarea' : '.lore-page .lore-cast:last-of-type input, .lore-page .lore-fact:last-of-type textarea')?.focus();
        return;
      }
      const del = e.target.closest?.('[data-lore-del]');
      if (del) { const [k, i] = del.dataset.loreDel.split('.'); if (!confirm('Delete this?')) return; loreEd.data[k].splice(Number(i), 1); loreEd.dirty = true; draw(); return; }
      const dr = e.target.closest?.('[data-lore-draft]');
      if (dr) {
        if (loreEd.data?.narrative?.trim() && !confirm('Draft a new version from your canon and every season in the archive? It replaces the text in the box; nothing is saved until you click Save lore, and Discard brings the old one back.')) return;
        dr.disabled = true; dr.textContent = 'Drafting…';
        try { const { narrative } = await loreCall('draft'); set('narrative', narrative); draw(); toast('Draft ready. Edit it, then Save lore (or Discard to keep the old one).'); }
        catch (err) { toast(errText(err)); dr.disabled = false; dr.textContent = 'Draft an update'; }
        return;
      }
      const lpf = e.target.closest?.('[data-lp-find]');
      if (lpf) { lpf.disabled = true; lpf.textContent = 'Reading the paper…'; try { E.loreCandidates = await loreCall('find'); draw(); } catch (err) { toast(errText(err)); lpf.disabled = false; lpf.textContent = 'Find lore picks in this paper'; } return; }
      const addB = e.target.closest?.('[data-lp-add]'), disB = e.target.closest?.('[data-lp-dismiss]');
      if (addB || disB) {
        const idx = [...wrap.querySelectorAll('[data-lp]')].map((x) => Number(x.dataset.lp));
        const on = (i) => wrap.querySelector(`[data-lp-on="${i}"]`)?.checked;
        const add = addB ? idx.filter(on).map((i) => ({ i, text: wrap.querySelector(`[data-lp-text="${i}"]`).value.trim(), kind: wrap.querySelector(`[data-lp-kind="${i}"]`).value })) : [];
        const dismiss = addB ? idx.filter((i) => !on(i)) : idx;
        try {
          const r = await loreCall('settle', { add, dismiss: addB ? [] : dismiss });
          E.loreCandidates = r.candidates;
          const fresh = (r.lore?.canon ?? []).slice(-add.length);
          if (loreEd.dirty) loreEd.data.canon = [...(loreEd.data.canon ?? []), ...(add.length ? fresh : [])]; else loreEd.data = r.lore;
          toast(addB ? `Added ${add.length} to canon.` : 'Set aside.');
          draw();
        } catch (err) { toast(errText(err)); }
        return;
      }
      if (e.target.closest?.('[data-lore-revert]')) { loreEd.data = null; loreEd.dirty = false; loreEd.msg = ''; load(); return; }
      if (e.target.closest?.('[data-lore-save]')) {
        try {
          // Blank new facts are dropped rather than rejected.
          const d = { ...loreEd.data, canon: loreEd.data.canon.filter((f) => f.text?.trim()) };
          loreEd.data = await loreApi.save(d); loreEd.dirty = false; loreEd.msg = 'Lore saved. The writers see it from the next edition.'; draw();
        } catch (err) { loreEd.msg = String(err.message ?? err); draw(); }
      }
    };
    const load = () => { loreEd.loading = true; draw(); loreApi.get().then((d) => { loreEd.data = d; loreEd.loading = false; draw(); }).catch((err) => { loreEd.loading = false; wrap.innerHTML = `<div class="narrow"><p class="note">${esc(err.message ?? err)}</p></div>`; }); };
    if (loreEd.data) draw(); else load();
    return wrap;
  }
  window.addEventListener?.('beforeunload', (e) => { if (loreEd.dirty) e.preventDefault(); });

  const TABS = [
    ['Home', renderHome],
    ['Schedule', renderSchedule],
    ['Preview', renderPreview],
    ['Press Room', renderPress],
    ['Locker Room', renderLocker],
    ['Scores', renderScores],
    ['Rankings', renderRankings],
    ['League', renderLeague],
    ['Shows', renderShows],
    ['Storylines', renderStorylines],
    ['Rivals', renderRivals],
    ['Player Stats', renderPlayerStats],
    ['Leaders', renderLeaders],
    ['Playoff', renderPlayoff],
    ['Awards', renderAwards],
    ['Season', renderSeason],
    ['Lore', renderLore],
  ];

  function renderTicker() {
    const strip = $('.strip-scroll');
    strip.innerHTML = '';
    if (!E.ticker?.length) { $('.strip').style.display = 'none'; return; }
    $('.strip').style.display = '';
    for (const g of E.ticker) {
      const card = el('div', 'sg' + (g.away === 'CHA' || g.home === 'CHA' ? ' mine' : ''));
      const awayWin = g.awayPts > g.homePts;
      card.appendChild(el('div', 't' + (awayWin ? ' w' : ''), `${teamChip(g.away)}${g.away}`));
      card.appendChild(el('div', 's' + (awayWin ? ' w' : ''), String(g.awayPts)));
      card.appendChild(el('div', 't' + (!awayWin ? ' w' : ''), `${teamChip(g.home)}${g.home}`));
      card.appendChild(el('div', 's' + (!awayWin ? ' w' : ''), String(g.homePts)));
      card.appendChild(el('div', 'st', g.note ? 'FINAL/' + g.note : 'FINAL'));
      // PressBox's score strip: a final opens its box score.
      const full = (E.scores?.games ?? []).find((x) => x.away.abbr === g.away && x.home.abbr === g.home && x.away.pts === g.awayPts && x.home.pts === g.homePts);
      if (full) { card.setAttribute?.('data-game', full.id); card.title = 'Open the box score'; }
      strip.appendChild(card);
    }
  }

  // The persistent writer rail (right side on wide screens): every named
  // staffer with a byline or cast credit in this edition, deduped, in a fixed
  // order so the same face doesn't jump around between editions.
  // The persistent writer rail (right side on wide screens) - PressBox's real
  // staffRailHtml(): a fixed set of named people, each one click from their
  // section (reference .staff-rail: right:14px, vertically centered, shown
  // only at min-width:1100px). PressBox's own roles are CFB-specific (OC/DC/
  // AD/Booster/Locker/Press); ours are this edition's actual named desks.
  function collectWriters() {
    const found = new Map(); // name -> { role, tab }
    // cast strings carry a role in parens for one name, e.g. "Dana Whitlock
    // (moderator), Rodney Albrecht, ..." - strip it before matching.
    const add = (s, role, tab) => {
      if (!s) return;
      for (const n of String(s).split(',')) {
        const t = n.trim().replace(/\s*\([^)]*\)\s*$/, '');
        if (t && WRITERS[t] && !found.has(t)) found.set(t, { role, tab });
      }
    };
    add(E.frontPage?.lead?.byline, 'Beat', 'Home');
    add(E.frontPage?.routine?.byline, 'Beat', 'Home');
    add(E.notebook?.byline, 'Notebook', 'Home');
    add(E.column?.byline, 'Column', 'Home');
    add(E.fairbanks30?.byline, 'Rankings', 'Rankings');
    add(E.awards?.mvpLadder?.byline, 'MVP Ladder', 'Awards');
    add(E.awards?.rookieLadder?.byline, 'Rookie Ladder', 'Awards');
    add(E.shows?.rebuttal?.cast, 'The Rebuttal', 'Shows');
    add(E.shows?.nightShift?.cast, 'Night Shift', 'Shows');
    add(E.shows?.tenDay?.host, '10-Day', 'Shows');
    return Object.keys(WRITERS).filter((n) => found.has(n)).map((n) => ({ name: n, ...found.get(n) }));
  }
  function renderWriterRail() {
    const rail = $('#writerRail');
    if (!rail) return;
    rail.innerHTML = '';
    const writers = collectWriters();
    if (!writers.length) { rail.style.display = 'none'; return; }
    rail.style.display = '';
    for (const w of writers) {
      const btn = el('button', 'rail-item');
      btn.setAttribute('type', 'button');
      btn.title = `${w.name}, ${w.role}`;
      btn.appendChild(avatarEl(w.name, 'rail-dot'));
      btn.appendChild(el('small', null, w.role));
      btn.onclick = () => jumpToTab(w.tab);
      rail.appendChild(btn);
    }
  }

  function initDarkToggle() {
    const btn = $('#darkToggle');
    if (btn.onclick) return; // only wire once - boot() re-runs on every edition switch
    btn.onclick = () => {
      document.body.classList.toggle('light');
      btn.textContent = document.body.classList.contains('light') ? 'Dark' : 'Light';
    };
  }

  function renderTabs() {
    const nav = $('nav.tabs');
    const main = $('main');
    nav.innerHTML = ''; main.innerHTML = '';
    const panels = {};
    for (const [name, render] of TABS) {
      const btn = el('button', '', name);
      const panel = el('div', 'panel-wrap');
      panel.style.display = 'none';
      panel.appendChild(render());
      panels[name] = panel;
      main.appendChild(panel);
      btn.onclick = () => {
        nav.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        Object.values(panels).forEach((p) => { p.style.display = 'none'; });
        panel.style.display = 'block';
        // PressBox keeps the section in the address (#scores), so a reload or a link lands on it.
        if (typeof location !== 'undefined' && location.hash.slice(1) !== tabSlug(name)) history.replaceState?.(null, '', `#${tabSlug(name)}`);
      };
      nav.appendChild(btn);
    }
    const want = typeof location !== 'undefined' ? location.hash.slice(1) : '';
    const start = [...nav.querySelectorAll('button')].find((b) => tabSlug(b.textContent) === want) ?? nav.querySelector('button');
    start.classList.add('active');
    panels[start.textContent].style.display = 'block';
  }
  const tabSlug = (n) => String(n).toLowerCase().replace(/\s+/g, '-');

  // ['2026-10-21', '2026-10-30'] -> 'October 21–30, 2026' (the sample's own wording).
  function rangeText([a, b]) {
    const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const [y1, m1, d1] = String(a).split('-').map(Number), [y2, m2, d2] = String(b ?? a).split('-').map(Number);
    if (!y1 || !y2) return `${a}–${b}`;
    if (y1 !== y2) return `${FULL[m1 - 1]} ${d1}, ${y1}–${FULL[m2 - 1]} ${d2}, ${y2}`;
    if (m1 !== m2) return `${FULL[m1 - 1]} ${d1}–${FULL[m2 - 1]} ${d2}, ${y2}`;
    return d1 === d2 ? `${FULL[m1 - 1]} ${d1}, ${y1}` : `${FULL[m1 - 1]} ${d1}–${d2}, ${y1}`;
  }
  function renderPicker(state) {
    const picker = $('#editionPicker');
    const numbers = state?.editions?.length ? state.editions : [E?.number ?? 1];
    const current = state?.current ?? E?.number ?? numbers.at(-1);
    picker.innerHTML = '';
    for (const n of numbers) {
      const opt = document.createElement('option');
      opt.value = n;
      const dr = n === current ? (state?.dateRange ?? E?.dateRange) : null;
      const drText = Array.isArray(dr) ? rangeText(dr) : dr;
      opt.textContent = `Edition ${n}` + (drText ? ` · ${drText}` : '') + (isDemo && n === current ? ' (sample)' : '');
      opt.selected = n === current;
      picker.appendChild(opt);
    }
    picker.disabled = numbers.length <= 1;
    picker.onchange = () => boot(Number(picker.value));
  }

  // A minimal Settings panel: in the desktop app (window.boxscore) it can
  // actually change things (export folder, team, API key) and trigger a sync
  // or a write; in dev-server/static-file mode it's read-only.
  // ---------- Settings: PressBox's dialog (web/index.html renderSettings) ----------
  // Its sections, in its order, minus what's CFB-only (dynasty linking, polls,
  // DynastyOS headshots, schema file, mid-game save tool, save inspector) or
  // out of scope (HANDOFF.md section 0). In the browser preview the desktop
  // app's settings can't be changed; read aloud's own choices still can.
  const money = (n) => (n == null ? 'not tracked' : n < 0.01 ? '<$0.01' : `$${n.toFixed(2)}`);
  const DESK_NAMES = {
    preview: 'The Preview', gameStoryMarquee: 'Front page: the marquee game story', gameStoryRoutine: 'Front page: the routine game story', notebook: 'The Notebook', column: 'The Column',
    fairbanks30: 'The Fairbanks 30 (power rankings)', featured: 'The featured teams (League)', rebuttal: 'The Rebuttal', nightShift: 'The Night Shift', tenDay: 'The Ten-Day', tenDayRyan: "Ryan's Ten-Day segment",
    mvpLadder: 'MVP Ladder', rookieLadder: 'Rookie Ladder', ladders: 'The MVP and Rookie ladders',
  };
  const deskName = (k) => (k.startsWith('rewrite:') ? `Rewrite: ${deskName(k.slice(8))}` : k.startsWith('factGate:') ? `Copy desk (${DESK_NAMES[k.slice(9)] ?? k.slice(9)})` : DESK_NAMES[k] ?? k);
  // The desks Settings can turn off (src/pipeline.js OPTIONAL_DESKS) and the
  // edition usage labels each one's cost comes from.
  const BUDGET_DESKS = { preview: ['preview'], notebook: ['notebook'], column: ['column'], fairbanks30: ['fairbanks30'], featured: ['featured'], rebuttal: ['rebuttal'], nightShift: ['nightShift'], tenDay: ['tenDay', 'tenDayRyan'], ladders: ['mvpLadder', 'rookieLadder'] };
  const DESK_NOTES = {
    preview: "Priya Sandoval's preview of the next game", notebook: "Theo Whitfield's notes from the stretch", column: "Dorian Fairbanks's big opinion piece", fairbanks30: 'all 30 teams ranked, with movement', featured: 'three top-10 teams a paper on the League tab (your pins first)',
    rebuttal: 'the morning debate show', nightShift: 'the late-night studio show', tenDay: "Jace Rudd's streaming show with guests, clips, locks and calls", ladders: 'from edition 3 on',
  };
  const canEdit = () => !!window.boxscore;
  const settingsApi = async (patch) => { const next = await window.boxscore.setSettings(patch); appSettings = next; return next; };

  async function renderBudget(cfg) {
    const box = byId('budgetField');
    if (!box) return;
    const r = window.boxscore ? await window.boxscore.usageReport() : await fetch('/api/usage').then((x) => x.json()).catch(() => ({ editions: [] }));
    const eds = (r.editions ?? []).filter((e) => e.cost != null);
    const last = eds.at(-1);
    const avg = eds.length ? eds.reduce((a, e) => a + e.cost, 0) / eds.length : null;
    const saved = eds.reduce((a, e) => a + (e.saved ?? 0), 0);
    const b = cfg?.budget ?? {};
    const on = (k) => b.desks?.[k] ?? true;
    // What each desk cost last time, its copy desk included.
    const deskCost = (k) => { if (!last?.byDesk) return null; let c = 0, seen = false; for (const lbl of BUDGET_DESKS[k]) for (const key of [lbl, `factGate:${lbl}`]) if (last.byDesk[key]) { c += last.byDesk[key].cost; seen = true; } return seen ? c : null; };
    const dis = canEdit() ? '' : ' disabled';
    box.innerHTML = `<h3>Budget</h3>
      <p class="hint">Estimated from the tokens each call used (src/gen/claude.js's price table). Caching is on: the stretch's facts are sent once and re-read at a tenth of the price, and repeated requests are answered from disk.</p>
      <div class="budget-stats"><div><b>${money(last?.cost)}</b><span>last edition</span></div><div><b>${money(avg)}</b><span>average (${eds.length} edition${eds.length === 1 ? '' : 's'})</span></div><div><b>${money(saved)}</b><span>saved by caching</span></div></div>
      ${last?.byDesk ? `<table class="budget-table"><tr><th>Desk</th><th>Calls</th><th>Cost</th></tr>${Object.entries(last.byDesk).sort((a, c) => c[1].cost - a[1].cost).map(([k, d]) => `<tr><td>${esc(deskName(k))}</td><td>${d.calls}${d.hits ? ` (${d.hits} cached)` : ''}</td><td>${money(d.cost)}</td></tr>`).join('')}</table>` : ''}
      <div class="row"><label>Edition budget $ <input type="number" id="budgetWeekly" min="0" step="0.05" value="${b.weekly ?? ''}" placeholder="none" style="width:90px"${dis}></label>
        <label>Copy desk <select id="budgetCopy"${dis}><option value="main" ${b.copyDesk !== 'fast' && b.copyDesk !== 'off' ? 'selected' : ''}>Main model (most accurate)</option><option value="fast" ${b.copyDesk === 'fast' ? 'selected' : ''}>Fast model (cheaper)</option><option value="off" ${b.copyDesk === 'off' ? 'selected' : ''}>Off (cheapest: flagged sentences are cut, not fixed)</option></select></label></div>
      <div class="row">${Object.keys(BUDGET_DESKS).map((k) => { const c = deskCost(k); return `<label class="check"><input type="checkbox" data-desk="${k}" ${on(k) ? 'checked' : ''}${dis}> ${DESK_NAMES[k]} <span class="muted">(${DESK_NOTES[k]}${c != null ? `; ${money(c)} last edition` : ''})</span></label>`; }).join('')}</div>
      <p class="note">The front page's game stories are always written.</p>
      <div class="row"><label class="check"><input type="checkbox" id="budgetThinking" ${b.thinking ? 'checked' : ''}${dis}> Deeper thinking (the model reasons before it writes: can be more accurate, costs about 2-3x and takes longer)</label></div>`;
    if (!canEdit()) return;
    const save = async () => {
      const weekly = parseFloat(document.getElementById('budgetWeekly').value);
      const desks = Object.fromEntries([...box.querySelectorAll('[data-desk]')].map((x) => [x.dataset.desk, x.checked]));
      await settingsApi({ budget: { weekly: Number.isFinite(weekly) && weekly > 0 ? weekly : null, copyDesk: document.getElementById('budgetCopy').value, desks, thinking: document.getElementById('budgetThinking').checked } });
      toast('Budget saved.');
    };
    box.querySelectorAll('input, select').forEach((x) => x.addEventListener('change', save));
  }

  // Highlight and field colors over the Hornets' (Settings > Team colors).
  function applyColors(c) {
    const root = document.documentElement;
    if (!root?.style?.setProperty) return;
    if (c?.primary) root.style.setProperty('--accent', c.primary); else root.style.removeProperty('--accent');
    if (c?.secondary) root.style.setProperty('--deep', c.secondary); else root.style.removeProperty('--deep');
  }

  // ---------- The owner's photos, behind the score banners (PressBox's applyPhotos) ----------
  // A different one each edition; they stay on this computer.
  let PHOTOS = [];
  const photoApi = {
    list: async () => (window.boxscore?.listPhotos ? window.boxscore.listPhotos() : fetch('/api/photos').then((r) => (r.ok ? r.json() : [])).catch(() => [])),
    add: async (files) => {
      if (window.boxscore?.addPhotos) return window.boxscore.addPhotos();
      const data = await Promise.all([...files].map((f) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res({ name: f.name, data: fr.result }); fr.onerror = rej; fr.readAsDataURL(f); })));
      const r = await fetch('/api/photos', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ files: data }) });
      const x = await r.json().catch(() => ({})); if (!r.ok) throw new Error(x.error ?? `HTTP ${r.status}`); return x;
    },
    remove: async (name) => {
      if (window.boxscore?.removePhoto) return window.boxscore.removePhoto(name);
      const r = await fetch('/api/photos/remove', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name }) });
      const x = await r.json().catch(() => ({})); if (!r.ok) throw new Error(x.error ?? `HTTP ${r.status}`); return x;
    },
  };
  function applyPhotos(scope = document) {
    const n = Number(E?.number ?? 0);
    scope.querySelectorAll?.('.hero-band')?.forEach((h, i) => {
      if (!PHOTOS.length) { h.classList.remove('has-photo'); h.style.removeProperty('--photo'); return; }
      h.style.setProperty('--photo', `url("${PHOTOS[(n + i) % PHOTOS.length].url}")`);
      h.classList.add('has-photo');
    });
  }
  async function loadPhotos() { if (isDemo) { PHOTOS = []; return; } try { PHOTOS = (await photoApi.list()) ?? []; } catch { PHOTOS = []; } applyPhotos(); }
  if (typeof MutationObserver !== 'undefined') new MutationObserver((list) => { if (PHOTOS.length && list.some((m) => m.addedNodes.length)) applyPhotos(); }).observe(document.querySelector('main') ?? document.body, { childList: true, subtree: true });
  function photosFieldHtml(edit) {
    return `<div class="field"><h3>Photos</h3>
      <p class="hint">Your own photos (the arena, the city, the team) go behind the score banners, a different one each edition. They stay on this computer. JPG, PNG or WebP, up to 30.</p>
      <div class="photo-grid" id="photoGrid">${PHOTOS.map((p) => `<figure><img src="${esc(p.url)}" alt="" loading="lazy">${edit ? `<button class="btn quiet small" data-photo-remove="${esc(p.name)}" title="Remove">×</button>` : ''}</figure>`).join('') || '<p class="muted" style="margin:0">No photos yet.</p>'}</div>
      ${edit ? `<button class="btn quiet" id="addPhotos">Add photos</button>${window.boxscore ? '' : '<input type="file" id="photoFiles" accept=".jpg,.jpeg,.png,.webp" multiple hidden>'}` : ''}</div>`;
  }

  function renderSettings(cfg, reachable) {
    appSettings = cfg;
    const body = byId('settingsBody');
    if (!body) return;
    const edit = canEdit(), dis = edit ? '' : ' disabled';
    const nVoices = englishVoices().length;
    const teams = Object.keys(NICK).sort();
    body.innerHTML = `
      ${edit ? '' : `<p class="note" style="margin:14px 0 0">${reachable ? 'This is the browser preview: its settings come from courtside.config.json. Change them in The Box Score desktop app. Read aloud works here.' : 'No desktop app or dev server reachable: showing the bundled sample edition.'}</p>`}
      <div class="field"><h3>Sigil export folder</h3>
        <p class="hint">Where Sigil saves the league's box scores (games and lines CSVs). The Box Score only ever reads it.</p>
        <p class="path">${cfg?.exportsDir ? esc(cfg.exportsDir) : 'None chosen yet'}</p>
        ${edit ? `<button class="btn quiet" id="pickExports">${cfg?.exportsDir ? 'Choose a different folder' : 'Choose folder'}</button>` : ''}
        <label class="check"><input type="checkbox" id="watchExports" ${cfg?.watch !== false ? 'checked' : ''}${dis}> Update whenever Sigil exports new box scores</label>
        <label class="check"><input type="checkbox" id="notifyOn" ${cfg?.notify !== false ? 'checked' : ''}${dis}> Notify me when the paper is out</label>
        <div class="row" style="margin-top:10px"><button class="btn quiet" id="syncNow"${reachable ? '' : ' disabled'}>Sync now</button><button class="btn quiet" id="writeNow"${reachable ? '' : ' disabled'}>Write the next edition</button></div>
        <p class="hint" id="syncStatus" style="margin-top:8px"></p></div>
      <div class="field"><h3>Your team and player</h3>
        <p class="hint">The paper covers this team, and its tracker and player card follow this player.</p>
        <div class="row"><label>Team <select id="teamPick"${dis}>${teams.map((a) => `<option value="${a}" ${a === (cfg?.team ?? 'CHA') ? 'selected' : ''}>${a} · ${esc(NICK[a])}</option>`).join('')}</select></label>
          <label>Player <input type="text" id="focusPlayer" value="${esc(cfg?.focusPlayer ?? 'Ryan Friend')}"${dis} style="width:180px"></label></div></div>
      <div class="field" id="budgetField"></div>
      <div class="field"><h3>Anthropic API key</h3>
        <p class="hint">${cfg?.hasApiKey ? 'A key is saved, encrypted by Windows. Enter a new one to replace it.' : 'Needed to write coverage. It is encrypted on this computer and only ever sent to Anthropic.'}</p>
        <div class="row"><input type="password" id="apiKey" placeholder="${cfg?.hasApiKey ? 'Key saved ••••••••' : 'Paste your key (sk-ant-...)'}" autocomplete="off"${dis}>${edit ? `<button class="btn quiet" id="saveKey">Save key</button>${cfg?.hasApiKey ? '<button class="btn quiet" id="removeKey">Remove key</button>' : ''}` : ''}</div>
        <p class="hint" id="keyStatus">${cfg?.hasApiKey ? '✓ Key saved.' : 'It saves as soon as you paste it.'}</p></div>
      <div class="field"><h3>Read aloud</h3>
        <p class="hint">Listen buttons read every story and The Ten-Day; The Rebuttal and The Night Shift play as episodes, chapter by chapter. Each writer, host and guest keeps the same voice.</p>
        <label class="check"><input type="checkbox" id="voiceOn" ${voice.on ? 'checked' : ''}> Show Listen buttons</label>
        <div class="row" style="margin-top:8px;gap:18px">
          <label class="check"><input type="radio" name="voiceEngine" value="windows" ${cfg?.voiceEngine !== 'openai' ? 'checked' : ''}${dis}> This computer's voices (free, offline)</label>
          <label class="check"><input type="radio" name="voiceEngine" value="openai" ${cfg?.voiceEngine === 'openai' ? 'checked' : ''}${dis}> OpenAI voices (lifelike, paid)</label>
        </div>
        <label class="check" style="margin-top:6px">Speed <input type="range" id="voiceRate" min="0.7" max="1.5" step="0.05" value="${voice.rate}" style="vertical-align:middle"> <span id="voiceRateVal">${voice.rate.toFixed(2)}×</span></label>
        ${cfg?.voiceEngine === 'openai' && edit ? `
          <p class="hint" style="margin-top:10px">OpenAI key (voices only; it's encrypted on this computer and only sent to OpenAI). OpenAI bills by the minute of audio; anything you've heard before replays from this computer for free.</p>
          <div class="row"><input type="password" id="openaiKey" placeholder="${cfg.hasOpenaiKey ? 'Key saved ••••••••' : 'Paste your OpenAI key (sk-...)'}" autocomplete="off"><button class="btn quiet" id="saveOpenaiKey">Save key</button>${cfg.hasOpenaiKey ? '<button class="btn quiet" id="removeOpenaiKey">Remove key</button><button class="btn quiet" id="testVoice">Test voice</button>' : ''}</div>
          <p class="hint" id="openaiKeyStatus">${cfg.hasOpenaiKey ? '✓ Key saved.' : 'It saves as soon as you paste it.'}</p>
          ${cfg.hasOpenaiKey ? `<div class="voice-cast"><span class="label">Voices</span>${voiceCastRows().map(([k, label, def]) => `<label>${esc(label)} <select data-cast="${esc(k)}">${(def === 'mixed' ? ['mixed', ...OPENAI_POOL] : OPENAI_POOL).map((v) => `<option value="${v}" ${((cfg.voiceCast ?? {})[k] ?? def) === v ? 'selected' : ''}>${v === 'mixed' ? 'A voice per person' : v}</option>`).join('')}</select></label>`).join('')}</div>` : ''}` : `
          <p class="hint" style="margin-top:6px">${synth ? `${nVoices} English voice${nVoices === 1 ? '' : 's'} on this computer.${nVoices < 3 ? ' More voices: Windows Settings > Time & language > Speech > Add voices.' : ''}` : "This computer doesn't offer text-to-speech voices."} <button class="btn quiet small" id="testVoice">Test voice</button></p>`}
      </div>
      <div class="field"><h3>Team colors</h3>
        <p class="hint">${cfg?.colors ? 'Using your colors.' : "Using the Hornets' colors."}</p>
        <div class="row"><label>Highlight <input type="color" id="c1" value="${esc(cfg?.colors?.primary ?? '#00b2a9')}"${dis}></label><label>Field <input type="color" id="c2" value="${esc(cfg?.colors?.secondary ?? '#1d1160')}"${dis}></label>
        ${cfg?.colors && edit ? '<button class="btn quiet" id="resetColors">Use the Hornets\' colors</button>' : ''}</div></div>
      ${isDemo ? '' : photosFieldHtml(edit || reachable)}`;
    renderBudget(cfg).catch(() => {});
    const on = (id, ev, fn) => document.getElementById(id)?.addEventListener(ev, async (e) => { try { await fn(e); } catch (err) { toast(errText(err)); } });
    const rerender = (next) => renderSettings(next, reachable);
    // Sync and write work in the preview too (the dev server's /api/sync and /api/run).
    const status = document.getElementById('syncStatus');
    on('syncNow', 'click', async () => {
      status.textContent = 'Syncing…';
      const r = window.boxscore ? await window.boxscore.sync() : await fetch('/api/sync', { method: 'POST' }).then((x) => x.json()).catch(() => null);
      status.textContent = r?.status === 'synced' ? `Synced through ${r.asOf}.` : r?.status === 'no-exports-dir' ? 'Choose the export folder first.' : 'Nothing new to sync.';
      await boot();
    });
    on('writeNow', 'click', async () => {
      status.textContent = 'Checking for an edition to write…';
      let r = { ready: true };
      if (window.boxscore) r = await window.boxscore.run(); else await fetch('/api/run', { method: 'POST' }).catch(() => {});
      status.textContent = r?.ready ? `Edition ${r.number ?? ''} written.`.replace(' .', '.') : (r?.reason ?? 'Not ready yet.');
      await boot();
    });
    on('voiceOn', 'change', (e) => { voice.on = e.target.checked; setPref('voiceOn', voice.on); if (!voice.on) stopSpeaking(); document.body.classList.toggle('no-voice', !voice.on); });
    on('voiceRate', 'input', (e) => { voice.rate = Number(e.target.value); setPref('voiceRate', voice.rate); document.getElementById('voiceRateVal').textContent = `${voice.rate.toFixed(2)}×`; });
    on('testVoice', 'click', () => speak([{ who: 'Jace Rudd', role: 'streamer', text: 'This is The Box Score. Charlotte is three and three, and the room wants answers.' }], 'test'));
    // Photos work in the preview too (the dev server's /api/photos).
    const afterPhotos = (r) => { PHOTOS = r?.photos ?? r ?? PHOTOS; if (r?.skipped?.length) toast(`Not added: ${r.skipped.join(', ')}`); applyPhotos(); rerender(appSettings ?? cfg); };
    on('addPhotos', 'click', async () => { if (window.boxscore) { afterPhotos(await photoApi.add()); toast('Photos added.'); } else document.getElementById('photoFiles')?.click(); });
    on('photoFiles', 'change', async (e) => { if (!e.target.files?.length) return; afterPhotos(await photoApi.add(e.target.files)); toast('Photos added.'); });
    on('photoGrid', 'click', async (e) => { const b = e.target.closest?.('[data-photo-remove]'); if (!b) return; afterPhotos(await photoApi.remove(b.dataset.photoRemove)); });
    if (!edit) return;
    on('pickExports', 'click', async () => { rerender(await window.boxscore.chooseExports()); await boot(); });
    on('watchExports', 'change', async (e) => { await settingsApi({ watch: e.target.checked }); });
    on('notifyOn', 'change', async (e) => { await settingsApi({ notify: e.target.checked }); });
    on('teamPick', 'change', async (e) => { await settingsApi({ team: e.target.value }); toast('Team saved. The next sync writes for this team.'); });
    on('focusPlayer', 'change', async (e) => { await settingsApi({ focusPlayer: e.target.value.trim() || 'Ryan Friend' }); toast('Player saved.'); });
    // The key saves as soon as it's pasted (or on Enter / Save key). An empty
    // field never clears a saved key; only Remove key does.
    const saveKey = async () => {
      const key = document.getElementById('apiKey').value.trim();
      if (!key) { toast(cfg?.hasApiKey ? 'A key is already saved. Paste a new one to replace it.' : 'Paste your Anthropic API key first.'); return; }
      if (!/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(key)) { document.getElementById('keyStatus').textContent = "That doesn't look like an Anthropic API key (they start with sk-ant-). Not saved."; return; }
      rerender(await settingsApi({ apiKey: key }));
      toast('Key saved.');
    };
    on('saveKey', 'click', saveKey);
    on('apiKey', 'paste', () => setTimeout(() => saveKey().catch((err) => toast(errText(err))), 0));
    on('apiKey', 'keydown', (e) => (e.key === 'Enter' ? saveKey() : null));
    on('removeKey', 'click', async () => { if (!confirm('Remove the saved API key? The Box Score stops writing until you add one again.')) return; rerender(await settingsApi({ apiKey: '' })); toast('Key removed.'); });
    document.querySelectorAll('input[name="voiceEngine"]').forEach((r) => r.addEventListener('change', async () => { try { rerender(await settingsApi({ voiceEngine: r.value })); await boot(); } catch (err) { toast(errText(err)); } }));
    const saveOpenai = async () => {
      const key = document.getElementById('openaiKey')?.value.trim();
      if (!key) { toast(cfg.hasOpenaiKey ? 'An OpenAI key is already saved. Paste a new one to replace it.' : 'Paste your OpenAI key first.'); return; }
      if (!/^sk-[A-Za-z0-9_-]{20,}$/.test(key)) { document.getElementById('openaiKeyStatus').textContent = "That doesn't look like an OpenAI key (they start with sk-). Not saved."; return; }
      rerender(await settingsApi({ openaiKey: key })); toast('OpenAI key saved. Try Test voice.');
    };
    on('saveOpenaiKey', 'click', saveOpenai);
    on('openaiKey', 'paste', () => setTimeout(() => saveOpenai().catch((err) => toast(errText(err))), 0));
    on('openaiKey', 'keydown', (e) => (e.key === 'Enter' ? saveOpenai() : null));
    on('removeOpenaiKey', 'click', async () => { if (!confirm("Remove the OpenAI key? Read aloud goes back to this computer's voices.")) return; rerender(await settingsApi({ openaiKey: '', voiceEngine: 'windows' })); });
    document.querySelectorAll('[data-cast]').forEach((sel) => sel.addEventListener('change', async () => {
      try { rerender(await settingsApi({ voiceCast: { ...(cfg.voiceCast ?? {}), [sel.dataset.cast]: sel.value } })); speak([{ who: sel.dataset.cast, role: roleFor(sel.dataset.cast, sel.dataset.cast), text: 'How does this sound?' }], 'test'); } catch (err) { toast(errText(err)); }
    }));
    on('resetColors', 'click', async () => { const next = await settingsApi({ colors: null }); applyColors(null); rerender(next); });
    for (const id of ['c1', 'c2']) on(id, 'change', async () => {
      const colors = { primary: document.getElementById('c1').value, secondary: document.getElementById('c2').value };
      const next = await settingsApi({ colors });
      applyColors(colors); rerender(next);
    });
  }

  function initSettings() {
    const btn = $('#settingsToggle'), dlg = byId('settings');
    if (!btn || !dlg || btn.onclick) return;
    btn.onclick = () => { if (!dlg.open) dlg.showModal?.(); };
    // PressBox's data-open-settings: any "turned off in Settings" note opens it.
    document.addEventListener?.('click', (e) => { if (e.target.closest?.('[data-open-settings]') && !dlg.open) dlg.showModal?.(); });
    const close = byId('settingsClose');
    if (close) close.onclick = () => dlg.close();
    // The top bar's Sync (PressBox's "Sync save").
    const run = byId('runBtn');
    if (run) run.onclick = async () => {
      run.disabled = true; toast('Checking Sigil\'s export folder…');
      try {
        const r = window.boxscore ? await window.boxscore.sync() : await fetch('/api/sync', { method: 'POST' }).then((x) => x.json());
        toast(r?.status === 'synced' ? `Synced through ${r.asOf}.` : r?.status === 'no-exports-dir' ? 'Choose the export folder in Settings first.' : 'Nothing new since the last sync.');
        await boot();
      } catch (err) { toast(errText(err)); } finally { run.disabled = false; }
    };
  }

  async function boot(editionNumber) {
    const state = await loadState(editionNumber);
    const reachable = !!window.boxscore || state !== null;
    isDemo = !state?.edition;
    E = state?.edition ? { ...state.edition, number: state.current ?? state.edition.number, dateRange: state.dateRange ?? state.edition.dateRange } : window.EDITION;
    // Papers written before the fix carry Sigil's empty secondary position ("C / none").
    for (const c of Object.values(E?.playerCards ?? {})) if (c?.bio?.position) c.bio.position = c.bio.position.replace(/\s*\/\s*none$/i, '');
    // ...and "1 yrs pro".
    for (const c of Object.values(E?.playerCards ?? {})) if (c?.bio?.experience === '1 yrs pro') c.bio.experience = '1 yr pro';
    if (E?.playerCard?.bio?.experience === '1 yrs pro') E.playerCard.bio.experience = '1 yr pro';
    SCHED = state?.edition ? (state.schedule ?? null) : (window.EDITION.schedule ?? null);
    TEAMS = state?.edition ? (state.teams ?? null) : null;
    HAS_KEY = !!state?.hasApiKey; LATEST = state?.editions?.at(-1) ?? null;
    if (Array.isArray(state?.rivals) && state.rivals.length) RIVAL_LIST = state.rivals;
    INJURIES = state?.injuries ?? {}; INJURIES_AS_OF = state?.injuriesAsOf ?? null; PINS = state?.featuredPins ?? []; loadPhotos(); PRESS_INFO = state?.pressInfo ?? null;
    SCENES = state?.scenes ?? []; ROOM = state?.room ?? null; SCENE_DUE = !!state?.sceneDue; MEETING_DUE = !!state?.teamMeetingDue;

    renderTicker();
    renderWriterRail();
    initDarkToggle();
    initSettings();
    renderTabs();
    renderPicker(state);
    const rwBtn = byId('rewriteBtn');
    if (rwBtn) rwBtn.hidden = !canRewrite();
    if (!isDemo) { watchStatus(); await loadPapers(); }

    const settings = hasElectron() ? await window.boxscore.getSettings()
      : reachable ? await fetch('/api/settings').then((r) => r.json()).catch(() => null) : null;
    applyColors(settings?.colors);
    const runBtn = byId('runBtn');
    if (runBtn) runBtn.hidden = !reachable || isDemo;
    renderSettings(settings, reachable);
  }
  const hasElectron = () => !!window.boxscore;

  document.addEventListener('DOMContentLoaded', () => boot());
})();
