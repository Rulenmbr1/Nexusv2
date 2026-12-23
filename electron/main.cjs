const {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  screen,
  shell,
  systemPreferences,
  Tray,
} = require('electron');
const { execFile } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const pkg = require('../package.json');

const APP_VERSION_LABEL = `NeXus ${pkg.nexusVersion || pkg.version || '2.2'}`;

app.setName('NeXus');
if (process.platform === 'win32') {
  app.setAppUserModelId('com.nexus.desktop');
}

// When distributed as a Windows Portable .exe, keep userData next to the portable executable
// so notes, settings, and images persist cleanly across launches.
// If a legacy INotes-Data folder already exists, reuse it so existing notes & settings remain intact.
if (process.env.PORTABLE_EXECUTABLE_DIR) {
  const nexusDataDir = path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'NeXus-Data');
  const legacyDataDir = path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'INotes-Data');
  const targetDataDir =
    !fs.existsSync(nexusDataDir) && fs.existsSync(legacyDataDir) ? legacyDataDir : nexusDataDir;
  try {
    fs.mkdirSync(targetDataDir, { recursive: true });
    app.setPath('userData', targetDataDir);
  } catch {
    // Fall back to default %APPDATA%/NeXus if portable directory is read-only
  }
}

const isDev = Boolean(process.env.ELECTRON_START_URL);
const DIST_INDEX = path.join(__dirname, '..', 'dist', 'index.html');
const PRELOAD_PATH = path.join(__dirname, 'preload.cjs');
const ICON_PATH =
  process.platform === 'win32'
    ? path.join(__dirname, '..', 'build-resources', 'icon.ico')
    : path.join(__dirname, '..', 'public', 'pwa-512x512.png');
const TRAY_ICON_PATH =
  process.platform === 'win32'
    ? path.join(__dirname, '..', 'build-resources', 'icon.ico')
    : path.join(__dirname, '..', 'build-resources', 'tray-icon.png');

/** @type {BrowserWindow | null} */
let mainWindow = null;
/** @type {BrowserWindow | null} */
let quickCaptureWindow = null;
/** @type {Tray | null} */
let appTray = null;
/** @type {Map<string, BrowserWindow>} */
const stickyWindows = new Map();
/** @type {Map<string, string>} id -> registered accelerator */
const registeredGlobalAccelerators = new Map();
let isQuitting = false;
/** @type {{ x: number; y: number; width: number; height: number } | null} */
let savedNormalMainBounds = null;

function getMainBoundsFilePath() {
  return path.join(app.getPath('userData'), 'nexus-main-window-bounds.json');
}

function loadSavedMainBounds() {
  try {
    const raw = fs.readFileSync(getMainBoundsFilePath(), 'utf8');
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.width === 'number' &&
      typeof parsed.height === 'number' &&
      parsed.width >= 420 &&
      parsed.height >= 460
    ) {
      return {
        x: typeof parsed.x === 'number' ? Math.round(parsed.x) : undefined,
        y: typeof parsed.y === 'number' ? Math.round(parsed.y) : undefined,
        width: Math.round(parsed.width),
        height: Math.round(parsed.height),
      };
    }
  } catch {
    // ignore missing/corrupt bounds file
  }
  return null;
}

function persistMainBounds(bounds) {
  if (!bounds || bounds.width < 420 || bounds.height < 460) return;
  savedNormalMainBounds = {
    x: Math.round(bounds.x),
    y: Math.round(bounds.y),
    width: Math.round(bounds.width),
    height: Math.round(bounds.height),
  };
  try {
    fs.writeFileSync(getMainBoundsFilePath(), JSON.stringify(savedNormalMainBounds), 'utf8');
  } catch {
    // ignore disk errors
  }
}

function clampRectToVisibleDisplays(rect, minW = 240, minH = 180, staggerIndex = 0) {
  const displays = screen.getAllDisplays();
  const primary = (screen.getPrimaryDisplay() || displays[0])?.workArea || {
    x: 0,
    y: 0,
    width: 1280,
    height: 800,
  };

  const width = Math.max(
    minW,
    Math.min(Math.round(Number(rect.width) || 380), Math.max(minW, primary.width - 24))
  );
  const height = Math.max(
    minH,
    Math.min(Math.round(Number(rect.height) || 420), Math.max(minH, primary.height - 24))
  );

  if (typeof rect.x !== 'number' || typeof rect.y !== 'number' || !Number.isFinite(rect.x) || !Number.isFinite(rect.y)) {
    const offset = (staggerIndex % 6) * 32;
    return {
      x: primary.x + Math.max(20, Math.min(primary.width - width - 20, 64 + offset)),
      y: primary.y + Math.max(20, Math.min(primary.height - height - 20, 64 + offset)),
      width,
      height,
    };
  }

  const rx = Math.round(rect.x);
  const ry = Math.round(rect.y);
  const match = displays.find((d) => {
    const wa = d.workArea;
    const overlapW = Math.min(rx + width, wa.x + wa.width) - Math.max(rx, wa.x);
    const overlapH = Math.min(ry + height, wa.y + wa.height) - Math.max(ry, wa.y);
    return overlapW >= 80 && overlapH >= 60;
  });

  if (match) {
    const wa = match.workArea;
    const clampedW = Math.min(width, Math.max(minW, wa.width - 16));
    const clampedH = Math.min(height, Math.max(minH, wa.height - 16));
    return {
      x: Math.max(wa.x, Math.min(rx, wa.x + wa.width - clampedW)),
      y: Math.max(wa.y, Math.min(ry, wa.y + wa.height - clampedH)),
      width: clampedW,
      height: clampedH,
    };
  }

  return {
    x: Math.max(primary.x + 16, primary.x + Math.round((primary.width - width) / 2)),
    y: Math.max(primary.y + 16, primary.y + Math.round((primary.height - height) / 2)),
    width,
    height,
  };
}

function isAllowedExternalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function sanitizeBackgroundHex(raw, fallback = '#FFF8D6') {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.trim())) {
    return raw.trim();
  }
  return fallback;
}

function attachWindowSecurity(win) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    const current = win.webContents.getURL();
    if (url === current) return;
    if (isDev && url.startsWith(process.env.ELECTRON_START_URL)) return;
    if (url.startsWith('file://') && url.includes('index.html')) return;
    event.preventDefault();
    if (isAllowedExternalUrl(url)) {
      void shell.openExternal(url);
    }
  });

  // Preserve standard native Windows text-editing context menu (Cut/Copy/Paste/Select All)
  // whenever right-clicking selected text or an editable field.
  win.webContents.on('context-menu', (_event, params) => {
    const hasSelection = Boolean(params.selectionText && params.selectionText.trim().length > 0);
    if (!params.isEditable && !hasSelection) return;

    /** @type {Electron.MenuItemConstructorOptions[]} */
    const items = [];
    if (params.isEditable) {
      items.push(
        { role: 'undo', enabled: params.editFlags.canUndo },
        { role: 'redo', enabled: params.editFlags.canRedo },
        { type: 'separator' },
        { role: 'cut', enabled: params.editFlags.canCut },
        { role: 'copy', enabled: params.editFlags.canCopy },
        { role: 'paste', enabled: params.editFlags.canPaste },
        { type: 'separator' },
        { role: 'selectAll', enabled: params.editFlags.canSelectAll }
      );
    } else if (hasSelection) {
      items.push({ role: 'copy', enabled: params.editFlags.canCopy });
    }

    if (items.length > 0) {
      const menu = Menu.buildFromTemplate(items);
      menu.popup({ window: win });
    }
  });
}

function loadAppUrl(win, hash = '') {
  if (isDev) {
    const base = process.env.ELECTRON_START_URL.replace(/\/$/, '');
    const target = hash ? `${base}/#${hash}` : base;
    return win.loadURL(target);
  }
  return win.loadFile(DIST_INDEX, hash ? { hash } : undefined);
}

function focusMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  if (savedNormalMainBounds) {
    const clamped = clampRectToVisibleDisplays(savedNormalMainBounds, 420, 460);
    if (!mainWindow.isMaximized()) {
      mainWindow.setBounds(clamped);
    }
  }
  mainWindow.show();
  mainWindow.focus();
}

function notifyAllRenderers(channel, payload, excludeWebContentsId = -1) {
  const targets = [mainWindow, quickCaptureWindow, ...stickyWindows.values()];
  for (const win of targets) {
    if (!win || win.isDestroyed()) continue;
    if (win.webContents.id === excludeWebContentsId) continue;
    try {
      win.webContents.send(channel, payload);
    } catch {
      // ignore closed webContents
    }
  }
}

function updateTrayMenu() {
  if (!appTray || appTray.isDestroyed()) return;
  const trayMenu = Menu.buildFromTemplate([
    {
      label: 'Open NeXus',
      click: () => focusMainWindow(),
    },
    {
      label: 'Quick Capture (Ctrl+Alt+Space)',
      click: () => openQuickCaptureWindow(),
    },
    {
      label: 'Always on Top (Main Window)',
      type: 'checkbox',
      checked: Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isAlwaysOnTop()),
      click: (menuItem) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.setAlwaysOnTop(menuItem.checked, 'floating');
          buildAppMenu();
          updateTrayMenu();
        }
      },
    },
    { type: 'separator' },
    {
      label: 'Exit NeXus',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  appTray.setContextMenu(trayMenu);
}

function createAppTray() {
  if (appTray && !appTray.isDestroyed()) return;
  if (!fs.existsSync(TRAY_ICON_PATH)) return;
  try {
    const trayImg = nativeImage.createFromPath(TRAY_ICON_PATH);
    appTray = new Tray(trayImg);
    appTray.setToolTip(APP_VERSION_LABEL);
    appTray.on('click', () => focusMainWindow());
    appTray.on('double-click', () => focusMainWindow());
    updateTrayMenu();
  } catch {
    // Ignore tray creation errors in headless environments
  }
}

function buildAppMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Quick Capture',
          click: () => openQuickCaptureWindow(),
        },
        {
          label: 'Always on Top (Main Window)',
          type: 'checkbox',
          checked: mainWindow ? mainWindow.isAlwaysOnTop() : false,
          click: (menuItem) => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.setAlwaysOnTop(menuItem.checked, 'floating');
              updateTrayMenu();
            }
          },
        },
        { type: 'separator' },
        {
          label: 'Exit NeXus',
          click: () => {
            isQuitting = true;
            app.quit();
          },
        },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createMainWindow(startHidden = false) {
  const storedBounds = loadSavedMainBounds();
  const initialRect = storedBounds
    ? clampRectToVisibleDisplays(storedBounds, 420, 460)
    : { width: 1180, height: 780 };

  const win = new BrowserWindow({
    width: initialRect.width,
    height: initialRect.height,
    x: typeof initialRect.x === 'number' ? initialRect.x : undefined,
    y: typeof initialRect.y === 'number' ? initialRect.y : undefined,
    minWidth: 420,
    minHeight: 460,
    title: 'NeXus',
    backgroundColor: '#090B12',
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  attachWindowSecurity(win);

  let boundsSaveTimer = null;
  const scheduleBoundsSave = () => {
    if (win.isDestroyed() || win.isMinimized() || win.isMaximized()) return;
    if (boundsSaveTimer) clearTimeout(boundsSaveTimer);
    boundsSaveTimer = setTimeout(() => {
      if (!win.isDestroyed() && !win.isMinimized() && !win.isMaximized()) {
        persistMainBounds(win.getBounds());
      }
    }, 260);
  };

  win.on('moved', scheduleBoundsSave);
  win.on('resized', scheduleBoundsSave);

  win.once('ready-to-show', () => {
    if (!startHidden) {
      win.show();
    }
  });

  win.on('closed', () => {
    if (boundsSaveTimer) clearTimeout(boundsSaveTimer);
    mainWindow = null;
    isQuitting = true;
    for (const [, stickyWin] of stickyWindows) {
      if (!stickyWin.isDestroyed()) stickyWin.close();
    }
    stickyWindows.clear();
    if (quickCaptureWindow && !quickCaptureWindow.isDestroyed()) {
      quickCaptureWindow.close();
      quickCaptureWindow = null;
    }
  });

  mainWindow = win;
  buildAppMenu();
  updateTrayMenu();
  void loadAppUrl(win);
  return win;
}

function openStickyNoteWindow(payload) {
  if (!payload || typeof payload !== 'object') return false;
  const noteId = payload.noteId;
  if (typeof noteId !== 'string' || !noteId.trim() || noteId.length > 120) {
    return false;
  }
  const cleanId = noteId.trim();
  const existing = stickyWindows.get(cleanId);
  if (existing && !existing.isDestroyed()) {
    if (existing.isMinimized()) existing.restore();
    existing.show();
    existing.focus();
    if (typeof payload.pageIndex === 'number') {
      existing.webContents.send('nexus:sticky-set-page', {
        noteId: cleanId,
        pageIndex: Math.max(0, Math.floor(payload.pageIndex)),
      });
    }
    return true;
  }

  const clamped = clampRectToVisibleDisplays(
    {
      x: payload.x,
      y: payload.y,
      width: payload.width || 380,
      height: payload.height || 420,
    },
    240,
    180,
    stickyWindows.size
  );

  const alwaysOnTop = payload.alwaysOnTop !== false;
  const opacity =
    typeof payload.opacity === 'number' && Number.isFinite(payload.opacity)
      ? Math.max(0.45, Math.min(1, payload.opacity))
      : 1;
  const bgHex = sanitizeBackgroundHex(payload.backgroundColor, '#FFF8D6');
  const pageIndex =
    typeof payload.pageIndex === 'number' && payload.pageIndex >= 0
      ? Math.floor(payload.pageIndex)
      : 0;

  const win = new BrowserWindow({
    x: clamped.x,
    y: clamped.y,
    width: clamped.width,
    height: clamped.height,
    minWidth: 240,
    minHeight: 180,
    title:
      typeof payload.title === 'string' && payload.title.trim()
        ? `${payload.title.trim()} — NeXus`
        : 'NeXus Sticky Note',
    backgroundColor: bgHex,
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    frame: false,
    hasShadow: true,
    roundedCorners: true,
    resizable: true,
    minimizable: true,
    maximizable: false,
    alwaysOnTop,
    skipTaskbar: false,
    show: false,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (alwaysOnTop) {
    win.setAlwaysOnTop(true, 'floating');
  }
  win.setOpacity(opacity);
  attachWindowSecurity(win);

  let boundsTimer = null;
  const emitBounds = () => {
    if (win.isDestroyed() || win.isMinimized()) return;
    if (boundsTimer) clearTimeout(boundsTimer);
    boundsTimer = setTimeout(() => {
      if (win.isDestroyed() || win.isMinimized()) return;
      const b = win.getBounds();
      const eventPayload = {
        noteId: cleanId,
        x: b.x,
        y: b.y,
        width: b.width,
        height: b.height,
      };
      notifyAllRenderers('nexus:sticky-bounds-changed', eventPayload);
    }, 200);
  };

  win.on('moved', emitBounds);
  win.on('resized', emitBounds);

  win.on('minimize', () => {
    notifyAllRenderers('nexus:sticky-state-changed', { noteId: cleanId, minimized: true });
  });

  win.on('restore', () => {
    notifyAllRenderers('nexus:sticky-state-changed', { noteId: cleanId, minimized: false });
  });

  win.once('ready-to-show', () => {
    if (payload.minimized) {
      win.showInactive();
      win.minimize();
    } else {
      win.show();
    }
  });

  win.on('closed', () => {
    if (boundsTimer) clearTimeout(boundsTimer);
    stickyWindows.delete(cleanId);
    if (!isQuitting) {
      notifyAllRenderers('nexus:sticky-window-closed', { noteId: cleanId });
    }
  });

  stickyWindows.set(cleanId, win);
  const hash = `stickyNoteId=${encodeURIComponent(cleanId)}&page=${pageIndex}`;
  void loadAppUrl(win, hash);
  return true;
}

function positionQuickCaptureOnActiveDisplay(win) {
  const cursorPoint = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursorPoint) || screen.getPrimaryDisplay();
  const wa = display.workArea;
  const [w, h] = win.getSize();
  const x = Math.round(wa.x + (wa.width - w) / 2);
  const y = Math.round(wa.y + Math.max(48, (wa.height - h) / 3));
  win.setPosition(x, y);
}

function openQuickCaptureWindow() {
  if (quickCaptureWindow && !quickCaptureWindow.isDestroyed()) {
    positionQuickCaptureOnActiveDisplay(quickCaptureWindow);
    quickCaptureWindow.show();
    quickCaptureWindow.focus();
    quickCaptureWindow.webContents.send('nexus:quick-capture-opened', { timestamp: Date.now() });
    return true;
  }

  const cursorPoint = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursorPoint) || screen.getPrimaryDisplay();
  const wa = display.workArea;
  const width = 540;
  const height = 410;
  const x = Math.round(wa.x + (wa.width - width) / 2);
  const y = Math.round(wa.y + Math.max(48, (wa.height - height) / 3));

  const win = new BrowserWindow({
    x,
    y,
    width,
    height,
    minWidth: 420,
    minHeight: 320,
    title: 'Quick Capture — NeXus',
    backgroundColor: '#111827',
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    frame: false,
    hasShadow: true,
    roundedCorners: true,
    resizable: true,
    minimizable: false,
    maximizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.setAlwaysOnTop(true, 'floating');
  attachWindowSecurity(win);

  win.once('ready-to-show', () => {
    win.show();
    win.focus();
    win.webContents.send('nexus:quick-capture-opened', { timestamp: Date.now() });
  });

  win.on('closed', () => {
    quickCaptureWindow = null;
  });

  quickCaptureWindow = win;
  void loadAppUrl(win, 'quickCapture=1');
  return true;
}

function hideQuickCaptureWindow() {
  if (!quickCaptureWindow || quickCaptureWindow.isDestroyed()) return;
  // Hiding without focusing mainWindow returns OS focus cleanly to the previously active Windows app
  if (process.platform === 'darwin') {
    quickCaptureWindow.hide();
    app.hide();
  } else {
    quickCaptureWindow.blur();
    quickCaptureWindow.hide();
  }
}

function handleGlobalShortcutTriggered(shortcutId) {
  if (shortcutId === 'globalQuickCapture') {
    openQuickCaptureWindow();
    return;
  }
  if (shortcutId === 'focusMainWindow') {
    focusMainWindow();
  }
}

function unregisterAllManagedGlobalShortcuts() {
  for (const [, accel] of registeredGlobalAccelerators) {
    try {
      globalShortcut.unregister(accel);
    } catch {
      // ignore
    }
  }
  registeredGlobalAccelerators.clear();
}

function syncGlobalShortcuts(entries) {
  unregisterAllManagedGlobalShortcuts();
  if (!Array.isArray(entries)) return [];

  const results = [];
  for (const entry of entries) {
    if (!entry || typeof entry.id !== 'string' || typeof entry.accelerator !== 'string') {
      continue;
    }
    const id = entry.id.trim();
    const accelerator = entry.accelerator.trim();
    if (!id || !accelerator) continue;

    try {
      const ok = globalShortcut.register(accelerator, () => handleGlobalShortcutTriggered(id));
      if (ok) {
        registeredGlobalAccelerators.set(id, accelerator);
        results.push({ id, accelerator, registered: true });
      } else {
        results.push({
          id,
          accelerator,
          registered: false,
          error: `Windows could not register ${accelerator}. Another application or Windows shortcut may already be using it.`,
        });
      }
    } catch (err) {
      results.push({
        id,
        accelerator,
        registered: false,
        error:
          err && err.message
            ? `Invalid or unsupported global shortcut (${accelerator}): ${err.message}`
            : `Windows rejected global shortcut ${accelerator}.`,
      });
    }
  }
  return results;
}

function testGlobalShortcutRegistration(accelerator, currentId) {
  if (typeof accelerator !== 'string' || !accelerator.trim()) {
    return { ok: false, error: 'Shortcut combination cannot be empty.' };
  }
  const cleanAccel = accelerator.trim();
  const existingForSameId = currentId ? registeredGlobalAccelerators.get(currentId) : null;
  if (existingForSameId && existingForSameId.toLowerCase() === cleanAccel.toLowerCase()) {
    return { ok: true };
  }

  try {
    const ok = globalShortcut.register(cleanAccel, () => {});
    if (ok) {
      globalShortcut.unregister(cleanAccel);
      return { ok: true };
    }
    return {
      ok: false,
      error: `Windows rejected "${cleanAccel}" because it is already in use by Windows or another app.`,
    };
  } catch {
    return {
      ok: false,
      error: `"${cleanAccel}" is not a valid Windows global hotkey.`,
    };
  }
}

function probeLocalOllamaStatus() {
  return new Promise((resolve) => {
    const req = http.get(
      {
        hostname: '127.0.0.1',
        port: 11434,
        path: '/api/tags',
        timeout: 1500,
      },
      (res) => {
        let body = '';
        res.on('data', (chunk) => {
          body += chunk;
          if (body.length > 65536) req.destroy();
        });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(body);
            const models = Array.isArray(parsed?.models)
              ? parsed.models.map((m) => String(m?.name || '')).filter(Boolean)
              : [];
            const qwenModels = models.filter((m) => m.toLowerCase().includes('qwen'));
            resolve({
              connected: res.statusCode === 200,
              models,
              qwenModels,
              message:
                qwenModels.length > 0
                  ? `Ollama connected · Qwen ready (${qwenModels[0]})`
                  : models.length > 0
                    ? `Ollama connected · ${models.length} local model${models.length === 1 ? '' : 's'} available`
                    : 'Ollama connected on 127.0.0.1:11434 (no local models installed yet)',
            });
          } catch {
            resolve({
              connected: res.statusCode === 200,
              models: [],
              qwenModels: [],
              message: 'Ollama responded on 127.0.0.1:11434.',
            });
          }
        });
      }
    );

    req.on('timeout', () => {
      req.destroy();
      resolve({
        connected: false,
        models: [],
        qwenModels: [],
        message: 'Local Qwen/Ollama server not detected on 127.0.0.1:11434.',
      });
    });

    req.on('error', () => {
      resolve({
        connected: false,
        models: [],
        qwenModels: [],
        message: 'Local Qwen/Ollama server not detected on 127.0.0.1:11434.',
      });
    });
  });
}

// === IPC Handlers ===
ipcMain.handle('nexus:set-main-always-on-top', (_event, flag) => {
  const onTop = Boolean(flag);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setAlwaysOnTop(onTop, 'floating');
    buildAppMenu();
    updateTrayMenu();
  }
  return onTop;
});

ipcMain.handle('nexus:get-main-always-on-top', () => {
  return Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isAlwaysOnTop());
});

ipcMain.handle('nexus:focus-main-window', () => {
  focusMainWindow();
  return true;
});

ipcMain.handle('nexus:open-sticky-window', (_event, payload) => {
  return openStickyNoteWindow(payload);
});

ipcMain.handle('nexus:close-sticky-window', (_event, noteId) => {
  if (typeof noteId !== 'string') return;
  const win = stickyWindows.get(noteId.trim());
  if (win && !win.isDestroyed()) {
    win.close();
  }
  stickyWindows.delete(noteId.trim());
});

ipcMain.handle('nexus:close-all-sticky-windows', () => {
  for (const [, win] of stickyWindows) {
    if (!win.isDestroyed()) win.close();
  }
  stickyWindows.clear();
});

ipcMain.handle('nexus:get-open-sticky-ids', () => {
  return Array.from(stickyWindows.keys());
});

ipcMain.handle('nexus:set-current-always-on-top', (event, flag) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const onTop = Boolean(flag);
  if (win && !win.isDestroyed()) {
    win.setAlwaysOnTop(onTop, 'floating');
    return win.isAlwaysOnTop();
  }
  return false;
});

ipcMain.handle('nexus:set-current-opacity', (event, opacity) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const clamped = Math.max(0.45, Math.min(1, Number(opacity) || 1));
  if (win && !win.isDestroyed()) {
    win.setOpacity(clamped);
    return clamped;
  }
  return 1;
});

ipcMain.handle('nexus:get-current-bounds', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win.isDestroyed()) return null;
  return win.getBounds();
});

ipcMain.handle('nexus:set-current-bounds', (event, bounds) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win.isDestroyed() || !bounds || typeof bounds !== 'object') return null;
  const current = win.getBounds();
  const next = {
    x: typeof bounds.x === 'number' && Number.isFinite(bounds.x) ? Math.round(bounds.x) : current.x,
    y: typeof bounds.y === 'number' && Number.isFinite(bounds.y) ? Math.round(bounds.y) : current.y,
    width: Math.max(
      240,
      typeof bounds.width === 'number' && Number.isFinite(bounds.width)
        ? Math.round(bounds.width)
        : current.width
    ),
    height: Math.max(
      180,
      typeof bounds.height === 'number' && Number.isFinite(bounds.height)
        ? Math.round(bounds.height)
        : current.height
    ),
  };
  win.setBounds(next);
  return win.getBounds();
});

ipcMain.handle('nexus:move-current-window-by', (event, delta) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win.isDestroyed() || !delta || typeof delta !== 'object') return null;
  const dx = Math.round(Number(delta.dx) || 0);
  const dy = Math.round(Number(delta.dy) || 0);
  const current = win.getBounds();
  win.setPosition(current.x + dx, current.y + dy);
  return win.getBounds();
});

ipcMain.handle('nexus:return-to-normal-mode', (event, payload) => {
  const callerWin = BrowserWindow.fromWebContents(event.sender);
  const noteId = payload && typeof payload.noteId === 'string' ? payload.noteId.trim() : '';
  const pageIndex =
    payload && typeof payload.pageIndex === 'number' && payload.pageIndex >= 0
      ? Math.floor(payload.pageIndex)
      : 0;
  const cursorOffset =
    payload && typeof payload.cursorOffset === 'number' && payload.cursorOffset >= 0
      ? Math.floor(payload.cursorOffset)
      : undefined;

  focusMainWindow();
  if (mainWindow && !mainWindow.isDestroyed() && noteId) {
    mainWindow.webContents.send('nexus:focus-note', { noteId, pageIndex, cursorOffset });
  }
  if (callerWin && !callerWin.isDestroyed() && callerWin !== mainWindow) {
    callerWin.close();
  }
  return true;
});

ipcMain.handle('nexus:window-action', (event, action) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win.isDestroyed()) return;
  if (action === 'minimize') win.minimize();
  if (action === 'close') {
    if (win === quickCaptureWindow) {
      hideQuickCaptureWindow();
    } else {
      win.close();
    }
  }
});

ipcMain.handle('nexus:open-quick-capture', () => {
  return openQuickCaptureWindow();
});

ipcMain.handle('nexus:close-quick-capture', () => {
  hideQuickCaptureWindow();
  return true;
});

ipcMain.handle('nexus:broadcast-notes-updated', (event, payload) => {
  notifyAllRenderers('nexus:notes-updated', payload || {}, event.sender.id);
  return true;
});

ipcMain.handle('nexus:sync-global-shortcuts', (_event, entries) => {
  return syncGlobalShortcuts(entries);
});

ipcMain.handle('nexus:test-global-shortcut', (_event, payload) => {
  return testGlobalShortcutRegistration(payload?.accelerator, payload?.currentId);
});

ipcMain.handle('nexus:check-ollama-status', async () => {
  return probeLocalOllamaStatus();
});

// === Native Local Device Biometric Authentication (Windows Hello & macOS Touch ID) ===
// Never stores biometric data; verification is delegated entirely to the OS.
const WIN_HELLO_AWAIT_PRELUDE = [
  'Add-Type -AssemblyName System.Runtime.WindowsRuntime',
  '$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {',
  "  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'",
  '})[0]',
  'function Await-WinRT($winRtTask, $resultType) {',
  '  $asTask = $asTaskGeneric.MakeGenericMethod($resultType)',
  '  $netTask = $asTask.Invoke($null, @($winRtTask))',
  '  $netTask.Wait(-1) | Out-Null',
  '  $netTask.Result',
  '}',
  '[Windows.Security.Credentials.UI.UserConsentVerifier,Windows.Security.Credentials.UI,ContentType=WindowsRuntime] | Out-Null',
].join('\n');

const WIN_HELLO_CHECK_SCRIPT = [
  WIN_HELLO_AWAIT_PRELUDE,
  '[Windows.Security.Credentials.UI.UserConsentVerifierAvailability,Windows.Security.Credentials.UI,ContentType=WindowsRuntime] | Out-Null',
  '$avail = Await-WinRT ([Windows.Security.Credentials.UI.UserConsentVerifier]::CheckAvailabilityAsync()) ([Windows.Security.Credentials.UI.UserConsentVerifierAvailability])',
  'Write-Output $avail.ToString()',
].join('\n');

const WIN_HELLO_VERIFY_SCRIPT = [
  WIN_HELLO_AWAIT_PRELUDE,
  '[Windows.Security.Credentials.UI.UserConsentVerificationResult,Windows.Security.Credentials.UI,ContentType=WindowsRuntime] | Out-Null',
  '$reason = $env:NEXUS_BIO_REASON',
  "if ([string]::IsNullOrWhiteSpace($reason)) { $reason = 'Unlock NeXus' }",
  '$res = Await-WinRT ([Windows.Security.Credentials.UI.UserConsentVerifier]::RequestVerificationAsync($reason)) ([Windows.Security.Credentials.UI.UserConsentVerificationResult])',
  'Write-Output $res.ToString()',
].join('\n');

function sanitizeBiometricReason(rawReason) {
  if (typeof rawReason !== 'string') return 'Unlock NeXus';
  const cleaned = rawReason.replace(/[\r\n\0]+/g, ' ').trim().slice(0, 140);
  return cleaned || 'Unlock NeXus';
}

function runWindowsHelloScript(script, extraEnv = {}, timeoutMs = 65000) {
  return new Promise((resolve, reject) => {
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      {
        windowsHide: true,
        timeout: timeoutMs,
        maxBuffer: 1024 * 64,
        env: { ...process.env, ...extraEnv },
      },
      (err, stdout, stderr) => {
        if (err) {
          reject(new Error(stderr ? stderr.trim() : err.message));
          return;
        }
        const lines = String(stdout || '')
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        resolve(lines[lines.length - 1] || '');
      }
    );
  });
}

async function getNativeDesktopBiometricStatus() {
  if (process.platform === 'win32') {
    try {
      const result = await runWindowsHelloScript(WIN_HELLO_CHECK_SCRIPT, {}, 12000);
      if (result === 'Available') {
        return {
          supported: true,
          available: true,
          status: 'available',
          provider: 'windows-hello',
          label: 'Windows Hello',
          message: 'Windows Hello (Fingerprint, Face Recognition, or PIN) is ready on this device.',
        };
      }
      if (result === 'NotConfiguredForUser') {
        return {
          supported: true,
          available: false,
          status: 'not_configured',
          provider: 'windows-hello',
          label: 'Windows Hello',
          message:
            'Windows Hello is not set up for your Windows account yet. Configure a Fingerprint, Face, or PIN in Windows Settings > Accounts > Sign-in options.',
        };
      }
      if (result === 'DisabledByPolicy') {
        return {
          supported: true,
          available: false,
          status: 'disabled_by_policy',
          provider: 'windows-hello',
          label: 'Windows Hello',
          message: 'Windows Hello is disabled by system policy on this computer.',
        };
      }
      if (result === 'DeviceBusy') {
        return {
          supported: true,
          available: false,
          status: 'device_busy',
          provider: 'windows-hello',
          label: 'Windows Hello',
          message: 'Your biometric sensor is currently busy. Try again in a moment.',
        };
      }
      return {
        supported: true,
        available: false,
        status: 'not_available',
        provider: 'windows-hello',
        label: 'Windows Hello',
        message:
          'No Windows Hello biometric sensor or PIN sign-in method was detected on this PC.',
      };
    } catch {
      return {
        supported: true,
        available: false,
        status: 'error',
        provider: 'windows-hello',
        label: 'Windows Hello',
        message:
          'Could not query Windows Hello availability. Verify Windows Hello is configured in Windows Settings > Accounts > Sign-in options.',
      };
    }
  }

  if (process.platform === 'darwin') {
    const canTouchId =
      typeof systemPreferences.canPromptTouchID === 'function' &&
      systemPreferences.canPromptTouchID();
    return {
      supported: true,
      available: canTouchId,
      status: canTouchId ? 'available' : 'not_available',
      provider: 'macos-touch-id',
      label: 'Touch ID',
      message: canTouchId
        ? 'Touch ID is available on this Mac.'
        : 'Touch ID is not available or not configured on this Mac.',
    };
  }

  return {
    supported: false,
    available: false,
    status: 'unsupported_os',
    provider: 'none',
    label: 'Unavailable',
    message: 'Native biometric unlock is not supported on this operating system.',
  };
}

async function promptNativeDesktopBiometric(rawReason) {
  const reason = sanitizeBiometricReason(rawReason);

  if (process.platform === 'win32') {
    try {
      const result = await runWindowsHelloScript(
        WIN_HELLO_VERIFY_SCRIPT,
        { NEXUS_BIO_REASON: reason },
        65000
      );
      if (result === 'Verified') {
        return { ok: true, status: 'verified' };
      }
      if (result === 'Canceled') {
        return {
          ok: false,
          cancelled: true,
          status: 'cancelled',
          error: 'Windows Hello authentication was cancelled.',
        };
      }
      if (result === 'RetriesExhausted') {
        return {
          ok: false,
          lockedOut: true,
          status: 'retries_exhausted',
          error:
            'Too many failed Windows Hello attempts. Try again shortly or use your recovery PIN.',
        };
      }
      if (result === 'NotConfiguredForUser') {
        return {
          ok: false,
          status: 'not_configured',
          error:
            'Windows Hello is not configured for your Windows account. Set up Fingerprint, Face, or Windows Hello PIN in Windows Settings.',
        };
      }
      if (result === 'DisabledByPolicy') {
        return {
          ok: false,
          status: 'disabled_by_policy',
          error: 'Windows Hello is disabled by system policy.',
        };
      }
      if (result === 'DeviceBusy') {
        return {
          ok: false,
          status: 'device_busy',
          error: 'The biometric device is currently busy. Please try again.',
        };
      }
      return {
        ok: false,
        status: 'failed',
        error: 'Windows Hello verification did not succeed. NeXus remains locked.',
      };
    } catch {
      return {
        ok: false,
        status: 'error',
        error: 'Could not open the Windows Hello prompt. NeXus remains locked.',
      };
    }
  }

  if (process.platform === 'darwin') {
    if (
      typeof systemPreferences.canPromptTouchID !== 'function' ||
      !systemPreferences.canPromptTouchID()
    ) {
      return {
        ok: false,
        status: 'not_available',
        error: 'Touch ID is not available on this Mac.',
      };
    }
    try {
      await systemPreferences.promptTouchID(reason);
      return { ok: true, status: 'verified' };
    } catch (err) {
      const msg = err && err.message ? String(err.message) : '';
      const cancelled = msg.toLowerCase().includes('cancel');
      return {
        ok: false,
        cancelled,
        status: cancelled ? 'cancelled' : 'failed',
        error: cancelled
          ? 'Touch ID authentication was cancelled.'
          : 'Touch ID verification failed. NeXus remains locked.',
      };
    }
  }

  return {
    ok: false,
    status: 'unsupported_os',
    error: 'Native biometric authentication is not supported on this platform.',
  };
}

ipcMain.handle('nexus:biometric-status', async () => {
  return getNativeDesktopBiometricStatus();
});

ipcMain.handle('nexus:biometric-authenticate', async (_event, reason) => {
  return promptNativeDesktopBiometric(reason);
});

// Single-instance lock so portable .exe and --quick-capture communicate with the existing process
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, commandLine) => {
    if (Array.isArray(commandLine) && commandLine.includes('--quick-capture')) {
      openQuickCaptureWindow();
      return;
    }
    focusMainWindow();
  });

  app.whenReady().then(() => {
    createAppTray();
    const launchedForQuickCapture = process.argv.includes('--quick-capture');
    createMainWindow(launchedForQuickCapture);
    if (launchedForQuickCapture) {
      openQuickCaptureWindow();
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  });

  app.on('before-quit', () => {
    isQuitting = true;
    unregisterAllManagedGlobalShortcuts();
    if (appTray && !appTray.isDestroyed()) {
      appTray.destroy();
      appTray = null;
    }
  });

  app.on('will-quit', () => {
    unregisterAllManagedGlobalShortcuts();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
