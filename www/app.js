// Renders window.EDITION (www/data/edition-001.js) into the trimmed PressBox-style
// tabs this edition actually needs: Home, Rankings, Shows, Storylines, Lore.
(function () {
  const E = window.EDITION;
  const $ = (sel) => document.querySelector(sel);
  const el = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; };

  function renderStory(s, extraCls) {
    const art = el('article', 'story' + (extraCls ? ' ' + extraCls : ''));
    art.appendChild(el('div', 'kicker', s.kicker));
    art.appendChild(el('h2', null, s.headline));
    if (s.dek) art.appendChild(el('div', 'dek', s.dek));
    art.appendChild(el('div', 'byline', 'By ' + s.byline));
    for (const p of s.body) art.appendChild(el('p', null, p));
    return art;
  }

  function renderHome() {
    const root = el('div');
    root.appendChild(el('div', 'cadence-note', E.cadenceNote));
    root.appendChild(renderStory(E.frontPage.lead, 'lead'));
    root.appendChild(renderStory(E.frontPage.routine));
    root.appendChild(el('h3', 'section-head', 'Notebook — ' + E.notebook.byline));
    const nb = el('div');
    for (const p of E.notebook.body) nb.appendChild(el('p', null, p));
    root.appendChild(nb);
    root.appendChild(el('h3', 'section-head', 'Column — ' + E.column.byline));
    const col = el('div');
    col.appendChild(el('h2', null, E.column.headline));
    for (const p of E.column.body) col.appendChild(el('p', null, p));
    root.appendChild(col);
    return root;
  }

  function renderRankings() {
    const root = el('div');
    root.appendChild(el('h2', null, 'The Fairbanks 30'));
    root.appendChild(el('div', 'rankings-note', E.fairbanks30.note + ' — By ' + E.fairbanks30.byline));
    for (const t of E.fairbanks30.teams) {
      const row = el('div', 'rank-row');
      row.appendChild(el('div', 'rank', String(t.rank)));
      row.appendChild(el('div', 'team-name', t.team));
      row.appendChild(el('div', 'record', t.record));
      row.appendChild(el('div', 'blurb', t.blurb));
      root.appendChild(row);
    }
    return root;
  }

  function renderLines(lines) {
    const box = el('div', 'transcript');
    for (const l of lines) {
      const d = el('div', 'line');
      d.appendChild(el('span', 'speaker', l.speaker + ':'));
      d.appendChild(document.createTextNode(l.text));
      box.appendChild(d);
    }
    return box;
  }

  function renderChat(msgs) {
    const box = el('div', 'chat-box');
    for (const m of msgs) box.appendChild(el('div', null, '> ' + m));
    return box;
  }

  function renderRebuttal() {
    const root = el('div');
    root.appendChild(el('h2', null, E.shows.rebuttal.title));
    root.appendChild(el('p', 'dek', E.shows.rebuttal.subtitle));
    root.appendChild(el('div', 'byline', E.shows.rebuttal.cast));
    root.appendChild(renderLines(E.shows.rebuttal.lines));
    return root;
  }

  function renderNightShift() {
    const ns = E.shows.nightShift;
    const root = el('div');
    root.appendChild(el('h2', null, ns.title));
    root.appendChild(el('p', 'dek', ns.subtitle));
    root.appendChild(el('div', 'byline', ns.cast));
    root.appendChild(renderLines(ns.lines));
    return root;
  }

  function renderTenDay() {
    const td = E.shows.tenDay;
    const root = el('div');
    root.appendChild(el('h2', null, td.title));
    root.appendChild(el('div', 'byline', 'Host: ' + td.host));
    root.appendChild(renderLines(td.open));
    for (const g of td.guests) {
      root.appendChild(el('h3', 'section-head', g.name + ' — "' + g.nickname + '" — ' + g.team));
      root.appendChild(renderLines(g.lines));
      root.appendChild(renderChat(g.chat));
    }
    root.appendChild(el('h3', 'section-head', 'Program segment: ' + td.programSegment.name));
    root.appendChild(renderLines(td.programSegment.lines));
    root.appendChild(renderChat(td.programSegment.chat));
    root.appendChild(el('h3', 'section-head', 'Clips'));
    for (const c of td.clips) {
      const card = el('div', 'clip-card');
      card.appendChild(el('div', null, '<strong>' + c.title + '</strong> — ' + c.desc));
      card.appendChild(el('div', 'views', c.views + ' views'));
      root.appendChild(card);
    }
    root.appendChild(el('h3', 'section-head', 'Locks'));
    root.appendChild(el('p', 'lock-note', td.locks.note));
    root.appendChild(el('h3', 'section-head', 'Calls'));
    for (const c of td.calls) {
      root.appendChild(el('div', 'byline', c.caller));
      root.appendChild(renderLines(c.lines));
      root.appendChild(el('div', 'call-outcome', c.outcome === 'hungup' ? '[dial tone — crew laughing]' : c.outcome === 'happy' ? '[call ends happy]' : '[call ends politely]'));
    }
    root.appendChild(el('h3', 'section-head', 'Signoff'));
    root.appendChild(renderLines([td.signoff]));
    return root;
  }

  function renderRyanSegment() {
    const rs = E.shows.ryanSegment;
    const root = el('div');
    root.appendChild(el('h2', null, rs.title));
    root.appendChild(renderLines([rs.intro]));
    for (const qa of rs.qas) {
      const block = el('div', 'qa-block');
      block.appendChild(el('div', 'qa-label', qa.label));
      block.appendChild(el('div', 'qa-q', 'JACE: ' + qa.q));
      block.appendChild(el('div', 'qa-a', 'RYAN: “' + qa.a + '”'));
      root.appendChild(block);
    }
    root.appendChild(el('p', 'lock-note', rs.rapidFireNote));
    root.appendChild(renderLines(rs.reaction));
    root.appendChild(renderChat(rs.chat));
    root.appendChild(el('p', null, '<strong>Clipped:</strong> “' + rs.clip + '”'));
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
      "Ryan's Ten-Day segment": renderRyanSegment,
    };
    let active = 'The Rebuttal';
    function draw() {
      select.innerHTML = '';
      for (const name of Object.keys(views)) {
        const b = el('button', name === active ? 'active' : '', name);
        b.onclick = () => { active = name; draw(); };
        select.appendChild(b);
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
    const root = el('div');
    const s = E.storylines.friendVsFlemings;
    const card = el('div', 'eyebrow-card');
    card.appendChild(el('div', 'eyebrow', 'RIVAL ROOKIES &middot; CHA AT ATL &middot; OCT 23'));
    card.appendChild(el('h2', null, s.title));
    card.appendChild(el('p', null, s.intro));
    const grid = el('div', 'stat-grid');
    for (const r of s.rows) {
      const box = el('div', 'stat-box');
      box.appendChild(el('div', 'label', r.player.toUpperCase() + ' &middot; PICK ' + r.pick));
      box.appendChild(el('div', 'value', r.line));
      grid.appendChild(box);
    }
    card.appendChild(grid);
    card.appendChild(el('p', 'dek', s.note));
    root.appendChild(card);
    return root;
  }

  function renderLore() {
    const root = el('div');
    for (const c of E.lore) {
      const card = el('div', 'lore-card');
      card.appendChild(el('h3', null, c.name));
      card.appendChild(el('div', 'role', c.role));
      card.appendChild(el('p', null, c.body));
      root.appendChild(card);
    }
    return root;
  }

  const TABS = [
    ['Home', renderHome],
    ['Rankings', renderRankings],
    ['Shows', renderShows],
    ['Storylines', renderStorylines],
    ['Lore', renderLore],
  ];

  function renderTicker() {
    const strip = $('.ticker-strip');
    for (const g of E.ticker) {
      const card = el('div', 'ticker-game');
      const awayWin = g.awayPts > g.homePts;
      card.appendChild(el('div', 'row' + (awayWin ? ' win' : ''), `<span>${g.away}</span><span>${g.awayPts}</span>`));
      card.appendChild(el('div', 'row' + (!awayWin ? ' win' : ''), `<span>${g.home}</span><span>${g.homePts}</span>`));
      card.appendChild(el('div', 'final', g.note ? 'FINAL/' + g.note : 'FINAL'));
      strip.appendChild(card);
    }
  }

  function renderStaffRail() {
    const rail = $('aside.staff-rail');
    for (const p of E.staff) {
      const wrap = el('div');
      const av = el('div', 'avatar', p.initials);
      av.style.background = p.color;
      av.title = p.name;
      if (p.badge) av.appendChild(el('div', 'badge', String(p.badge)));
      wrap.appendChild(av);
      wrap.appendChild(el('div', 'avatar-label', p.name.split(' ')[0]));
      rail.appendChild(wrap);
    }
  }

  function initDarkToggle() {
    const btn = $('#darkToggle');
    btn.onclick = () => {
      document.body.classList.toggle('light');
      btn.textContent = document.body.classList.contains('light') ? 'Dark' : 'Light';
    };
  }

  function init() {
    renderTicker();
    renderStaffRail();
    initDarkToggle();
    const nav = $('nav.tabs');
    const main = $('main');
    const panels = {};
    for (const [name, render] of TABS) {
      const btn = el('button', '', name);
      const panel = el('div', 'panel');
      panel.appendChild(render());
      panels[name] = panel;
      main.appendChild(panel);
      btn.onclick = () => {
        nav.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        Object.values(panels).forEach((p) => p.classList.remove('active'));
        panel.classList.add('active');
      };
      nav.appendChild(btn);
    }
    nav.querySelector('button').classList.add('active');
    Object.values(panels)[0].classList.add('active');
  }

  document.addEventListener('DOMContentLoaded', init);
})();
