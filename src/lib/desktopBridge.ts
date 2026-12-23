import type { GlobalShortcutRegistrationResult } from './shortcuts';

export interface DesktopBiometricStatus {
  supported: boolean;
  available: boolean;
  status: string;
  provider: 'windows-hello' | 'macos-touch-id' | 'none';
  label: string;
  message: string;
}

export interface DesktopBiometricAuthResult {
  ok: boolean;
  cancelled?: boolean;
  lockedOut?: boolean;
  status: string;
  error?: string;
}

export interface DesktopWindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OpenStickyWindowPayload {
  noteId: string;
  title: string;
  backgroundColor?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  alwaysOnTop?: boolean;
  opacity?: number;
  pageIndex?: number;
  minimized?: boolean;
}

export interface OllamaStatusResult {
  connected: boolean;
  models: string[];
  qwenModels: string[];
  message: string;
}

export interface NeXusDesktopBridge {
  isElectron: boolean;
  platform: string;
  setMainAlwaysOnTop: (flag: boolean) => Promise<boolean>;
  getMainAlwaysOnTop: () => Promise<boolean>;
  focusMainWindow: () => Promise<boolean>;
  openStickyWindow: (payload: OpenStickyWindowPayload) => Promise<boolean>;
  closeStickyWindow: (noteId: string) => Promise<void>;
  closeAllStickyWindows: () => Promise<void>;
  getOpenStickyIds: () => Promise<string[]>;
  setCurrentAlwaysOnTop: (flag: boolean) => Promise<boolean>;
  setCurrentOpacity: (opacity: number) => Promise<number>;
  getCurrentBounds: () => Promise<DesktopWindowBounds | null>;
  setCurrentBounds: (bounds: Partial<DesktopWindowBounds>) => Promise<DesktopWindowBounds | null>;
  moveCurrentWindowBy: (delta: { dx: number; dy: number }) => Promise<DesktopWindowBounds | null>;
  returnToNormalMode: (payload: {
    noteId: string;
    pageIndex: number;
    cursorOffset?: number;
  }) => Promise<boolean>;
  windowAction: (action: 'minimize' | 'close') => Promise<void>;
  openQuickCapture: () => Promise<boolean>;
  closeQuickCapture: () => Promise<boolean>;
  broadcastNotesUpdated: (payload?: { noteId?: string; source?: string }) => Promise<boolean>;
  syncGlobalShortcuts: (
    entries: Array<{ id: string; accelerator: string }>
  ) => Promise<GlobalShortcutRegistrationResult[]>;
  testGlobalShortcut: (payload: {
    accelerator: string;
    currentId?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  checkOllamaStatus: () => Promise<OllamaStatusResult>;
  getBiometricStatus: () => Promise<DesktopBiometricStatus>;
  authenticateBiometric: (reason?: string) => Promise<DesktopBiometricAuthResult>;
  onFocusNote: (
    cb: (payload: { noteId: string; pageIndex: number; cursorOffset?: number }) => void
  ) => () => void;
  onStickyBoundsChanged: (
    cb: (payload: { noteId: string; x: number; y: number; width: number; height: number }) => void
  ) => () => void;
  onStickyStateChanged: (
    cb: (payload: { noteId: string; minimized: boolean }) => void
  ) => () => void;
  onStickyWindowClosed: (cb: (payload: { noteId: string }) => void) => () => void;
  onStickySetPage: (cb: (payload: { noteId: string; pageIndex: number }) => void) => () => void;
  onNotesUpdated: (cb: (payload: { noteId?: string; source?: string }) => void) => () => void;
  onQuickCaptureOpened: (cb: (payload: { timestamp: number }) => void) => () => void;
}

declare global {
  interface Window {
    nexusDesktop?: NeXusDesktopBridge;
  }
}

export function getDesktopBridge(): NeXusDesktopBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = window.nexusDesktop;
  return bridge && bridge.isElectron ? bridge : null;
}

export function isElectronDesktop(): boolean {
  return getDesktopBridge() !== null;
}

export function getPopoutStickyNoteIdFromHash(): string | null {
  if (typeof window === 'undefined') return null;
  const rawHash = window.location.hash.replace(/^#/, '');
  if (!rawHash) return null;
  const params = new URLSearchParams(rawHash);
  const id = params.get('stickyNoteId');
  return id && id.trim() ? id.trim() : null;
}

export function getPopoutInitialPageFromHash(): number {
  if (typeof window === 'undefined') return 0;
  const rawHash = window.location.hash.replace(/^#/, '');
  if (!rawHash) return 0;
  const params = new URLSearchParams(rawHash);
  const raw = Number(params.get('page'));
  return Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : 0;
}

export function isQuickCaptureWindowHash(): boolean {
  if (typeof window === 'undefined') return false;
  const rawHash = window.location.hash.replace(/^#/, '');
  if (!rawHash) return false;
  const params = new URLSearchParams(rawHash);
  return params.get('quickCapture') === '1';
}

export async function checkLocalOllamaConnection(): Promise<OllamaStatusResult> {
  const bridge = getDesktopBridge();
  if (bridge && typeof bridge.checkOllamaStatus === 'function') {
    return bridge.checkOllamaStatus();
  }
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1400);
    const res = await fetch('http://127.0.0.1:11434/api/tags', { signal: controller.signal });
    window.clearTimeout(timer);
    if (!res.ok) {
      return {
        connected: false,
        models: [],
        qwenModels: [],
        message: 'Local Qwen/Ollama server not detected on 127.0.0.1:11434.',
      };
    }
    const parsed = await res.json();
    const models = Array.isArray(parsed?.models)
      ? parsed.models.map((m: { name?: string }) => String(m?.name || '')).filter(Boolean)
      : [];
    const qwenModels = models.filter((m: string) => m.toLowerCase().includes('qwen'));
    return {
      connected: true,
      models,
      qwenModels,
      message:
        qwenModels.length > 0
          ? `Ollama connected · Qwen ready (${qwenModels[0]})`
          : models.length > 0
            ? `Ollama connected · ${models.length} local models available`
            : 'Ollama connected on 127.0.0.1:11434.',
    };
  } catch {
    return {
      connected: false,
      models: [],
      qwenModels: [],
      message: 'Local Qwen/Ollama server not detected on 127.0.0.1:11434.',
    };
  }
}
