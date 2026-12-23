const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  if (typeof callback !== 'function') return () => {};
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

contextBridge.exposeInMainWorld('nexusDesktop', {
  isElectron: true,
  platform: process.platform,
  setMainAlwaysOnTop: (flag) => ipcRenderer.invoke('nexus:set-main-always-on-top', Boolean(flag)),
  getMainAlwaysOnTop: () => ipcRenderer.invoke('nexus:get-main-always-on-top'),
  focusMainWindow: () => ipcRenderer.invoke('nexus:focus-main-window'),
  openStickyWindow: (payload) => ipcRenderer.invoke('nexus:open-sticky-window', payload),
  closeStickyWindow: (noteId) => ipcRenderer.invoke('nexus:close-sticky-window', noteId),
  closeAllStickyWindows: () => ipcRenderer.invoke('nexus:close-all-sticky-windows'),
  getOpenStickyIds: () => ipcRenderer.invoke('nexus:get-open-sticky-ids'),
  setCurrentAlwaysOnTop: (flag) =>
    ipcRenderer.invoke('nexus:set-current-always-on-top', Boolean(flag)),
  setCurrentOpacity: (opacity) => ipcRenderer.invoke('nexus:set-current-opacity', Number(opacity)),
  getCurrentBounds: () => ipcRenderer.invoke('nexus:get-current-bounds'),
  setCurrentBounds: (bounds) => ipcRenderer.invoke('nexus:set-current-bounds', bounds),
  moveCurrentWindowBy: (delta) => ipcRenderer.invoke('nexus:move-current-window-by', delta),
  returnToNormalMode: (payload) => ipcRenderer.invoke('nexus:return-to-normal-mode', payload),
  windowAction: (action) => ipcRenderer.invoke('nexus:window-action', action),
  openQuickCapture: () => ipcRenderer.invoke('nexus:open-quick-capture'),
  closeQuickCapture: () => ipcRenderer.invoke('nexus:close-quick-capture'),
  broadcastNotesUpdated: (payload) => ipcRenderer.invoke('nexus:broadcast-notes-updated', payload),
  syncGlobalShortcuts: (entries) => ipcRenderer.invoke('nexus:sync-global-shortcuts', entries),
  testGlobalShortcut: (payload) => ipcRenderer.invoke('nexus:test-global-shortcut', payload),
  checkOllamaStatus: () => ipcRenderer.invoke('nexus:check-ollama-status'),
  getBiometricStatus: () => ipcRenderer.invoke('nexus:biometric-status'),
  authenticateBiometric: (reason) => ipcRenderer.invoke('nexus:biometric-authenticate', reason),
  onFocusNote: (cb) => subscribe('nexus:focus-note', cb),
  onStickyBoundsChanged: (cb) => subscribe('nexus:sticky-bounds-changed', cb),
  onStickyStateChanged: (cb) => subscribe('nexus:sticky-state-changed', cb),
  onStickyWindowClosed: (cb) => subscribe('nexus:sticky-window-closed', cb),
  onStickySetPage: (cb) => subscribe('nexus:sticky-set-page', cb),
  onNotesUpdated: (cb) => subscribe('nexus:notes-updated', cb),
  onQuickCaptureOpened: (cb) => subscribe('nexus:quick-capture-opened', cb),
});
