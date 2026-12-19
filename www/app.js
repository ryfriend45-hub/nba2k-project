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
  let isDemo = true;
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
    return `<span class="chip ${size}"${style}>${abbrev}</span>`;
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
    const t = (x, right) => `<div class="sl-team ${right ? 'right' : ''}">${teamChip(x.abbr, 'lg')}<div><div class="sl-name">${rk(f30Rank(x.abbr))}${esc(city(x.abbr, x.name))}</div>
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
      const row = (sd) => { const x = d[sd]; return `<tr class="${x.abbr === TEAM ? 'me' : ''}"><td><span class="tn">${teamChip(x.abbr)}${esc(nick(x.abbr))}</span></td>${x.quarters.map((q) => `<td>${q}</td>`).join('')}<td class="b">${x.quarters.reduce((a, b) => a + b, 0)}</td></tr>`; };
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
      ${rows ? `<div style="margin-top:10px">${rows}</div>` : ''}</div>`;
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
      return `<tr class="${x.abbr === TEAM ? 'me' : ''}"><td class="muted num">${x.rank}</td><td><span class="tn">${teamChip(x.abbr)}${esc(nick(x.abbr))}</span></td><td class="num">${st ? `${st.w}-${st.l}` : esc(x.record ?? '')}</td><td>${mv ? `<span class="mv ${mv > 0 ? 'up' : 'dn'}">${mv > 0 ? '▲' : '▼'}${Math.abs(mv)}</span>` : ''}</td></tr>`;
    }).join('');
    return `<div class="panel"><h2>Fairbanks Top 10</h2><table class="t"><tbody>${rows}</tbody></table></div>`;
  }

  // PressBox's standingsCard(8): the Hornets' conference only.
  function standingsCardHtml(n = 8) {
    const conf = myConference();
    if (!conf) return '';
    const rows = conf[1].slice(0, n).map((x, i) => `<tr class="${x.abbr === TEAM ? 'me' : ''}"><td class="muted num">${i + 1}</td><td><span class="tn">${teamChip(x.abbr)}${rk(f30Rank(x.abbr))}${esc(nick(x.abbr))}</span></td><td class="num b">${x.w}-${x.l}</td><td class="num muted">${gb(x)}</td></tr>`).join('');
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
    if (isDemo) root.appendChild(el('div', 'demo-badge', 'Sample edition — set your export folder in Settings for the real paper'));
    root.appendChild(el('div', 'cadence-note', E.cadenceNote ?? CADENCE_NOTE));
    const h = heroGame();
    root.appendChild(el('div', 'grid home', `<div class="rail left">${programCardHtml()}${nextCardHtml()}${recordWatchCardHtml()}${top10CardHtml()}</div>
      <div>${heroHtml(h)}${flowHtml(h)}</div>
      <div class="rail">${headlinesHtml(h)}${storylinesCardHtml()}${standingsCardHtml(8)}</div>`));
    const leaders = leaderCardsHtml();
    if (leaders) { const row = el('div', 'grid row4', leaders); row.style.marginTop = '16px'; root.appendChild(row); }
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
    const row = (sd) => `<tr class="${g[sd].abbr === TEAM ? 'me' : ''}"><td><span class="tn">${teamChip(g[sd].abbr)}${esc(nick(g[sd].abbr))}</span></td>${g[sd].quarters.map((x) => `<td>${x}</td>`).join('')}<td class="b">${g[sd].pts}</td></tr>`;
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
    const side = (sd, right) => `<div class="sl-team ${right ? 'right' : ''}">${teamChip(g[sd].abbr, 'lg')}<div><div class="sl-name">${rk(f30Rank(g[sd].abbr))}${esc(city(g[sd].abbr, g[sd].name))}</div><div class="sl-sub">${esc(nick(g[sd].abbr))}</div></div></div>`;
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
      <div data-cpane="team"${story ? ' hidden' : ''}><div class="grid row2"><div><div class="panel-hd">Quarter by quarter</div>${lineScoreHtml(g)}</div><div><div class="panel-hd">Team stats</div>${teamStatsHtml(g)}</div></div></div>
      <div data-cpane="players" hidden><div class="panel-hd">${esc(g.away.name)}</div>${boxTableHtml(g, 'away')}<div class="panel-hd" style="margin-top:18px">${esc(g.home.name)}</div>${boxTableHtml(g, 'home')}</div>`;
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
    if (e.target.closest?.('[data-player], #card')) return;
    const gm = e.target.closest?.('[data-game]');
    if (gm) openGame(gm.dataset.game);
  });

  function renderScores() {
    const root = el('div');
    const sb = E.scores;
    if (!sb?.games?.length) { root.innerHTML = '<div class="panel"><p>No games played yet this season.</p></div>'; return root; }
    const range = sb.from === sb.through ? shortDate(sb.from)
      : sb.from.slice(5, 7) === sb.through.slice(5, 7) ? `${shortDate(sb.from)}–${Number(sb.through.slice(8))}` : `${shortDate(sb.from)}–${shortDate(sb.through)}`;
    const card = (g) => {
      const hw = g.home.pts > g.away.pts;
      const row = (sd, w) => `<tr><td><span class="tn">${teamChip(g[sd].abbr)}${rk(f30Rank(g[sd].abbr))}${esc(nick(g[sd].abbr))}</span></td>${g[sd].quarters.map((x) => `<td class="muted">${x}</td>`).join('')}<td class="${w ? 'b' : 'muted'}">${g[sd].pts}</td></tr>`;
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
    if (isDemo) root.appendChild(el('div', 'demo-badge', 'Sample edition — set your export folder in Settings for the real paper'));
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
      return `<tr class="${mine}"><td class="muted">${g.date}</td><td>${home ? 'vs' : 'at'} <span class="tn">${teamChip(oppAbbr)}${oppName}</span>${tv}</td><td>${right}</td></tr>`;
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
        return `<tr><td><span class="tn">${teamChip(g.away)}${g.awayName}</span></td><td class="muted">at</td><td><span class="tn">${teamChip(g.home)}${g.homeName}</span>${tv}</td></tr>`;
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
  function renderRankings() {
    const pr = E.fairbanks30;
    const sec = el('section', 'panel pr');
    if (!pr?.teams?.length) { sec.innerHTML = '<h2>The Fairbanks 30</h2><p class="note">The power rankings run with every edition.</p>'; return sec; }
    const place = new Map();
    for (const [conf, rows] of Object.entries(E.standings ?? {})) rows.forEach((r, i) => place.set(r.abbr, { conf, n: i + 1, rec: `${r.w}-${r.l}` }));
    const move = (t) => (!pr.previous ? '' : t.prev == null ? '<span class="mv new">New</span>' : t.prev > t.rank ? `<span class="mv up">▲${t.prev - t.rank}</span>` : t.prev < t.rank ? `<span class="mv down">▼${t.rank - t.prev}</span>` : '<span class="mv same">–</span>');
    sec.innerHTML = `<h2>${esc(pr.byline)}'s power rankings<span class="label">All 30, not the standings</span></h2>
    ${pr.note ? `<p class="dek" style="margin:4px 0 12px;font-size:17px">${esc(pr.note)}</p>` : ''}
    <ol class="pr-list${pr.previous ? '' : ' first'}">${pr.teams.map((t) => { const p = place.get(t.abbr); return `<li style="--tc:${esc(readableColor(t.abbr))}"><span class="pr-n">${t.rank}</span><span class="pr-mv">${move(t)}</span>${teamChip(t.abbr)}<div class="pr-b"><b>${esc(t.team)}</b> <span class="muted">${esc(p?.rec ?? t.record ?? '')}${p ? ` · ${ordinal(p.n)} in the ${esc(p.conf)}` : ''}</span><p>${esc(t.blurb)}</p></div></li>`; }).join('')}</ol>`;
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

  function renderRebuttal() {
    const panel = el('div', 'panel');
    panel.appendChild(el('h2', null, E.shows.rebuttal.title + ' <span class="label">' + E.shows.rebuttal.cast + '</span>'));
    panel.appendChild(el('p', 'dek', E.shows.rebuttal.subtitle));
    panel.appendChild(renderLines(E.shows.rebuttal.lines));
    return panel;
  }

  function renderNightShift() {
    const ns = E.shows.nightShift;
    const panel = el('div', 'panel');
    panel.appendChild(el('h2', null, ns.title + ' <span class="label">' + ns.cast + '</span>'));
    panel.appendChild(el('p', 'dek', ns.subtitle));
    panel.appendChild(renderLines(ns.lines));
    return panel;
  }

  function renderTenDay() {
    const td = E.shows.tenDay;
    const root = el('div');
    const open = el('div', 'panel');
    open.appendChild(el('h1', 'hed', td.title));
    open.appendChild(el('div', 'byline', 'Host: ' + td.host));
    open.appendChild(renderLines(td.open));
    root.appendChild(open);

    for (const g of td.guests) {
      const panel = el('div', 'panel');
      panel.appendChild(el('h2', null, g.name + ' &ldquo;' + g.nickname + '&rdquo; <span class="label">' + g.team + '</span>'));
      panel.appendChild(renderLines(g.lines));
      panel.appendChild(renderChat(g.chat));
      root.appendChild(panel);
    }

    const prog = el('div', 'panel');
    prog.appendChild(el('h2', null, 'Program segment: ' + td.programSegment.name));
    prog.appendChild(renderLines(td.programSegment.lines));
    prog.appendChild(renderChat(td.programSegment.chat));
    root.appendChild(prog);

    const clips = el('div', 'panel');
    clips.appendChild(el('h2', null, 'Clips'));
    for (const c of td.clips) {
      const row = el('div', 'leader');
      const who = el('div', 'who');
      who.appendChild(el('b', null, c.title));
      who.appendChild(el('span', null, c.desc));
      row.appendChild(who);
      row.appendChild(el('div', 'v', c.views + '<small>views</small>'));
      clips.appendChild(row);
    }
    root.appendChild(clips);

    const locks = el('div', 'panel');
    locks.appendChild(el('h2', null, 'Locks'));
    locks.appendChild(el('p', 'note', td.locks.note));
    root.appendChild(locks);

    const calls = el('div', 'panel');
    calls.appendChild(el('h2', null, 'Calls'));
    for (const c of td.calls) {
      calls.appendChild(el('div', 'byline', c.caller));
      calls.appendChild(renderLines(c.lines));
      calls.appendChild(el('p', 'note', c.outcome === 'hungup' ? '[dial tone — crew laughing]' : c.outcome === 'happy' ? '[call ends happy]' : '[call ends politely]'));
    }
    root.appendChild(calls);

    const signoff = el('div', 'panel');
    signoff.appendChild(renderLines([td.signoff]));
    root.appendChild(signoff);
    return root;
  }

  function renderRyanSegment() {
    const rs = E.shows.ryanSegment;
    const root = el('div', 'panel');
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

  function renderShows() {
    const root = el('div');
    const select = el('div', 'show-select');
    const body = el('div');
    const views = {
      'The Rebuttal': renderRebuttal,
      'The Night Shift': renderNightShift,
      'The Ten-Day': renderTenDay,
      ...(E.shows?.ryanSegment ? { "Ryan's Ten-Day segment": renderRyanSegment } : {}),
    };
    let active = 'The Rebuttal';
    function draw() {
      select.innerHTML = '';
      for (const name of Object.keys(views)) {
        const tile = el('div', 'show-tile' + (name === active ? ' active' : ''));
        if (name === active) tile.appendChild(el('span', 'on-air', '&#9679; On air'));
        tile.appendChild(el('div', 'show-tile-name', name));
        const cast = el('div', 'show-tile-cast');
        for (const person of SHOW_CAST[name] ?? []) cast.appendChild(avatarEl(person, 'mini-avatar'));
        tile.appendChild(cast);
        tile.onclick = () => { active = name; draw(); };
        select.appendChild(tile);
      }
      body.innerHTML = '';
      body.appendChild(views[active]());
    }
    root.appendChild(select);
    root.appendChild(body);
    draw();
    return root;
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
    <h3>${esc(x.title)}</h3><p>${esc(x.summary)}</p>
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
      const groups = { active: all.filter((x) => x.status === 'open' || x.status === 'advanced'), quiet: all.filter((x) => x.status === 'dormant'), resolved: all.filter((x) => x.status === 'resolved') };
      const list = (groups[storyFilter] ?? groups.active).slice().sort((a, b) => (b.heatScore ?? (b.heat ?? 0) * 20) - (a.heatScore ?? (a.heat ?? 0) * 20));
      wrap.innerHTML = `<div class="story-page"><div class="kicker">Storylines</div><h1 class="hed" style="margin:6px 0 4px">The season's running stories</h1>
      <p class="dek" style="margin-bottom:14px">Open-ended threads the writers follow edition to edition and season to season. Untouched stories cool off and go quiet.</p>
      <div class="feed-filters" style="margin-top:14px">${[['active', 'Active'], ['quiet', 'Gone quiet'], ['resolved', 'Resolved']].map(([k, l]) => `<button data-story-filter="${k}" aria-pressed="${storyFilter === k}">${l} <span>${groups[k].length}</span></button>`).join('')}</div>
      ${list.map((x, i) => storyCard(x, i < 2 && storyFilter === 'active')).join('') || '<p class="note">Nothing here yet.</p>'}</div>`;
      wrap.querySelectorAll('[data-story-filter]').forEach((b) => { b.onclick = () => { storyFilter = b.dataset.storyFilter; draw(); }; });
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
  function columnChart(points, { height = 130, label = '' } = {}) {
    if (!points.length) return '';
    const W = Math.max(560, points.length * 56), padB = 20, padT = 18, band = W / points.length, bw = Math.min(24, band * 0.6);
    const max = Math.max(1, ...points.map((p) => Math.abs(p.v)));
    const zero = height - padB, span = height - padT - padB, r = 4;
    const bar = (x, v) => {
      const h = Math.max(2, (Math.abs(v) / max) * span), y0 = zero, y1 = zero - h, rr = Math.min(r, h / 2);
      return `M${x} ${y0} V${y1 + rr} Q${x} ${y1} ${x + rr} ${y1} H${x + bw - rr} Q${x + bw} ${y1} ${x + bw} ${y1 + rr} V${y0} Z`;
    };
    const top = points.reduce((a, p, i) => (Math.abs(p.v) > Math.abs(points[a].v) ? i : a), 0);
    return `<figure class="colchart"><svg viewBox="0 0 ${W} ${height}" preserveAspectRatio="xMinYMid meet" role="img" aria-label="${esc(label)}">
    <line x1="0" x2="${W}" y1="${zero}" y2="${zero}" class="axis"/>
    ${points.map((p, i) => { const x = i * band + (band - bw) / 2;
      return `<g class="col"><title>${esc(p.tip)}</title><rect x="${i * band}" y="0" width="${band}" height="${height}" fill="transparent"/><path d="${bar(x, p.v)}" class="one"/>
        ${i === top ? `<text x="${x + bw / 2}" y="${zero - Math.max(2, (Math.abs(p.v) / max) * span) - 5}" text-anchor="middle" class="val">${esc(p.label ?? p.v)}</text>` : ''}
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
        ${c.log.map((g) => `<tr><td class="l">${esc(g.date)}</td><td><span class="tn">${teamChip(g.opp)}${g.home ? '' : '@ '}${esc(g.opp)}</span></td><td class="l wrap-ok">${esc(g.line)}</td></tr>`).join('')}</tbody></table></div>` : ''}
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
        canon: `<div class="lore-tools"><input type="search" id="loreFilter" placeholder="Search canon…" value="${esc(loreEd.filter)}"><button class="btn quiet" data-lore-add="canon"${off}>Add a fact</button></div>
          <p class="note">Canon outranks everything except the save. A fact with a season is only known from that season on; leave it blank for facts that were always true.</p>
          ${canon.map(({ f, i }) => `<div class="lore-fact">
            <div class="lf-meta"><input class="lf-season" data-lore="canon.${i}.season" value="${esc(f.season ?? '')}" placeholder="Season"${off}>
              <select data-lore="canon.${i}.kind"${off}>${[...new Set([...LORE_KINDS, f.kind])].filter(Boolean).map((k) => `<option ${k === f.kind ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select>
              ${f.source && f.source !== 'manual' ? `<span class="gradetag">${esc(f.source)}</span>` : ''}
              <button class="lf-del" data-lore-del="canon.${i}" title="Delete"${off}>Delete</button></div>
            <textarea data-lore="canon.${i}.text" rows="${Math.min(6, Math.ceil((f.text?.length ?? 0) / 110) + 1)}"${off}>${esc(f.text)}</textarea></div>`).join('') || '<p class="note">No facts match.</p>'}`,
        story: `<div class="field"><h3>Ryan Friend's background</h3><p class="hint">Who he is. Canon wins on any detail.</p><textarea data-lore="background" rows="10"${off}>${esc(l.background ?? '')}</textarea></div>
          <div class="field"><h3>The season in your words</h3><p class="hint">Tone and backstory for the writers. Canon wins on any detail.</p><textarea data-lore="narrative" rows="12"${off}>${esc(l.narrative ?? '')}</textarea></div>`,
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
    ['Scores', renderScores],
    ['Rankings', renderRankings],
    ['Shows', renderShows],
    ['Storylines', renderStorylines],
    ['Player Stats', renderPlayerStats],
    ['Leaders', renderLeaders],
    ['Awards', renderAwards],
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
  function renderSettingsPanel(reachable, settings) {
    const panel = $('#settingsPanel');
    const hasElectron = !!window.boxscore;
    panel.innerHTML = '';
    panel.appendChild(el('h2', null, 'Settings'));

    const exportsField = el('div', 'field');
    exportsField.appendChild(el('label', null, 'Sigil export folder'));
    exportsField.appendChild(el('div', 'note', settings?.exportsDir || 'Not set'));
    if (hasElectron) {
      const chooseBtn = el('button', 'btn quiet', 'Choose folder…');
      chooseBtn.style.marginTop = '6px';
      chooseBtn.onclick = async () => { await window.boxscore.chooseExports(); await boot(); };
      exportsField.appendChild(chooseBtn);
    }
    panel.appendChild(exportsField);

    const teamField = el('div', 'field');
    teamField.appendChild(el('label', null, 'Team'));
    const teamInput = document.createElement('input');
    teamInput.type = 'text'; teamInput.value = settings?.team ?? 'CHA'; teamInput.disabled = !hasElectron;
    teamField.appendChild(teamInput);
    panel.appendChild(teamField);

    const keyField = el('div', 'field');
    keyField.appendChild(el('label', null, 'Anthropic API key'));
    const keyInput = document.createElement('input');
    keyInput.type = 'password'; keyInput.disabled = !hasElectron;
    keyInput.placeholder = settings?.hasApiKey ? 'Key is set — leave blank to keep it' : 'sk-ant-...';
    keyField.appendChild(keyInput);
    panel.appendChild(keyField);

    const status = el('p', 'status-line', hasElectron ? '' : reachable
      ? 'Settings are read from courtside.config.json in this preview.'
      : 'No desktop app or dev server reachable - showing the bundled sample edition.');

    const row = el('div', 'row');
    if (hasElectron) {
      const saveBtn = el('button', 'btn', 'Save');
      saveBtn.onclick = async () => {
        await window.boxscore.setSettings({ team: teamInput.value.trim() || 'CHA', apiKey: keyInput.value ? keyInput.value.trim() : undefined });
        status.textContent = 'Saved.';
        await boot();
      };
      row.appendChild(saveBtn);
    }
    const syncBtn = el('button', 'btn quiet', 'Sync now');
    syncBtn.disabled = !reachable;
    syncBtn.onclick = async () => {
      status.textContent = 'Syncing…';
      if (hasElectron) await window.boxscore.sync(); else await fetch('/api/sync', { method: 'POST' }).catch(() => {});
      status.textContent = 'Synced.';
      await boot();
    };
    row.appendChild(syncBtn);

    const runBtn = el('button', 'btn quiet', 'Write edition');
    runBtn.disabled = !reachable;
    runBtn.onclick = async () => {
      status.textContent = 'Checking…';
      let result = { ready: true };
      if (hasElectron) result = await window.boxscore.run();
      else await fetch('/api/run', { method: 'POST' }).catch(() => {});
      status.textContent = result?.ready ? `Edition ${result.number ?? ''} written.`.trim() : (result?.reason ?? 'Not ready yet.');
      await boot();
    };
    row.appendChild(runBtn);
    panel.appendChild(row);
    panel.appendChild(status);
  }

  function initSettingsToggle() {
    const btn = $('#settingsToggle');
    const panel = $('#settingsPanel');
    if (btn.onclick) return;
    btn.onclick = () => { panel.style.display = panel.style.display === 'none' ? 'block' : 'none'; };
    document.addEventListener('click', (e) => {
      if (panel.style.display === 'none') return;
      if (panel.contains(e.target) || btn.contains(e.target)) return;
      panel.style.display = 'none';
    });
  }

  async function boot(editionNumber) {
    const state = await loadState(editionNumber);
    const reachable = !!window.boxscore || state !== null;
    isDemo = !state?.edition;
    E = state?.edition ? { ...state.edition, number: state.current ?? state.edition.number, dateRange: state.dateRange ?? state.edition.dateRange } : window.EDITION;
    SCHED = state?.edition ? (state.schedule ?? null) : (window.EDITION.schedule ?? null);

    renderTicker();
    renderWriterRail();
    initDarkToggle();
    initSettingsToggle();
    renderTabs();
    renderPicker(state);

    const settings = hasElectron() ? await window.boxscore.getSettings()
      : reachable ? await fetch('/api/settings').then((r) => r.json()).catch(() => null) : null;
    renderSettingsPanel(reachable, settings);
  }
  const hasElectron = () => !!window.boxscore;

  document.addEventListener('DOMContentLoaded', () => boot());
})();
