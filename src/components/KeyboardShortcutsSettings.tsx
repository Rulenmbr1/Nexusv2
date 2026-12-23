import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Globe,
  Keyboard,
  RotateCcw,
  Search,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import type {
  QuickCaptureDestination,
  StickyNote,
  UserSettings,
} from '../types/notes';
import {
  formatComboForDisplay,
  keyboardEventToCombo,
  resolveShortcuts,
  toElectronAccelerator,
  validateShortcutAssignment,
  type GlobalShortcutRegistrationResult,
  type ResolvedShortcut,
  type ShortcutCategory,
  type ShortcutId,
} from '../lib/shortcuts';
import { getDesktopBridge } from '../lib/desktopBridge';

interface KeyboardShortcutsSettingsProps {
  settings: UserSettings;
  notes: StickyNote[];
  globalShortcutStatuses: Record<string, GlobalShortcutRegistrationResult>;
  onUpdateSettings: (updater: (prev: UserSettings) => UserSettings) => void;
  onToast: (message: string) => void;
}

const CATEGORY_ORDER: ShortcutCategory[] = [
  'Quick Capture',
  'Note & Window Controls',
  'Page Navigation',
  'AI Controls',
  'Application Controls',
  'Navigation',
];

export const KeyboardShortcutsSettings: React.FC<KeyboardShortcutsSettingsProps> = ({
  settings,
  notes,
  globalShortcutStatuses,
  onUpdateSettings,
  onToast,
}) => {
  const desktopBridge = useMemo(() => getDesktopBridge(), []);
  const [search, setSearch] = useState('');
  const [recordingId, setRecordingId] = useState<ShortcutId | null>(null);
  const [recordError, setRecordError] = useState<string | null>(null);
  const [recordWarning, setRecordWarning] = useState<string | null>(null);

  const resolvedShortcuts = useMemo(
    () => resolveShortcuts(settings.shortcutOverrides),
    [settings.shortcutOverrides]
  );

  // Set recording flag on document.body so NO app shortcuts execute while capturing a key combo
  useEffect(() => {
    if (recordingId) {
      document.body.dataset.nexusRecordingShortcut = 'true';
    } else {
      delete document.body.dataset.nexusRecordingShortcut;
    }
    return () => {
      delete document.body.dataset.nexusRecordingShortcut;
    };
  }, [recordingId]);

  useEffect(() => {
    if (!recordingId) return;

    const targetShortcut = resolvedShortcuts.find((s) => s.id === recordingId);
    if (!targetShortcut) return;

    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === 'Escape') {
        setRecordingId(null);
        setRecordError(null);
        setRecordWarning(null);
        return;
      }

      const candidate = keyboardEventToCombo(e);
      if (!candidate) return;

      const check = validateShortcutAssignment(recordingId, candidate, resolvedShortcuts);
      if (!check.ok) {
        if (check.duplicateWith) {
          setRecordError(
            `${formatComboForDisplay(candidate)} is already assigned to "${check.duplicateWith.label}". Choose a different combination or change that shortcut first.`
          );
        } else {
          setRecordError(
            check.protectedEditorConflict ||
              check.validationError ||
              'Invalid shortcut combination.'
          );
        }
        setRecordWarning(null);
        return;
      }

      const applyCombo = () => {
        onUpdateSettings((prev) => ({
          ...prev,
          shortcutOverrides: {
            ...(prev.shortcutOverrides || {}),
            [recordingId]: {
              ...(prev.shortcutOverrides?.[recordingId] || {}),
              combo: candidate,
              enabled: true,
            },
          },
        }));
        setRecordingId(null);
        setRecordError(null);
        setRecordWarning(check.windowsWarning || null);
        onToast(
          `${targetShortcut.label} set to ${formatComboForDisplay(candidate)}${
            check.windowsWarning ? ' (note: may overlap a Windows shortcut)' : ''
          }.`
        );
      };

      // Validate OS-level global hotkey registration with Windows before applying
      if (targetShortcut.scope === 'global' && desktopBridge) {
        const accel = toElectronAccelerator(candidate);
        void desktopBridge
          .testGlobalShortcut({ accelerator: accel, currentId: recordingId })
          .then((res) => {
            if (!res.ok) {
              setRecordError(
                res.error ||
                  `Windows could not register ${formatComboForDisplay(candidate)} as a global shortcut.`
              );
              return;
            }
            applyCombo();
          });
      } else {
        applyCombo();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [recordingId, resolvedShortcuts, desktopBridge, onUpdateSettings, onToast]);

  const filteredShortcuts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return resolvedShortcuts;
    return resolvedShortcuts.filter(
      (s) =>
        s.label.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        formatComboForDisplay(s.combo).toLowerCase().includes(q)
    );
  }, [resolvedShortcuts, search]);

  const groupedShortcuts = useMemo(() => {
    const groups: Array<{ category: ShortcutCategory; items: ResolvedShortcut[] }> = [];
    for (const cat of CATEGORY_ORDER) {
      const items = filteredShortcuts.filter((s) => s.category === cat);
      if (items.length > 0) groups.push({ category: cat, items });
    }
    return groups;
  }, [filteredShortcuts]);

  const handleToggleShortcutEnabled = (sc: ResolvedShortcut) => {
    onUpdateSettings((prev) => ({
      ...prev,
      shortcutOverrides: {
        ...(prev.shortcutOverrides || {}),
        [sc.id]: {
          ...(prev.shortcutOverrides?.[sc.id] || {}),
          enabled: !sc.enabled,
        },
      },
    }));
  };

  const handleResetSingle = (sc: ResolvedShortcut) => {
    onUpdateSettings((prev) => {
      const next = { ...(prev.shortcutOverrides || {}) };
      delete next[sc.id];
      return { ...prev, shortcutOverrides: next };
    });
    if (recordingId === sc.id) {
      setRecordingId(null);
      setRecordError(null);
    }
    onToast(`Restored default for ${sc.label}.`);
  };

  const handleRestoreAllDefaults = () => {
    setRecordingId(null);
    setRecordError(null);
    setRecordWarning(null);
    onUpdateSettings((prev) => ({
      ...prev,
      appShortcutsEnabled: true,
      globalShortcutsEnabled: true,
      quickCaptureEnabled: true,
      shortcutOverrides: {},
    }));
    onToast('All NeXus keyboard shortcuts restored to defaults.');
  };

  return (
    <div className="space-y-5">
      {/* Master Shortcut & Quick Capture Controls */}
      <div className="p-4 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-inactive)] space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-[var(--nx-text-active)]" />
            <span className="text-sm font-semibold text-[var(--nx-text)]">
              Shortcut &amp; Quick Capture Controls
            </span>
          </div>
          <button
            type="button"
            onClick={handleRestoreAllDefaults}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--nx-border)] bg-[var(--nx-surface)] hover:bg-[var(--nx-hover)] text-[var(--nx-text)]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restore Defaults</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {/* Enable Application Shortcuts */}
          <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-border)]">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[var(--nx-text)]">
                Enable Application Shortcuts
              </div>
              <p className="text-[11px] text-[var(--nx-text-muted)] mt-0.5">
                Active while NeXus or a sticky note has focus
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.appShortcutsEnabled}
              onClick={() =>
                onUpdateSettings((prev) => ({
                  ...prev,
                  appShortcutsEnabled: !prev.appShortcutsEnabled,
                }))
              }
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                settings.appShortcutsEnabled ? 'bg-[var(--nx-accent)]' : 'bg-[var(--nx-border)]'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition ${
                  settings.appShortcutsEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Enable Global Shortcuts */}
          <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-border)]">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[var(--nx-text)]">
                Enable Global Shortcuts
              </div>
              <p className="text-[11px] text-[var(--nx-text-muted)] mt-0.5">
                Windows OS hotkeys when other apps are active
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.globalShortcutsEnabled}
              onClick={() =>
                onUpdateSettings((prev) => ({
                  ...prev,
                  globalShortcutsEnabled: !prev.globalShortcutsEnabled,
                }))
              }
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                settings.globalShortcutsEnabled ? 'bg-[var(--nx-accent)]' : 'bg-[var(--nx-border)]'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition ${
                  settings.globalShortcutsEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Global Quick Capture Settings */}
        <div className="p-3 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-border)] space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[var(--nx-text)] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[var(--nx-text-active)]" />
                <span>Enable Global Quick Capture</span>
              </div>
              <p className="text-[11px] text-[var(--nx-text-muted)] mt-0.5">
                Capture text or images from any Windows app without opening the full NeXus window.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.quickCaptureEnabled}
              onClick={() =>
                onUpdateSettings((prev) => ({
                  ...prev,
                  quickCaptureEnabled: !prev.quickCaptureEnabled,
                }))
              }
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                settings.quickCaptureEnabled ? 'bg-[var(--nx-accent)]' : 'bg-[var(--nx-border)]'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition ${
                  settings.quickCaptureEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-[var(--nx-border)]">
            <div>
              <label className="block text-[11px] font-medium text-[var(--nx-text-muted)] mb-1">
                Default Capture Destination
              </label>
              <select
                value={settings.quickCaptureDefaultDestination}
                onChange={(e) =>
                  onUpdateSettings((prev) => ({
                    ...prev,
                    quickCaptureDefaultDestination: e.target.value as QuickCaptureDestination,
                  }))
                }
                className="w-full px-2.5 py-2 text-xs bg-[var(--nx-inactive)] text-[var(--nx-text)] border border-[var(--nx-border)] rounded-lg focus:outline-none focus:border-[var(--nx-border-active)]"
              >
                <option value="new">Create a New Note</option>
                <option value="lastActive">Append to Last Active Note</option>
                <option value="specific">Append to Specific Note</option>
              </select>
            </div>

            {settings.quickCaptureDefaultDestination === 'specific' && (
              <div>
                <label className="block text-[11px] font-medium text-[var(--nx-text-muted)] mb-1">
                  Target Note
                </label>
                <select
                  value={settings.quickCaptureTargetNoteId}
                  onChange={(e) =>
                    onUpdateSettings((prev) => ({
                      ...prev,
                      quickCaptureTargetNoteId: e.target.value,
                    }))
                  }
                  className="w-full px-2.5 py-2 text-xs bg-[var(--nx-inactive)] text-[var(--nx-text)] border border-[var(--nx-border)] rounded-lg focus:outline-none focus:border-[var(--nx-border-active)]"
                >
                  <option value="">Select a saved note...</option>
                  {notes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.title.trim() || `NeXus ${n.autoTitleNumber || 1}`}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-[var(--nx-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search shortcuts by action, category, or keys..."
          aria-label="Search keyboard shortcuts"
          className="w-full pl-9 pr-3 py-2 text-sm bg-[var(--nx-inactive)] text-[var(--nx-text)] placeholder:text-[var(--nx-text-muted)] border border-[var(--nx-border)] focus:border-[var(--nx-border-active)] rounded-xl focus:outline-none"
        />
      </div>

      {/* Validation Error / Windows Conflict Warning */}
      {recordError && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-red-500/12 border border-red-500/30 text-xs text-red-600 dark:text-red-400 flex items-start justify-between gap-2"
        >
          <span className="inline-flex items-start gap-2">
            <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{recordError}</span>
          </span>
          <button
            type="button"
            onClick={() => setRecordError(null)}
            aria-label="Dismiss error"
            className="p-0.5 hover:opacity-80"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {recordWarning && (
        <div
          role="status"
          className="p-3 rounded-xl bg-amber-500/12 border border-amber-500/35 text-xs text-amber-700 dark:text-amber-300 flex items-start justify-between gap-2"
        >
          <span className="inline-flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Windows warning: {recordWarning}.</span>
          </span>
          <button
            type="button"
            onClick={() => setRecordWarning(null)}
            aria-label="Dismiss warning"
            className="p-0.5 hover:opacity-80"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Categorized Shortcut List */}
      {groupedShortcuts.length === 0 ? (
        <div className="text-center py-8 text-xs text-[var(--nx-text-muted)] border border-dashed border-[var(--nx-border)] rounded-xl">
          No shortcuts match &ldquo;{search}&rdquo;.
        </div>
      ) : (
        <div className="space-y-4">
          {groupedShortcuts.map(({ category, items }) => (
            <div key={category} className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--nx-text-muted)] px-1">
                {category}
              </h3>

              <div className="divide-y divide-[var(--nx-border)] rounded-xl border border-[var(--nx-border)] bg-[var(--nx-surface)] overflow-hidden">
                {items.map((sc) => {
                  const isRecording = recordingId === sc.id;
                  const globalStatus =
                    sc.scope === 'global' ? globalShortcutStatuses[sc.id] : undefined;
                  const isGlobalFailed =
                    sc.scope === 'global' &&
                    sc.enabled &&
                    settings.globalShortcutsEnabled &&
                    (sc.id !== 'globalQuickCapture' || settings.quickCaptureEnabled) &&
                    globalStatus &&
                    !globalStatus.registered;

                  const isGlobalActive =
                    sc.scope === 'global' &&
                    sc.enabled &&
                    settings.globalShortcutsEnabled &&
                    (sc.id !== 'globalQuickCapture' || settings.quickCaptureEnabled) &&
                    globalStatus?.registered;

                  return (
                    <div
                      key={sc.id}
                      className={`p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                        !sc.enabled ? 'opacity-55' : ''
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-[var(--nx-text)]">
                            {sc.label}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                              sc.scope === 'global'
                                ? 'bg-[var(--nx-active-soft)] text-[var(--nx-text-active)] border-[var(--nx-border-active)]'
                                : 'bg-[var(--nx-inactive)] text-[var(--nx-text-muted)] border-[var(--nx-border)]'
                            }`}
                          >
                            {sc.scope === 'global' && <Globe className="w-2.5 h-2.5" />}
                            <span>{sc.scope === 'global' ? 'Global' : 'App'}</span>
                          </span>
                          {isGlobalActive && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Registered</span>
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[var(--nx-text-muted)] leading-snug">
                          {sc.description}
                        </p>
                        {isGlobalFailed && (
                          <p className="text-[11px] text-red-600 dark:text-red-400 font-medium pt-0.5">
                            {globalStatus.error ||
                              'Windows could not register this global shortcut. Assign a different key combination.'}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setRecordError(null);
                            setRecordWarning(null);
                            setRecordingId(isRecording ? null : sc.id);
                          }}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-mono border transition-colors whitespace-nowrap ${
                            isRecording
                              ? 'bg-[var(--nx-accent)] text-[var(--nx-accent-fg)] border-[var(--nx-border-active)] animate-pulse'
                              : 'bg-[var(--nx-inactive)] text-[var(--nx-text)] border-[var(--nx-border)] hover:border-[var(--nx-border-active)]'
                          }`}
                          title="Click to record a custom shortcut (Esc to cancel)"
                        >
                          {isRecording ? 'Press keys… (Esc)' : formatComboForDisplay(sc.combo)}
                        </button>

                        {sc.isCustomized && (
                          <button
                            type="button"
                            onClick={() => handleResetSingle(sc)}
                            title="Reset to default"
                            aria-label={`Reset ${sc.label} to default`}
                            className="p-1.5 rounded-lg text-[var(--nx-text-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-hover)]"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}

                        <button
                          type="button"
                          role="switch"
                          aria-checked={sc.enabled}
                          aria-label={`Enable ${sc.label} shortcut`}
                          onClick={() => handleToggleShortcutEnabled(sc)}
                          className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                            sc.enabled ? 'bg-[var(--nx-accent)]' : 'bg-[var(--nx-border)]'
                          }`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition ${
                              sc.enabled ? 'translate-x-4' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
