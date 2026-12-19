// Browser mode, for development: `npm start` (src/cli.js serve). The desktop
// app doesn't use this - ported from PressBox's src/server.js, scoped to the
// API this project actually has.
import http from 'node:http';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createService } from './core/service.js';

const WWW = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'www');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

export function startServer({ config, demo = null }) {
  const listeners = new Set();
  const service = createService({
    getConfig: () => config, storeRoot: () => config.dataDir, demo,
    onStatus: (s) => { for (const res of listeners) res.write(`data: ${JSON.stringify(s)}\n\n`); },
  });
  service.watch();

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const send = (code, body, type = 'application/json') => {
      res.writeHead(code, { 'content-type': type });
      res.end(type === 'application/json' ? JSON.stringify(body) : body);
    };
    const readBody = async () => {
      let data = '';
      for await (const chunk of req) { data += chunk; if (data.length > 1e6) throw new Error('Too large'); }
      return data ? JSON.parse(data) : {};
    };
    try {
      if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
        return send(200, await fsp.readFile(path.join(WWW, 'index.html'), 'utf8'), TYPES['.html']);
      }
      // Static files the page itself asks for (app.js, styles.css, content/edition-NNN.js
      // if the UI ever requests one directly) - everything else goes through /api.
      if (req.method === 'GET' && /^\/(app\.js|styles\.css|content\/[\w.-]+\.js)$/.test(url.pathname)) {
        const file = path.join(WWW, url.pathname);
        return send(200, await fsp.readFile(file, 'utf8'), TYPES[path.extname(file)] ?? 'text/plain');
      }
      if (req.method === 'GET' && url.pathname === '/api/state') {
        const n = url.searchParams.get('edition');
        return send(200, await service.getState(n ? Number(n) : undefined));
      }
      if (req.method === 'POST' && url.pathname === '/api/sync') return send(200, await service.sync(await readBody().catch(() => ({}))));
      if (req.method === 'POST' && url.pathname === '/api/run') {
        service.run().catch(() => {});
        return send(202, { ok: true });
      }
      if (req.method === 'GET' && url.pathname === '/api/lore') return send(200, await service.getLore());
      if (req.method === 'POST' && url.pathname === '/api/lore') return send(200, await service.saveLore(await readBody()));
      if (req.method === 'GET' && url.pathname === '/api/usage') return send(200, await service.usageReport());
      if (req.method === 'GET' && url.pathname === '/api/rivalry') { const n = url.searchParams.get('edition'); return send(200, await service.rivalry(url.searchParams.get('opponent') ?? '', n ? Number(n) : null)); }
      if (req.method === 'POST' && url.pathname === '/api/predict') { const b = await readBody(); return send(200, await service.predict(b.number ?? null, b.forced ?? {})); }
      if (req.method === 'GET' && url.pathname === '/api/season') return send(200, await service.seasonReview(url.searchParams.get('season') || null));
      if (req.method === 'POST' && url.pathname === '/api/season') { const b = await readBody(); return send(200, await service.seasonReview(b.season ?? null, b)); }
      if (req.method === 'POST' && url.pathname === '/api/seasonawards') { const b = await readBody(); return send(200, await service.seasonAwards(b.season, b)); }
      if (req.method === 'POST' && url.pathname === '/api/nextseason') { const b = await readBody(); return send(200, await service.nextSeason(b.season, b)); }
      if (req.method === 'POST' && url.pathname === '/api/carry') { const b = await readBody(); return send(200, b.next ? await service.openNextSeason(b.season, b.picks) : await service.carryStorylines(b.season, b.picks)); }
      if (req.method === 'POST' && url.pathname === '/api/lorepicks') { const b = await readBody(); return send(200, b.find ? await service.findLorePicks(b.number) : await service.settleLorePicks(b.number, b)); }
      if (req.method === 'POST' && url.pathname === '/api/loredraft') return send(200, await service.draftLore());
      if (req.method === 'GET' && url.pathname === '/api/receipts') return send(200, await service.receipts());
      if (req.method === 'POST' && url.pathname === '/api/verdict') { const b = await readBody(); return send(200, await service.setVerdict(b.number, b.show, b.name)); }
      if (req.method === 'POST' && url.pathname === '/api/locker') { const b = await readBody(); return send(200, await service.lockerRoom(b.number ?? null, b)); }
      if (req.method === 'POST' && url.pathname === '/api/meeting') { const b = await readBody(); return send(200, await service.teamMeeting(b.number ?? null, b)); }
      if (req.method === 'POST' && url.pathname === '/api/press') { const b = await readBody(); return send(200, await service.press(b.number ?? null, b.kind, b)); }
      if (req.method === 'GET' && url.pathname === '/api/pressrecord') return send(200, await service.pressRecord());
      if (req.method === 'POST' && url.pathname === '/api/voice') { const b = await readBody(); return send(200, await service.saveVoice(b.name, b.text)); }
      if (req.method === 'POST' && url.pathname === '/api/storyline') { const b = await readBody(); return send(200, await service.editStoryline(b.id, b)); }
      if (req.method === 'POST' && url.pathname === '/api/rewrite') { const b = await readBody(); return send(202, await service.rewrite(b.number, b)); }
      if (req.method === 'GET' && url.pathname === '/api/frontpages') return send(200, await service.frontPages());
      if (req.method === 'GET' && url.pathname === '/api/teamstory') return send(200, await service.teamStory(url.searchParams.get('team') ?? ''));
      if (req.method === 'GET' && url.pathname === '/api/settings') {
        const { apiKey, ...rest } = config;
        return send(200, { ...rest, hasApiKey: !!apiKey });
      }
      if (req.method === 'GET' && url.pathname === '/api/events') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
        res.write(`data: ${JSON.stringify(service.status())}\n\n`);
        listeners.add(res);
        req.on('close', () => listeners.delete(res));
        return;
      }
      send(404, { error: 'Not found' });
    } catch (err) {
      send(500, { error: err.message });
    }
  });
  server.listen(config.port, '127.0.0.1', () => {
    console.log(`The Box Score is running at http://localhost:${config.port}${demo ? ' (demo)' : ''}`);
  });
  return server;
}
