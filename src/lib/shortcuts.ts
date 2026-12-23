import type { ShortcutOverride, UserSettings } from '../types/notes';

export type ShortcutScope = 'app' | 'global';

export type ShortcutCategory =
  | 'Note & Window Controls'
  | 'Page Navigation'
  | 'AI Controls'
  | 'Application Controls'
  | 'Navigation'
  | 'Quick Capture';

export type ShortcutId =
  | 'newNote'
  | 'toggleStickyMode'
  | 'togglePinSticky'
  | 'focusMainWindow'
  | 'toggleFocusMode'
  | 'closeStickyWindow'
  | 'nextPage'
  | 'prevPage'
  | 'firstPage'
  | 'lastPage'
  | 'addPage'
  | 'aiInsertTrigger'
  | 'aiExecuteCommand'
  | 'aiConnectionStatus'
  | 'openSettings'
  | 'openHelp'
  | 'toggleSidebar'
  | 'openThemeEditor'
  | 'navigateBack'
  | 'globalQuickCapture';

export interface ShortcutDefinition {
  id: ShortcutId;
  label: string;
  description: string;
  category: ShortcutCategory;
  scope: ShortcutScope;
  defaultCombo: string;
  /** If true, never fires while focus is inside a text-editing control */
  suppressInTextEditors?: boolean;
}

export interface ResolvedShortcut extends ShortcutDefinition {
  combo: string;
  enabled: boolean;
  isCustomized: boolean;
}

export interface GlobalShortcutRegistrationResult {
  id: string;
  accelerator: string;
  registered: boolean;
  error?: string;
}

export interface ShortcutConflictCheck {
  ok: boolean;
  duplicateWith?: ResolvedShortcut;
  protectedEditorConflict?: string;
  windowsWarning?: string;
  validationError?: string;
}

export const DEFAULT_SHORTCUTS: ShortcutDefinition[] = [
  // Note & Window Controls
  {
    id: 'newNote',
    label: 'New Note',
    description: 'Create a new note.',
    category: 'Note & Window Controls',
    scope: 'app',
    defaultCombo: 'Ctrl+Alt+N',
  },
  {
    id: 'toggleStickyMode',
    label: 'Toggle Sticky Mode',
    description: 'Toggle Sticky Mode 2.0 for the current note (or return to Normal Mode).',
    category: 'Note & Window Controls',
    scope: 'app',
    defaultCombo: 'Ctrl+Alt+S',
  },
  {
    id: 'togglePinSticky',
    label: 'Pin / Unpin Sticky Note',
    description: 'Pin or unpin the current sticky note above other windows.',
    category: 'Note & Window Controls',
    scope: 'app',
    defaultCombo: 'Ctrl+Alt+P',
  },
  {
    id: 'focusMainWindow',
    label: 'Focus Main NeXus Window',
    description: 'Open or bring the main NeXus window to the front from any app.',
    category: 'Note & Window Controls',
    scope: 'global',
    defaultCombo: 'Ctrl+Alt+M',
  },
  {
    id: 'toggleFocusMode',
    label: 'Toggle Focus Mode',
    description: 'Toggle distraction-free Focus Mode in the main window.',
    category: 'Note & Window Controls',
    scope: 'app',
    defaultCombo: 'Ctrl+Alt+F',
  },
  {
    id: 'closeStickyWindow',
    label: 'Close Sticky Window',
    description: 'Close the current sticky-note window without deleting the note.',
    category: 'Note & Window Controls',
    scope: 'app',
    defaultCombo: 'Ctrl+Alt+W',
  },

  // Page Navigation
  {
    id: 'nextPage',
    label: 'Next Page',
    description: 'Navigate to the next page in the current note.',
    category: 'Page Navigation',
    scope: 'app',
    defaultCombo: 'Ctrl+Alt+ArrowRight',
  },
  {
    id: 'prevPage',
    label: 'Previous Page',
    description: 'Navigate to the previous page in the current note.',
    category: 'Page Navigation',
    scope: 'app',
    defaultCombo: 'Ctrl+Alt+ArrowLeft',
  },
  {
    id: 'firstPage',
    label: 'First Page',
    description: 'Navigate to the first page in the current note.',
    category: 'Page Navigation',
    scope: 'app',
    defaultCombo: 'Ctrl+Alt+ArrowUp',
  },
  {
    id: 'lastPage',
    label: 'Last Page',
    description: 'Navigate to the last page in the current note.',
    category: 'Page Navigation',
    scope: 'app',
    defaultCombo: 'Ctrl+Alt+ArrowDown',
  },
  {
    id: 'addPage',
    label: 'Add New Page',
    description: 'Add a new page to the current note.',
    category: 'Page Navigation',
    scope: 'app',
    defaultCombo: 'Ctrl+Alt+A',
  },

  // AI Controls
  {
    id: 'aiInsertTrigger',
    label: 'Insert Slash-Command Trigger',
    description: 'Insert the "/" slash-command trigger at the editor cursor.',
    category: 'AI Controls',
    scope: 'app',
    defaultCombo: 'Ctrl+Alt+Q',
  },
  {
    id: 'aiExecuteCommand',
    label: 'Execute Slash Command',
    description: 'Execute the current valid slash command.',
    category: 'AI Controls',
    scope: 'app',
    defaultCombo: 'Ctrl+Alt+Enter',
  },
  {
    id: 'aiConnectionStatus',
    label: 'Local Qwen/Ollama Status',
    description: 'Display local Qwen/Ollama connection status.',
    category: 'AI Controls',
    scope: 'app',
    defaultCombo: 'Ctrl+Alt+L',
  },

  // Application Controls
  {
    id: 'openSettings',
    label: 'Open Settings',
    description: 'Open NeXus Settings & Preferences.',
    category: 'Application Controls',
    scope: 'app',
    defaultCombo: 'Ctrl+Alt+Comma',
  },
  {
    id: 'openHelp',
    label: 'Open Help',
    description: 'Open NeXus Help Center.',
    category: 'Application Controls',
    scope: 'app',
    defaultCombo: 'Ctrl+Alt+H',
  },
  {
    id: 'toggleSidebar',
    label: 'Toggle Sidebar',
    description: 'Show or hide the NeXus notes sidebar.',
    category: 'Application Controls',
    scope: 'app',
    defaultCombo: 'Ctrl+Alt+B',
  },
  {
    id: 'openThemeEditor',
    label: 'Open Theme Editor',
    description: 'Open the NeXus Theme Editor in Settings.',
    category: 'Application Controls',
    scope: 'app',
    defaultCombo: 'Ctrl+Alt+T',
  },

  // Existing Navigation
  {
    id: 'navigateBack',
    label: 'Navigate Back',
    description: 'Navigate backward through NeXus history (inactive while typing text).',
    category: 'Navigation',
    scope: 'app',
    defaultCombo: 'Ctrl+Backspace',
    suppressInTextEditors: true,
  },

  // Global Quick Capture
  {
    id: 'globalQuickCapture',
    label: 'Global Quick Capture',
    description: 'Open the floating Quick Capture window from anywhere in Windows.',
    category: 'Quick Capture',
    scope: 'global',
    defaultCombo: 'Ctrl+Alt+Space',
  },
];

export const PROTECTED_EDITING_COMBOS: Record<string, string> = {
  'Ctrl+C': 'Copy (standard text editing)',
  'Ctrl+V': 'Paste (standard text editing)',
  'Ctrl+X': 'Cut (standard text editing)',
  'Ctrl+Z': 'Undo (standard text editing)',
  'Ctrl+Y': 'Redo (standard text editing)',
  'Ctrl+A': 'Select All (standard text editing)',
};

export const WINDOWS_RESERVED_COMBOS: Record<string, string> = {
  'Alt+F4': 'Closes the active Windows application',
  'Alt+Tab': 'Windows task switcher',
  'Alt+Space': 'Windows system window menu',
  'Ctrl+Alt+Delete': 'Windows security screen',
  'Ctrl+Shift+Escape': 'Windows Task Manager',
  'Ctrl+Escape': 'Windows Start menu',
  'Meta+L': 'Locks Windows session',
  'Meta+D': 'Shows Windows desktop',
  'Meta+E': 'Opens Windows File Explorer',
  'Meta+R': 'Opens Windows Run dialog',
  'Meta+V': 'Opens Windows Clipboard History',
};

const MODIFIER_KEYS = new Set(['Control', 'Ctrl', 'Alt', 'Shift', 'Meta', 'OS', 'Super']);

/** Normalizes a DOM key or token name into our canonical NeXus key token */
export function normalizeKeyToken(rawKey: string, code?: string): string {
  if (rawKey === ' ') return 'Space';
  const key = rawKey.trim();
  if (!key) return '';

  if (code) {
    if (code === 'Space') return 'Space';
    if (code === 'Comma') return 'Comma';
    if (code === 'Period') return 'Period';
    if (code === 'Slash') return 'Slash';
    if (code === 'Backslash') return 'Backslash';
    if (code === 'Semicolon') return 'Semicolon';
    if (code === 'Minus') return 'Minus';
    if (code === 'Equal') return 'Equal';
    if (code.startsWith('Key') && code.length === 4) {
      return code.slice(3).toUpperCase();
    }
    if (code.startsWith('Digit') && code.length === 6) {
      return code.slice(5);
    }
  }

  const lower = key.toLowerCase();
  if (lower === ' ' || lower === 'spacebar' || lower === 'space') return 'Space';
  if (lower === ',' || lower === 'comma') return 'Comma';
  if (lower === '.' || lower === 'period') return 'Period';
  if (lower === 'arrowright' || lower === 'right') return 'ArrowRight';
  if (lower === 'arrowleft' || lower === 'left') return 'ArrowLeft';
  if (lower === 'arrowup' || lower === 'up') return 'ArrowUp';
  if (lower === 'arrowdown' || lower === 'down') return 'ArrowDown';
  if (lower === 'enter' || lower === 'return') return 'Enter';
  if (lower === 'backspace') return 'Backspace';
  if (lower === 'delete' || lower === 'del') return 'Delete';
  if (lower === 'escape' || lower === 'esc') return 'Escape';
  if (lower === 'tab') return 'Tab';
  if (/^f([1-9]|1[0-2])$/i.test(key)) return key.toUpperCase();
  if (key.length === 1) return key.toUpperCase();
  return key;
}

/** Normalizes any combo string (e.g. "alt+ctrl+n" or "Ctrl + Alt + ,") into canonical "Ctrl+Alt+N" */
export function normalizeShortcutCombo(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  const parts = raw
    .split('+')
    .map((p) => (p === ' ' ? 'Space' : p.trim()))
    .filter(Boolean);

  let hasCtrl = false;
  let hasAlt = false;
  let hasShift = false;
  let hasMeta = false;
  let mainKey = '';

  for (const part of parts) {
    const low = part.toLowerCase();
    if (low === 'ctrl' || low === 'control' || low === 'commandorcontrol' || low === 'cmdorctrl') {
      hasCtrl = true;
    } else if (low === 'alt' || low === 'option') {
      hasAlt = true;
    } else if (low === 'shift') {
      hasShift = true;
    } else if (low === 'meta' || low === 'super' || low === 'win' || low === 'cmd' || low === 'command') {
      hasMeta = true;
    } else {
      mainKey = normalizeKeyToken(part);
    }
  }

  if (!mainKey) return '';
  const ordered: string[] = [];
  if (hasCtrl) ordered.push('Ctrl');
  if (hasAlt) ordered.push('Alt');
  if (hasShift) ordered.push('Shift');
  if (hasMeta) ordered.push('Meta');
  ordered.push(mainKey);
  return ordered.join('+');
}

/** Builds a canonical combo string from a DOM KeyboardEvent */
export function keyboardEventToCombo(e: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>): string | null {
  if (MODIFIER_KEYS.has(e.key)) return null;
  const mainKey = normalizeKeyToken(e.key, e.code);
  if (!mainKey || MODIFIER_KEYS.has(mainKey)) return null;

  const parts: string[] = [];
  if (e.ctrlKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  if (e.metaKey) parts.push('Meta');
  parts.push(mainKey);
  return parts.join('+');
}

/** Formats a canonical combo into a friendly human-readable label */
export function formatComboForDisplay(combo: string): string {
  const normalized = normalizeShortcutCombo(combo);
  if (!normalized) return 'Unassigned';
  return normalized
    .split('+')
    .map((token) => {
      switch (token) {
        case 'ArrowRight':
          return 'Right Arrow';
        case 'ArrowLeft':
          return 'Left Arrow';
        case 'ArrowUp':
          return 'Up Arrow';
        case 'ArrowDown':
          return 'Down Arrow';
        case 'Meta':
          return 'Win';
        default:
          return token;
      }
    })
    .join(' + ');
}

/** Converts canonical NeXus combo into an Electron globalShortcut accelerator string */
export function toElectronAccelerator(combo: string): string {
  const normalized = normalizeShortcutCombo(combo);
  if (!normalized) return '';
  return normalized
    .split('+')
    .map((token) => {
      switch (token) {
        case 'Ctrl':
          return 'Control';
        case 'Meta':
          return 'Super';
        case 'ArrowRight':
          return 'Right';
        case 'ArrowLeft':
          return 'Left';
        case 'ArrowUp':
          return 'Up';
        case 'ArrowDown':
          return 'Down';
        case 'Comma':
          return ',';
        case 'Period':
          return '.';
        case 'Slash':
          return '/';
        case 'Backslash':
          return '\\';
        case 'Semicolon':
          return ';';
        case 'Minus':
          return '-';
        case 'Equal':
          return '=';
        case 'Escape':
          return 'Esc';
        default:
          return token;
      }
    })
    .join('+');
}

export function resolveShortcuts(
  overrides: Record<string, ShortcutOverride> | undefined
): ResolvedShortcut[] {
  const map = overrides || {};
  return DEFAULT_SHORTCUTS.map((def) => {
    const ov = map[def.id];
    const combo = ov?.combo ? normalizeShortcutCombo(ov.combo) || def.defaultCombo : def.defaultCombo;
    const enabled = typeof ov?.enabled === 'boolean' ? ov.enabled : true;
    const isCustomized = combo !== def.defaultCombo || enabled !== true;
    return {
      ...def,
      combo,
      enabled,
      isCustomized,
    };
  });
}

export function getResolvedShortcutById(
  id: ShortcutId,
  overrides: Record<string, ShortcutOverride> | undefined
): ResolvedShortcut {
  const all = resolveShortcuts(overrides);
  return all.find((s) => s.id === id) || {
    ...DEFAULT_SHORTCUTS[0],
    combo: DEFAULT_SHORTCUTS[0].defaultCombo,
    enabled: true,
    isCustomized: false,
  };
}

/** Returns true if the focused/target element is an editable text field where typing/editing occurs */
export function isTextEditingTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as HTMLElement;
  if (!el.tagName) return false;
  const tag = el.tagName.toUpperCase();
  if (tag === 'TEXTAREA') return true;
  if (tag === 'INPUT') {
    const inputType = ((el as HTMLInputElement).type || 'text').toLowerCase();
    const nonTextTypes = new Set([
      'button',
      'checkbox',
      'radio',
      'range',
      'submit',
      'reset',
      'file',
      'color',
      'image',
    ]);
    return !nonTextTypes.has(inputType);
  }
  if (el.isContentEditable) return true;
  return false;
}

/** Validates a candidate shortcut assignment against NeXus duplicates, standard editing combos, and Windows conflicts */
export function validateShortcutAssignment(
  targetId: ShortcutId,
  candidateRaw: string,
  allResolved: ResolvedShortcut[]
): ShortcutConflictCheck {
  const combo = normalizeShortcutCombo(candidateRaw);
  if (!combo) {
    return { ok: false, validationError: 'Press a modifier key plus a regular key.' };
  }

  const parts = combo.split('+');
  const mainKey = parts[parts.length - 1];
  const hasModifier = parts.some((p) => p === 'Ctrl' || p === 'Alt' || p === 'Meta');
  const isFunctionKey = /^F([1-9]|1[0-2])$/.test(mainKey);

  if (!hasModifier && !isFunctionKey) {
    return {
      ok: false,
      validationError: 'Include Ctrl, Alt, or a Function key (F1–F12) so normal typing is not blocked.',
    };
  }

  if (PROTECTED_EDITING_COMBOS[combo]) {
    return {
      ok: false,
      protectedEditorConflict: `${formatComboForDisplay(combo)} is reserved for ${PROTECTED_EDITING_COMBOS[combo]}.`,
    };
  }

  const duplicate = allResolved.find((s) => s.id !== targetId && s.combo === combo);
  if (duplicate) {
    return {
      ok: false,
      duplicateWith: duplicate,
    };
  }

  const windowsWarning = WINDOWS_RESERVED_COMBOS[combo];
  return {
    ok: true,
    windowsWarning,
  };
}

/**
 * Matches a KeyboardEvent against enabled NeXus shortcuts while protecting standard editing,
 * shortcut recording mode, and Ctrl+Backspace text-word deletion.
 */
export function matchAppShortcutEvent(
  e: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey' | 'repeat' | 'target'>,
  settings: Pick<UserSettings, 'appShortcutsEnabled' | 'globalShortcutsEnabled' | 'quickCaptureEnabled' | 'shortcutOverrides'>,
  options: {
    isRecordingShortcut?: boolean;
    includeGlobalFallback?: boolean;
  } = {}
): ResolvedShortcut | null {
  if (options.isRecordingShortcut) return null;
  if (e.repeat) return null;

  const combo = keyboardEventToCombo(e);
  if (!combo) return null;

  // Never intercept protected standard editing shortcuts
  if (PROTECTED_EDITING_COMBOS[combo]) return null;

  const editingTarget = isTextEditingTarget(e.target);
  const resolved = resolveShortcuts(settings.shortcutOverrides);

  for (const sc of resolved) {
    if (!sc.enabled) continue;
    if (sc.combo !== combo) continue;

    if (sc.scope === 'app' && !settings.appShortcutsEnabled) continue;
    if (sc.scope === 'global') {
      if (!options.includeGlobalFallback) continue;
      if (!settings.globalShortcutsEnabled) continue;
      if (sc.id === 'globalQuickCapture' && !settings.quickCaptureEnabled) continue;
    }

    // Protect Ctrl+Backspace word deletion inside text editors
    if (sc.suppressInTextEditors && editingTarget) {
      return null;
    }
    if (combo === 'Ctrl+Backspace' && editingTarget) {
      return null;
    }

    return sc;
  }

  return null;
}

/** Builds the list of enabled global shortcuts to register with Electron globalShortcut */
export function buildGlobalShortcutPayload(
  settings: Pick<UserSettings, 'globalShortcutsEnabled' | 'quickCaptureEnabled' | 'shortcutOverrides'>
): Array<{ id: ShortcutId; accelerator: string; combo: string }> {
  if (!settings.globalShortcutsEnabled) return [];
  const resolved = resolveShortcuts(settings.shortcutOverrides);
  const payload: Array<{ id: ShortcutId; accelerator: string; combo: string }> = [];

  for (const sc of resolved) {
    if (sc.scope !== 'global') continue;
    if (!sc.enabled) continue;
    if (sc.id === 'globalQuickCapture' && !settings.quickCaptureEnabled) continue;
    const accelerator = toElectronAccelerator(sc.combo);
    if (!accelerator) continue;
    payload.push({ id: sc.id, accelerator, combo: sc.combo });
  }
  return payload;
}
