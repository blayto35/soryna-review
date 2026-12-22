// Pont sécurisé entre les fenêtres et le processus principal.
const { contextBridge, ipcRenderer } = require('electron');

const invoke = (ch, ...args) => ipcRenderer.invoke(ch, ...args);
const on = (ch) => (cb) => {
  const listener = (_e, data) => cb(data);
  ipcRenderer.on(ch, listener);
  return () => ipcRenderer.removeListener(ch, listener);
};

contextBridge.exposeInMainWorld('soryna', {
  // Application
  getConfig: () => invoke('app:config'),
  setMode: (mode) => invoke('app:set-mode', mode),
  getSettings: () => invoke('settings:get'),
  copy: (text) => invoke('clipboard:write', text),

  // Fiches
  listFiches: () => invoke('fiches:list'),
  getFiche: (id) => invoke('fiches:get', id),
  updateFiche: (id, patch) => invoke('fiches:update', id, patch),
  deleteFiche: (id) => invoke('fiches:delete', id),
  regenerateSummary: (id) => invoke('fiches:regenerate', id),
  shareText: (id, detailed) => invoke('fiches:share-text', id, !!detailed),

  // Session
  startSession: (payload) => invoke('session:start', payload),
  endSession: () => invoke('session:end'),
  getSession: () => invoke('session:get'),
  onSessionEnded: on('session:ended'),

  // Overlay
  beginNote: () => invoke('note:begin'),
  addNote: (note) => invoke('note:add', note),
  deleteNote: (id) => invoke('note:delete', id),
  releaseFocus: () => invoke('overlay:release-focus'),
  resizeOverlay: (h) => invoke('overlay:resize', h),
  manualClock: (action, value) => invoke('clock:manual', action, value),
  onTick: on('clock:tick'),
  onNewNote: on('overlay:new-note'),
  onSessionUpdate: on('session:update'),
});
