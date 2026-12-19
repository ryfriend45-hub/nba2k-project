// The only doorway between the window and the app. The window can ask for
// these things and nothing else: no file access, no Node, no keys.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('boxscore', {
  getState: (editionNumber) => ipcRenderer.invoke('state:get', editionNumber),
  sync: () => ipcRenderer.invoke('sync:run'),
  run: (opts) => ipcRenderer.invoke('edition:run', opts),
  usageReport: () => ipcRenderer.invoke('usage:report'),
  rivalry: (opponent, number) => ipcRenderer.invoke('rivalry', opponent, number),
  predict: (number, forced) => ipcRenderer.invoke('predict', number, forced),
  listPhotos: () => ipcRenderer.invoke('photos:list'),
  addPhotos: () => ipcRenderer.invoke('photos:add'),
  removePhoto: (name) => ipcRenderer.invoke('photos:remove', name),
  setPins: (pins) => ipcRenderer.invoke('setPins', pins),
  seasonReview: (season, opts) => ipcRenderer.invoke('seasonReview', season, opts),
  seasonAwards: (season, opts) => ipcRenderer.invoke('seasonAwards', season, opts),
  nextSeason: (season, opts) => ipcRenderer.invoke('nextSeason', season, opts),
  carryStorylines: (season, picks) => ipcRenderer.invoke('carryStorylines', season, picks),
  openNextSeason: (season, picks) => ipcRenderer.invoke('openNextSeason', season, picks),
  findLorePicks: (number) => ipcRenderer.invoke('findLorePicks', number),
  settleLorePicks: (number, opts) => ipcRenderer.invoke('settleLorePicks', number, opts),
  draftLore: () => ipcRenderer.invoke('draftLore'),
  receipts: () => ipcRenderer.invoke('receipts'),
  setVerdict: (number, show, name) => ipcRenderer.invoke('setVerdict', number, show, name),
  lockerRoom: (number, opts) => ipcRenderer.invoke('lockerRoom', number, opts),
  teamMeeting: (number, opts) => ipcRenderer.invoke('teamMeeting', number, opts),
  press: (number, kind, opts) => ipcRenderer.invoke('press', number, kind, opts),
  pressRecord: () => ipcRenderer.invoke('pressRecord'),
  saveVoice: (name, text) => ipcRenderer.invoke('saveVoice', name, text),
  editStoryline: (id, patch) => ipcRenderer.invoke('editStoryline', id, patch),
  rewrite: (number, opts) => ipcRenderer.invoke('rewrite', number, opts),
  frontPages: () => ipcRenderer.invoke('frontpages'),
  teamStory: (abbr) => ipcRenderer.invoke('teamstory', abbr),
  getLore: () => ipcRenderer.invoke('lore:get'),
  saveLore: (lore) => ipcRenderer.invoke('lore:save', lore),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  chooseExports: () => ipcRenderer.invoke('settings:chooseExports'),
  ttsSpeak: (req) => ipcRenderer.invoke('tts:speak', req),
  onStatus: (fn) => {
    const handler = (_e, s) => fn(s);
    ipcRenderer.on('status', handler);
    return () => ipcRenderer.removeListener('status', handler);
  },
});
