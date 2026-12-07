// Renders window.EDITION (www/content/edition-001.js) using PressBox's actual
// component classes (.panel, .hed/.dek/.byline/.story, .leader, .mvline, .feed,
// .chip, .sg) ported from CFB-project-pressbox-latest/web/index.html, not an
// approximation of them.
(function () {
  const E = window.EDITION;
  const $ = (sel) => document.querySelector(sel);
  const el = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; };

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

  function renderHome() {
    const root = el('div');
    root.appendChild(el('div', 'cadence-note', E.cadenceNote));
    root.appendChild(renderStory(E.frontPage.lead, 'lead'));
    root.appendChild(renderStory(E.frontPage.routine));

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
      who.appendChild(el('b', null, t.team + ' <span class="rec" style="margin-left:8px">' + t.record + '</span>'));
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
      li.appendChild(el('div', 'avatar', l.speaker.slice(0, 2)));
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
    const s = E.storylines.friendVsFlemings;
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
      who.appendChild(el('b', null, e.name + ' <span class="rec" style="margin-left:8px">' + e.team + '</span>'));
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
    for (const g of E.ticker) {
      const card = el('div', 'sg' + (g.away === 'CHA' || g.home === 'CHA' ? ' mine' : ''));
      const awayWin = g.awayPts > g.homePts;
      card.appendChild(el('div', 't' + (awayWin ? ' w' : ''), `<span class="chip">${g.away}</span>${g.away}`));
      card.appendChild(el('div', 's' + (awayWin ? ' w' : ''), String(g.awayPts)));
      card.appendChild(el('div', 't' + (!awayWin ? ' w' : ''), `<span class="chip">${g.home}</span>${g.home}`));
      card.appendChild(el('div', 's' + (!awayWin ? ' w' : ''), String(g.homePts)));
      card.appendChild(el('div', 'st', g.note ? 'FINAL/' + g.note : 'FINAL'));
      strip.appendChild(card);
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
    initDarkToggle();
    const nav = $('nav.tabs');
    const main = $('main');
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

  document.addEventListener('DOMContentLoaded', init);
})();
