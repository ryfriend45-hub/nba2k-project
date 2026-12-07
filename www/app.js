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
  let isDemo = true;
  const $ = (sel) => document.querySelector(sel);
  const el = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; };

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
  function teamChip(abbrev) {
    const [bg, fg] = TEAM_COLORS[abbrev] ?? [];
    const style = bg ? ` style="--c1:${bg};--c2:${fg}"` : '';
    return `<span class="chip"${style}>${abbrev}</span>`;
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
  const CADENCE_NOTE = 'An edition runs every 3-4 Hornets games played, not a calendar week (docs/STYLE-GUIDE.md section 0).';

  // The lead story's matchup box (src/pipeline.js matchupContext): every
  // number here is read straight from the archive, never generated, so it's
  // safe to show even though it isn't fact-gated prose.
  function renderMatchup(m) {
    if (!m) return null;
    const awayWon = m.away.pts > m.home.pts;
    const box = el('div', 'panel matchup');
    const otLabel = m.overtimes > 1 ? ` ${m.overtimes}OT` : m.overtimes === 1 ? ' OT' : '';
    const score = el('div', 'matchup-score');
    score.innerHTML = `
      <div class="matchup-team${awayWon ? ' w' : ''}">${teamChip(m.away.abbr)}<b>${m.away.name}</b></div>
      <div class="matchup-final"><div class="pts">${m.away.pts}&ndash;${m.home.pts}</div><div class="label">FINAL${otLabel}</div></div>
      <div class="matchup-team home${!awayWon ? ' w' : ''}">${teamChip(m.home.abbr)}<b>${m.home.name}</b></div>`;
    box.appendChild(score);
    const grid = el('div', 'stat-grid');
    const stat = (label, value) => { const b = el('div', 'stat-box'); b.appendChild(el('div', 'label', label)); b.appendChild(el('div', 'value', value)); grid.appendChild(b); };
    if (m.away.record) stat(`${m.away.abbr} RECORD`, m.away.record + (m.away.streak ? `, streak ${m.away.streak}` : ''));
    if (m.home.record) stat(`${m.home.abbr} RECORD`, m.home.record + (m.home.streak ? `, streak ${m.home.streak}` : ''));
    if (m.seriesThisSeason) stat('SERIES THIS SEASON', `${m.away.abbr} ${m.seriesThisSeason.away}-${m.seriesThisSeason.home} ${m.home.abbr}`);
    if (m.lastMeeting) stat('LAST MEETING', `${m.lastMeeting.date}: ${m.lastMeeting.awayAbbr} ${m.lastMeeting.awayPts}-${m.lastMeeting.homePts} ${m.lastMeeting.homeAbbr}`);
    if (grid.children.length) box.appendChild(grid);
    return box;
  }

  function renderHome() {
    const root = el('div');
    if (isDemo) root.appendChild(el('div', 'demo-badge', 'Sample edition — set your export folder in Settings for the real paper'));
    root.appendChild(el('div', 'cadence-note', E.cadenceNote ?? CADENCE_NOTE));
    const matchup = renderMatchup(E.frontPage.matchup);
    if (matchup) root.appendChild(matchup);
    if (E.frontPage.lead) root.appendChild(renderStory(E.frontPage.lead, 'lead'));
    if (E.frontPage.routine) root.appendChild(renderStory(E.frontPage.routine));

    const nb = el('div', 'panel');
    nb.appendChild(el('h2', null, 'Notebook <span class="label">' + E.notebook.byline + '</span>'));
    const nbStory = el('div', 'story');
    for (const p of E.notebook.body) nbStory.appendChild(el('p', null, p));
    nb.appendChild(nbStory);
    root.appendChild(nb);

    const col = el('div', 'panel');
    col.appendChild(el('h2', null, 'Column <span class="label">' + E.column.byline + '</span>'));
    col.appendChild(el('h1', 'hed', E.column.headline));
    const colStory = el('div', 'story');
    for (const p of E.column.body) colStory.appendChild(el('p', null, p));
    col.appendChild(colStory);
    root.appendChild(col);
    return root;
  }

  function renderRankings() {
    const panel = el('div', 'panel');
    panel.appendChild(el('h2', null, 'The Fairbanks 30 <span class="label">' + E.fairbanks30.byline + '</span>'));
    panel.appendChild(el('p', 'note', E.fairbanks30.note));
    for (const t of E.fairbanks30.teams) {
      const row = el('div', 'mvline');
      row.appendChild(el('span', 'n', String(t.rank)));
      const who = el('div', 'who');
      who.appendChild(el('b', null, (t.abbr ? teamChip(t.abbr) : '') + t.team + ' <span class="rec">' + t.record + '</span>'));
      who.appendChild(el('p', null, t.blurb));
      row.appendChild(who);
      panel.appendChild(row);
    }
    return panel;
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

  function renderStorylines() {
    const s = E.storylines?.friendVsFlemings;
    if (!s) {
      const panel = el('div', 'panel');
      panel.appendChild(el('p', 'note', 'No tracked storylines yet for this edition.'));
      return panel;
    }
    const panel = el('div', 'panel');
    panel.appendChild(el('div', 'kicker', 'RIVAL ROOKIES &middot; CHA AT ATL &middot; OCT 23'));
    panel.appendChild(el('h1', 'hed', s.title));
    panel.appendChild(el('p', 'dek', s.intro));
    const grid = el('div', 'stat-grid');
    for (const r of s.rows) {
      const box = el('div', 'stat-box');
      box.appendChild(el('div', 'label', r.player.toUpperCase() + ' &middot; PICK ' + r.pick));
      box.appendChild(el('div', 'value', r.line));
      grid.appendChild(box);
    }
    panel.appendChild(grid);
    panel.appendChild(el('p', 'note', s.note));
    return panel;
  }

  function renderPlayerStats() {
    const t = E.playerTracker;
    const panel = el('div', 'panel');
    if (!t) {
      panel.appendChild(el('p', 'note', 'No tracked games yet.'));
      return panel;
    }
    panel.appendChild(el('div', 'kicker', 'PLAYER TRACKER'));
    panel.appendChild(el('h1', 'hed', t.name + ' <span class="label">' + t.team + '</span>'));
    panel.appendChild(el('p', 'dek', t.gamesPlayed + ' game' + (t.gamesPlayed === 1 ? '' : 's') + ' played this season &middot; ' + t.role));
    const grid = el('div', 'stat-grid');
    for (const [k, label] of [['min', 'MIN'], ['pts', 'PTS'], ['reb', 'REB'], ['ast', 'AST'], ['stl', 'STL'], ['blk', 'BLK'], ['tov', 'TOV']]) {
      const v = t.averages[k];
      if (v == null) continue;
      const box = el('div', 'stat-box');
      box.appendChild(el('div', 'label', label + ' / GAME'));
      box.appendChild(el('div', 'value', String(v)));
      grid.appendChild(box);
    }
    panel.appendChild(grid);
    panel.appendChild(el('p', 'note', 'Most recent: ' + t.latest.date + ' vs. ' + t.latest.opp + ' — ' + t.latest.line + '.'));
    if (t.milestones.length) {
      const ul = el('ul');
      for (const m of t.milestones) ul.appendChild(el('li', null, m));
      panel.appendChild(ul);
    }
    return panel;
  }

  function renderLadder(key, title) {
    const ladder = E.awards?.[key];
    if (!ladder) return null;
    const panel = el('div', 'panel');
    panel.appendChild(el('h2', null, title + ' <span class="label">' + ladder.byline + '</span>'));
    panel.appendChild(el('p', 'note', ladder.note));
    for (const e of ladder.entries) {
      const row = el('div', 'mvline');
      row.appendChild(el('span', 'n', String(e.rank)));
      const who = el('div', 'who');
      who.appendChild(el('b', null, teamChip(e.team) + e.name + ' <span class="rec">' + e.team + '</span>'));
      who.appendChild(el('p', null, e.blurb));
      row.appendChild(who);
      panel.appendChild(row);
    }
    return panel;
  }

  function renderAwards() {
    const mvp = renderLadder('mvpLadder', 'MVP Ladder');
    const rookie = renderLadder('rookieLadder', 'Rookie Ladder');
    if (!mvp && !rookie) {
      const panel = el('div', 'panel');
      panel.appendChild(el('p', 'note', 'The MVP and Rookie ladders start with the third edition, once there\'s enough of the season to rank.'));
      return panel;
    }
    const root = el('div');
    if (mvp) root.appendChild(mvp);
    if (rookie) root.appendChild(rookie);
    return root;
  }

  function renderLore() {
    if (!E.lore?.length) {
      const panel = el('div', 'panel');
      panel.appendChild(el('p', 'note', 'No lore entries yet.'));
      return panel;
    }
    const root = el('div');
    for (const c of E.lore) {
      const panel = el('div', 'panel');
      panel.appendChild(el('h2', null, c.name + ' <span class="label">' + c.role + '</span>'));
      panel.appendChild(el('div', 'story', `<p>${c.body}</p>`));
      root.appendChild(panel);
    }
    return root;
  }

  const TABS = [
    ['Home', renderHome],
    ['Rankings', renderRankings],
    ['Shows', renderShows],
    ['Storylines', renderStorylines],
    ['Player Stats', renderPlayerStats],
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
      strip.appendChild(card);
    }
  }

  // The persistent writer rail (right side on wide screens): every named
  // staffer with a byline or cast credit in this edition, deduped, in a fixed
  // order so the same face doesn't jump around between editions.
  function collectWriters() {
    const names = new Set();
    // cast strings carry a role in parens for one name, e.g. "Dana Whitlock
    // (moderator), Rodney Albrecht, ..." - strip it before matching.
    const add = (s) => { if (!s) return; for (const n of String(s).split(',')) { const t = n.trim().replace(/\s*\([^)]*\)\s*$/, ''); if (t) names.add(t); } };
    add(E.frontPage?.lead?.byline); add(E.frontPage?.routine?.byline);
    add(E.notebook?.byline); add(E.column?.byline); add(E.fairbanks30?.byline);
    add(E.awards?.mvpLadder?.byline); add(E.awards?.rookieLadder?.byline);
    add(E.shows?.rebuttal?.cast); add(E.shows?.nightShift?.cast); add(E.shows?.tenDay?.host);
    return Object.keys(WRITERS).filter((n) => names.has(n));
  }
  function renderWriterRail() {
    const rail = $('#writerRail');
    if (!rail) return;
    rail.innerHTML = '';
    const names = collectWriters();
    if (!names.length) { rail.style.display = 'none'; return; }
    rail.style.display = '';
    for (const name of names) {
      const dot = avatarEl(name, 'rail-dot');
      dot.title = name;
      rail.appendChild(dot);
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
      };
      nav.appendChild(btn);
    }
    nav.querySelector('button').classList.add('active');
    Object.values(panels)[0].style.display = 'block';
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
      const drText = Array.isArray(dr) ? `${dr[0]}–${dr[1]}` : dr;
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
