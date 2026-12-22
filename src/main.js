const { app, BrowserWindow, ipcMain, globalShortcut, screen, clipboard, shell } = require('electron');
const path = require('path');
const crypto = require('crypto');

const store = require('./store');
const live = require('./liveclient');
const { TAGS, GRAVITIES, ROLES, HOTKEYS, DISCONNECT_END_DELAY } = require('./constants');
const { buildSummary, formatShare, formatDetail } = require('./summary');

const PRELOAD = path.join(__dirname, 'preload.js');
const OVERLAY_WIDTH = 390;

let mainWin = null;
let overlayWin = null;
let appMode = 'solo';
let session = null; // fiche en cours

// ───────────────────────────── Horloge de jeu ─────────────────────────────
// source : 'waiting' (pas encore de partie), 'live' (API LoL), 'manual' (chrono)
const clock = {
  source: 'waiting',
  liveTime: 0,
  liveAt: 0,
  livePaused: false,
  connectedOnce: false,
  lastOkAt: 0,
  manualBase: 0,
  manualStartedAt: null,
};

function currentTime() {
  if (clock.source === 'live') {
    const drift = clock.livePaused ? 0 : (Date.now() - clock.liveAt) / 1000;
    return clock.liveTime + Math.min(drift, 2);
  }
  if (clock.source === 'manual') {
    const run = clock.manualStartedAt ? (Date.now() - clock.manualStartedAt) / 1000 : 0;
    return clock.manualBase + run;
  }
  return 0;
}

function applyLiveTime(t) {
  // Deux relevés identiques = jeu en pause (replay) : on n'extrapole plus.
  clock.livePaused = clock.source === 'live' && Math.abs(t - clock.liveTime) < 0.01;
  clock.liveTime = t;
  clock.liveAt = Date.now();
  clock.lastOkAt = Date.now();
  if (clock.source !== 'live') {
    clock.source = 'live';
    clock.manualStartedAt = null;
  }
}

/** Timing précis au moment de l'appui : relevé frais, sinon extrapolation. */
async function captureTime() {
  if (clock.source !== 'manual') {
    try {
      const s = await live.gameStats(300);
      if (typeof s.gameTime === 'number') applyLiveTime(s.gameTime);
    } catch (_) {
      /* on garde l'extrapolation */
    }
  }
  return Math.round(currentTime() * 10) / 10;
}

let pollTimer = null;
let pollTick = 0;
let polling = false;

function startPolling() {
  stopPolling();
  pollTick = 0;
  pollTimer = setInterval(pollOnce, 1000);
  pollOnce();
}

function stopPolling() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = null;
}

async function pollOnce() {
  if (!session || polling) return;
  polling = true;
  pollTick++;
  try {
    const s = await live.gameStats();
    if (typeof s.gameTime === 'number') {
      const first = !clock.connectedOnce;
      applyLiveTime(s.gameTime);
      clock.connectedOnce = true;
      if (first || pollTick % 30 === 0) refreshGameInfo();
    }
    if (pollTick % 3 === 0) {
      const ev = await live.events().catch(() => null);
      const end = ev && (ev.Events || []).find((e) => e.EventName === 'GameEnd');
      if (end) {
        session.gameInfo = { ...(session.gameInfo || {}), result: end.Result || '' };
        return endSession('game_end');
      }
    }
  } catch (_) {
    if (clock.source === 'live' && clock.connectedOnce) {
      const silent = (Date.now() - clock.lastOkAt) / 1000;
      if (silent > DISCONNECT_END_DELAY) return endSession('game_closed');
    }
  } finally {
    polling = false;
  }
}

async function refreshGameInfo() {
  try {
    const d = await live.allGameData();
    if (!session) return;
    session.gameInfo = { ...(session.gameInfo || {}), ...live.extractGameInfo(d) };
    store.upsertFiche(session);
  } catch (_) {
    /* pas grave */
  }
}

// Envoi régulier de l'horloge à l'overlay
let tickTimer = null;
function startTicking() {
  stopTicking();
  tickTimer = setInterval(sendTick, 250);
}
function stopTicking() {
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = null;
}
function sendTick() {
  if (!overlayWin || overlayWin.isDestroyed() || !session) return;
  overlayWin.webContents.send('clock:tick', {
    source: clock.source,
    time: currentTime(),
    running: clock.source === 'live' ? !clock.livePaused : !!clock.manualStartedAt,
    champion: (session.gameInfo && session.gameInfo.champion) || '',
  });
}

// ───────────────────────────── Fenêtres ─────────────────────────────
function createMainWindow() {
  mainWin = new BrowserWindow({
    width: 1240,
    height: 800,
    minWidth: 980,
    minHeight: 620,
    backgroundColor: '#0b0e16',
    title: 'Soryna Review',
    autoHideMenuBar: true,
    show: false,
    webPreferences: { preload: PRELOAD, contextIsolation: true, nodeIntegration: false },
  });
  mainWin.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWin.once('ready-to-show', () => mainWin.show());
  mainWin.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWin.on('closed', () => {
    mainWin = null;
    if (session) endSession('app_closed');
    app.quit();
  });
}

function createOverlay() {
  if (overlayWin && !overlayWin.isDestroyed()) return overlayWin;
  const { workArea } = screen.getPrimaryDisplay();
  const saved = store.getSettings().overlayPos;
  const pos =
    saved && screen.getDisplayMatching({ ...saved, width: OVERLAY_WIDTH, height: 100 })
      ? saved
      : { x: workArea.x + 16, y: workArea.y + Math.round(workArea.height * 0.18) };

  overlayWin = new BrowserWindow({
    x: pos.x,
    y: pos.y,
    width: OVERLAY_WIDTH,
    height: 120,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    show: false,
    title: 'Soryna Review — Overlay',
    webPreferences: { preload: PRELOAD, contextIsolation: true, nodeIntegration: false },
  });
  // Niveau le plus haut : passe au-dessus du jeu en mode "Sans bordure".
  overlayWin.setAlwaysOnTop(true, 'screen-saver');
  overlayWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlayWin.loadFile(path.join(__dirname, 'renderer', 'overlay.html'));
  overlayWin.on('moved', () => {
    const [x, y] = overlayWin.getPosition();
    store.setSettings({ overlayPos: { x, y } });
  });
  // Alt+F4 sur l'overlay ne doit pas perdre la review en cours.
  overlayWin.on('close', (e) => {
    if (session) e.preventDefault();
  });
  overlayWin.on('closed', () => (overlayWin = null));
  return overlayWin;
}

/** Rend le focus au jeu : cacher puis ré-afficher sans activer. */
function releaseOverlayFocus() {
  if (!overlayWin || overlayWin.isDestroyed()) return;
  overlayWin.hide();
  overlayWin.showInactive();
  overlayWin.setAlwaysOnTop(true, 'screen-saver');
}

// ───────────────────────────── Session ─────────────────────────────
function sessionView() {
  if (!session) return null;
  return {
    id: session.id,
    mode: session.mode,
    student: session.student,
    team: session.team,
    notes: session.notes,
  };
}

function pushSessionUpdate() {
  if (overlayWin && !overlayWin.isDestroyed()) overlayWin.webContents.send('session:update', sessionView());
}

async function beginNote() {
  if (!session || !overlayWin) return;
  const gameTime = await captureTime();
  if (!overlayWin.isVisible()) overlayWin.showInactive();
  overlayWin.show();
  overlayWin.focus();
  overlayWin.webContents.focus();
  overlayWin.webContents.send('overlay:new-note', { gameTime });
}

function registerShortcuts() {
  globalShortcut.unregisterAll();
  const ok1 = globalShortcut.register(HOTKEYS.note, beginNote);
  const ok2 = globalShortcut.register(HOTKEYS.toggle, () => {
    if (!overlayWin) return;
    if (overlayWin.isVisible()) overlayWin.hide();
    else overlayWin.showInactive();
  });
  return ok1 && ok2;
}

function startSession(payload) {
  if (session) return { ok: false, error: 'Une review est déjà en cours.' };
  const now = Date.now();
  session = {
    id: crypto.randomUUID(),
    mode: appMode,
    createdAt: now,
    endedAt: null,
    status: 'en_cours',
    student: appMode === 'solo' ? (payload.student || '').trim() : '',
    team: appMode === 'team' ? { name: (payload.teamName || '').trim(), roster: payload.roster || {} } : null,
    context: (payload.context || '').trim(),
    notes: [],
    gameInfo: null,
    duration: 0,
    summary: null,
    clockSource: null,
  };
  Object.assign(clock, {
    source: 'waiting',
    liveTime: 0,
    liveAt: 0,
    livePaused: false,
    connectedOnce: false,
    lastOkAt: 0,
    manualBase: 0,
    manualStartedAt: null,
  });
  store.upsertFiche(session);
  if (appMode === 'solo' && session.student) store.setSettings({ lastStudent: session.student });
  if (appMode === 'team') store.setSettings({ lastTeamName: session.team.name, lastRoster: session.team.roster });

  createOverlay();
  const show = () => {
    overlayWin.showInactive();
    pushSessionUpdate();
  };
  if (overlayWin.webContents.isLoading()) overlayWin.webContents.once('did-finish-load', show);
  else show();

  const hotkeysOk = registerShortcuts();
  startPolling();
  startTicking();
  if (mainWin) mainWin.minimize();
  return { ok: true, id: session.id, hotkeysOk };
}

function endSession(reason) {
  if (!session) return null;
  stopPolling();
  stopTicking();
  globalShortcut.unregisterAll();

  const fiche = session;
  session = null;
  const lastNote = Math.max(0, ...fiche.notes.map((n) => n.gameTime));
  fiche.duration = Math.round(Math.max(currentTime(), lastNote));
  fiche.clockSource = clock.connectedOnce ? 'live' : clock.source;
  fiche.endedAt = Date.now();
  fiche.status = 'terminee';
  fiche.endReason = reason;
  fiche.summary = buildSummary(fiche);
  store.upsertFiche(fiche);

  if (overlayWin && !overlayWin.isDestroyed()) overlayWin.close();
  if (mainWin) {
    if (mainWin.isMinimized()) mainWin.restore();
    mainWin.show();
    mainWin.focus();
    mainWin.webContents.send('session:ended', { id: fiche.id, reason });
  }
  return fiche.id;
}

// ───────────────────────────── IPC ─────────────────────────────
function registerIpc() {
  ipcMain.handle('app:config', () => ({
    tags: TAGS,
    gravities: GRAVITIES,
    roles: ROLES,
    hotkeys: HOTKEYS,
    version: require('../package.json').version,
    mode: appMode,
  }));
  ipcMain.handle('app:set-mode', (_e, mode) => {
    if (session) return appMode; // on ne change pas de mode en pleine review
    appMode = mode === 'team' ? 'team' : 'solo';
    store.setSettings({ lastMode: appMode });
    return appMode;
  });
  ipcMain.handle('settings:get', () => store.getSettings());
  ipcMain.handle('clipboard:write', (_e, text) => {
    clipboard.writeText(String(text || ''));
    return true;
  });

  // Fiches
  ipcMain.handle('fiches:list', () => store.listFiches());
  ipcMain.handle('fiches:get', (_e, id) => store.getFiche(id));
  ipcMain.handle('fiches:update', (_e, id, patch) => {
    const f = store.getFiche(id);
    if (!f || (session && session.id === id)) return null;
    const allowed = ['summary', 'notes', 'student', 'context', 'team'];
    for (const k of allowed) if (k in patch) f[k] = patch[k];
    return store.upsertFiche(f);
  });
  ipcMain.handle('fiches:delete', (_e, id) => {
    if (session && session.id === id) return false;
    store.deleteFiche(id);
    return true;
  });
  ipcMain.handle('fiches:regenerate', (_e, id) => {
    const f = store.getFiche(id);
    if (!f) return null;
    f.summary = buildSummary(f);
    if (f.status === 'en_cours' && !(session && session.id === id)) f.status = 'terminee';
    return store.upsertFiche(f);
  });
  ipcMain.handle('fiches:share-text', (_e, id, detailed) => {
    const f = store.getFiche(id);
    if (!f) return '';
    return detailed ? formatDetail(f) : formatShare(f);
  });

  // Session
  ipcMain.handle('session:start', (_e, payload) => startSession(payload || {}));
  ipcMain.handle('session:end', () => endSession('manual'));
  ipcMain.handle('session:get', () => sessionView());

  // Overlay
  ipcMain.handle('note:begin', () => beginNote());
  ipcMain.handle('note:add', (_e, note) => {
    if (!session) return null;
    const n = {
      id: crypto.randomUUID(),
      gameTime: Math.max(0, Number(note.gameTime) || 0),
      tag: TAGS.some((t) => t.id === note.tag) ? note.tag : TAGS[0].id,
      gravity: [1, 2, 3].includes(note.gravity) ? note.gravity : 2,
      player: session.mode === 'team' && note.player && note.player !== 'team' ? note.player : null,
      comment: String(note.comment || '').slice(0, 500),
      createdAt: Date.now(),
    };
    session.notes.push(n);
    store.upsertFiche(session);
    pushSessionUpdate();
    return n;
  });
  ipcMain.handle('note:delete', (_e, noteId) => {
    if (!session) return;
    session.notes = session.notes.filter((n) => n.id !== noteId);
    store.upsertFiche(session);
    pushSessionUpdate();
  });
  ipcMain.handle('overlay:release-focus', () => releaseOverlayFocus());
  ipcMain.handle('overlay:resize', (_e, height) => {
    if (!overlayWin) return;
    const h = Math.max(60, Math.min(900, Math.ceil(height)));
    const [w] = overlayWin.getSize();
    if (overlayWin.getSize()[1] !== h) overlayWin.setSize(w, h);
  });
  ipcMain.handle('clock:manual', (_e, action, value) => {
    if (clock.source === 'live') return;
    const t = currentTime();
    if (action === 'start') {
      clock.source = 'manual';
      clock.manualBase = t;
      clock.manualStartedAt = Date.now();
    } else if (action === 'pause') {
      clock.source = 'manual';
      clock.manualBase = t;
      clock.manualStartedAt = null;
    } else if (action === 'set') {
      clock.source = 'manual';
      clock.manualBase = Math.max(0, Number(value) || 0);
      if (clock.manualStartedAt) clock.manualStartedAt = Date.now();
    }
    sendTick();
  });
}

// ───────────────────────────── App ─────────────────────────────
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWin) return;
    if (mainWin.isMinimized()) mainWin.restore();
    mainWin.focus();
  });

  app.whenReady().then(() => {
    app.setAppUserModelId('com.soryna.review');
    registerIpc();
    createMainWindow();
  });

  app.on('will-quit', () => globalShortcut.unregisterAll());
  app.on('window-all-closed', () => app.quit());
}
