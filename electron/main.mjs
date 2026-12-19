// The Box Score desktop app. Everything that touches your exports, your
// archive or your API keys runs here, in the main process. The window only
// draws the paper. Ported from PressBox's electron/main.mjs, scoped down:
// no DynastyOS portraits/logos, no Hall of Fame/playoff predictor - none of
// that applies here (HANDOFF.md section 0). Read aloud's OpenAI voices
// (src/core/tts.js) are PressBox's, key and cache included.
import { app, BrowserWindow, ipcMain, dialog, safeStorage, shell, Notification, protocol, net } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createService } from '../src/core/service.js';
import { setApiKey } from '../src/gen/claude.js';
import { createTts } from '../src/core/tts.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SETTINGS_FILE = () => path.join(app.getPath('userData'), 'settings.json');
const DEFAULTS = {
  exportsDir: null,
  dataDir: null, // null: <userData>/league
  team: 'CHA',
  focusPlayer: 'Ryan Friend',
  watch: true,
  models: { main: 'claude-sonnet-5', fast: 'claude-haiku-5-5' },
  cache: { ttl: '1h', responses: true },
  notify: true,
  budget: {},          // Settings > Budget: weekly, copyDesk, desks, thinking (PressBox's)
  voiceEngine: 'windows', // Settings > Read aloud: 'windows' (free) or 'openai'
  voiceCast: {},
  colors: null,        // Settings > Team colors: { primary, secondary }
  apiKeyEncrypted: null,
  openaiKeyEncrypted: null,
};

let settings = { ...DEFAULTS };
function loadSettings() {
  try { settings = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(SETTINGS_FILE(), 'utf8')) }; } catch { settings = { ...DEFAULTS }; }
  setApiKey(readKey());
}
function saveSettings() {
  fs.mkdirSync(path.dirname(SETTINGS_FILE()), { recursive: true });
  fs.writeFileSync(SETTINGS_FILE(), JSON.stringify(settings, null, 2));
}
// The API key is encrypted with the operating system's keychain (Windows
// DPAPI), never stored in plain text.
function readKey() {
  if (!settings.apiKeyEncrypted) return null;
  try { return safeStorage.decryptString(Buffer.from(settings.apiKeyEncrypted, 'base64')); } catch { return null; }
}
function writeKey(key) {
  if (!key) { settings.apiKeyEncrypted = null; setApiKey(null); return; }
  if (!safeStorage.isEncryptionAvailable()) throw new Error("This computer can't encrypt the key securely, so it wasn't saved.");
  settings.apiKeyEncrypted = safeStorage.encryptString(key.trim()).toString('base64');
  setApiKey(key.trim());
}
// The OpenAI key (read aloud only) is kept the same way, apart from Anthropic's.
function writeOpenaiKey(key) {
  if (!key) { settings.openaiKeyEncrypted = null; return; }
  if (!safeStorage.isEncryptionAvailable()) throw new Error("This computer can't encrypt the key securely, so it wasn't saved.");
  settings.openaiKeyEncrypted = safeStorage.encryptString(key.trim()).toString('base64');
}
function readOpenaiKey() {
  try { return settings.openaiKeyEncrypted ? safeStorage.decryptString(Buffer.from(settings.openaiKeyEncrypted, 'base64')) : null; } catch { return null; }
}
let tts = null;
const publicSettings = () => {
  const { apiKeyEncrypted, openaiKeyEncrypted, ...rest } = settings;
  return { ...rest, hasApiKey: !!apiKeyEncrypted, hasOpenaiKey: !!openaiKeyEncrypted };
};
const dataDir = () => settings.dataDir ?? path.join(app.getPath('userData'), 'league');

// Test hook: a separate data folder (and so its own single-instance lock,
// which Electron keys on it). Unused in normal runs.
if (process.env.COURTSIDE_USER_DATA) app.setPath('userData', process.env.COURTSIDE_USER_DATA);

// One Box Score at a time: two copies syncing into the same archive could clash.
if (!app.requestSingleInstanceLock()) app.quit();
if (process.platform === 'win32') app.setAppUserModelId('app.theboxscore.desktop');
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

let win;
const service = createService({
  getConfig: () => ({ ...settings, dataDir: dataDir() }),
  storeRoot: () => app.getPath('userData'),
  onStatus: (s) => win?.webContents.send('status', s),
  onReady: notify,
});

// A Windows notification when an edition is ready, unless The Box Score is
// already in front of you (Settings can turn these off).
function notify({ title, body }) {
  if (settings.notify === false || !Notification.isSupported() || win?.isFocused()) return;
  const n = new Notification({ title, body, silent: false });
  n.on('click', () => { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); });
  n.show();
}

function register() {
  ipcMain.handle('state:get', (_e, editionNumber) => service.getState(editionNumber));
  ipcMain.handle('sync:run', () => service.sync({ force: false }));
  ipcMain.handle('edition:run', (_e, opts) => service.run(opts ?? {}));
  ipcMain.handle('usage:report', () => service.usageReport());
  ipcMain.handle('rivalry', (_e, opponent, number) => service.rivalry(String(opponent ?? ''), number ?? null));
  ipcMain.handle('predict', (_e, number, forced) => service.predict(number ?? null, forced ?? {}));
  ipcMain.handle('photos:list', () => photoUrls(service.listPhotos()));
  ipcMain.handle('photos:add', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Add photos (the arena, the city, the team)', buttonLabel: 'Add photos', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Photos', extensions: ['jpg', 'jpeg', 'png', 'webp'] }] });
    if (r.canceled || !r.filePaths.length) return { photos: photoUrls(service.listPhotos()), skipped: [] };
    const out = service.addPhotos(r.filePaths.map((p) => ({ path: p, name: path.basename(p) })));
    return { photos: photoUrls(out.photos), skipped: out.skipped };
  });
  ipcMain.handle('photos:remove', (_e, name) => photoUrls(service.removePhoto(name)));
  ipcMain.handle('setPins', (_e, pins) => ({ pins: service.setPins(pins) }));
  ipcMain.handle('seasonReview', (_e, season, opts) => service.seasonReview(season ?? null, opts ?? {}));
  ipcMain.handle('seasonAwards', (_e, season, opts) => service.seasonAwards(season, opts ?? {}));
  ipcMain.handle('nextSeason', (_e, season, opts) => service.nextSeason(season, opts ?? {}));
  ipcMain.handle('carryStorylines', (_e, season, picks) => service.carryStorylines(season, picks));
  ipcMain.handle('openNextSeason', (_e, season, picks) => service.openNextSeason(season, picks));
  ipcMain.handle('findLorePicks', (_e, number) => service.findLorePicks(number));
  ipcMain.handle('settleLorePicks', (_e, number, opts) => service.settleLorePicks(number, opts ?? {}));
  ipcMain.handle('draftLore', () => service.draftLore());
  ipcMain.handle('receipts', () => service.receipts());
  ipcMain.handle('setVerdict', (_e, number, show, name) => service.setVerdict(number, show, name));
  ipcMain.handle('lockerRoom', (_e, number, opts) => service.lockerRoom(number, opts ?? {}));
  ipcMain.handle('teamMeeting', (_e, number, opts) => service.teamMeeting(number, opts ?? {}));
  ipcMain.handle('press', (_e, number, kind, opts) => service.press(number, kind, opts ?? {}));
  ipcMain.handle('pressRecord', () => service.pressRecord());
  ipcMain.handle('saveVoice', (_e, name, text) => service.saveVoice(name, text));
  ipcMain.handle('editStoryline', (_e, id, patch) => service.editStoryline(id, patch ?? {}));
  ipcMain.handle('rewrite', (_e, number, opts) => service.rewrite(number, opts ?? {}));
  ipcMain.handle('frontpages', () => service.frontPages());
  ipcMain.handle('teamstory', (_e, abbr) => service.teamStory(String(abbr ?? '')));
  ipcMain.handle('lore:get', () => service.getLore());
  ipcMain.handle('lore:save', (_e, lore) => service.saveLore(lore));
  ipcMain.handle('settings:get', () => publicSettings());
  ipcMain.handle('tts:speak', async (_e, req) => {
    const r = await tts.speak({ text: req?.text, voice: req?.voice, instructions: req?.instructions, speed: Math.min(1.5, Math.max(0.7, Number(req?.speed) || 1)) });
    return { audio: new Uint8Array(r.audio), cached: r.cached };
  });
  ipcMain.handle('settings:set', (_e, patch) => {
    const { apiKey, openaiKey, ...rest } = patch ?? {};
    const allowed = ['team', 'focusPlayer', 'watch', 'models', 'cache', 'notify', 'budget', 'voiceEngine', 'voiceCast', 'colors'];
    for (const k of allowed) if (k in rest) settings[k] = rest[k];
    if (apiKey !== undefined) writeKey(apiKey);
    if (openaiKey !== undefined) writeOpenaiKey(openaiKey);
    saveSettings();
    service.watch();
    return publicSettings();
  });
  ipcMain.handle('settings:chooseExports', async () => {
    const r = await dialog.showOpenDialog(win, { title: "Choose Sigil's export folder", buttonLabel: 'Use this folder', properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) return publicSettings();
    settings.exportsDir = r.filePaths[0];
    saveSettings();
    service.watch();
    service.syncIfChanged().catch(() => {});
    return publicSettings();
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1400, height: 950, minWidth: 900, minHeight: 640,
    backgroundColor: '#0b0e14',
    title: 'The Box Score',
    icon: path.join(ROOT, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(ROOT, 'electron', 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.removeMenu();
  // Links open in the real browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.loadFile(path.join(ROOT, 'www', 'index.html'));
}

// The owner's photos live in the league's data folder and are served to the
// window as bsphoto://photos/<name> (PressBox's pbphoto). Nothing is bundled.
protocol.registerSchemesAsPrivileged([{ scheme: 'bsphoto', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
const photoUrls = (names) => names.map((name) => ({ name, url: `bsphoto://photos/${encodeURIComponent(name)}` }));


app.whenReady().then(async () => {
  protocol.handle('bsphoto', (req) => {
    const file = service.photoFile(decodeURIComponent(new URL(req.url).pathname.replace(/^\//, '')));
    return file && fs.existsSync(file) ? net.fetch(pathToFileURL(file).toString()).catch(() => new Response('Not found', { status: 404 })) : new Response('Not found', { status: 404 });
  });
  loadSettings();
  tts = createTts({ getKey: readOpenaiKey, cacheDir: path.join(app.getPath('userData'), 'voice-cache') });
  tts.prune().catch(() => {});
  register();
  createWindow();
  service.watch();
  // Catch up on games played while the app was closed, or write the first edition.
  // Nothing happens if the exports folder hasn't changed since the last sync.
  if (settings.exportsDir) service.syncIfChanged().catch(() => {});
});
app.on('window-all-closed', () => app.quit());
