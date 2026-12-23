import React, { useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Download,
  Fingerprint,
  Globe,
  Hash,
  KeyRound,
  Keyboard,
  Layers,
  Lock,
  Moon,
  Palette,
  PencilLine,
  Plus,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  FONT_OPTIONS,
  FONT_SIZE_MAP,
  KEYWORD_COLOR_SWATCHES,
  MAX_KEYWORD_RULES,
  MAX_ROTATION_NUMBER,
  PAPER_THEMES,
  createId,
  type AutoLockDelay,
  type FontFamilyId,
  type FontSizeId,
  type KeywordRule,
  type PaperColorId,
  type StickyNote,
  type StickyWindowAppearance,
  type UserSettings,
} from '../types/notes';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { isElectronDesktop } from '../lib/desktopBridge';
import type { GlobalShortcutRegistrationResult } from '../lib/shortcuts';
import { KeyboardShortcutsSettings } from './KeyboardShortcutsSettings';
import {
  HYPERLINK_ROYAL_PURPLE,
  UI_THEME_FAMILY_LIST,
  type UIThemeFamilyId,
  type UIThemeMode,
} from '../lib/uiThemes';
import { APP_VERSION_LABEL } from '../lib/appVersion';
import { NeXusLogo } from './NeXusLogo';
import {
  AUTO_LOCK_OPTIONS,
  authenticateLocalBiometric,
  clearPinConfiguration,
  getLocalBiometricCapability,
  hasPinConfigured,
  isValidFiveDigitPin,
  setupFiveDigitPin,
  verifyFiveDigitPin,
  type LocalBiometricCapability,
} from '../lib/security';

export type SettingsTab = 'globalKeywords' | 'noteKeywords' | 'general' | 'shortcuts';

interface SettingsModalProps {
  initialTab: SettingsTab;
  settings: UserSettings;
  notes?: StickyNote[];
  activeNote: StickyNote | null;
  numberedNotesCount: number;
  supportsDocPiP: boolean;
  globalShortcutStatuses?: Record<string, GlobalShortcutRegistrationResult>;
  onUpdateSettings: (updater: (prev: UserSettings) => UserSettings) => void;
  onApplyUITheme: (family: UIThemeFamilyId, mode: UIThemeMode) => void;
  onUpdateActiveNote: (updater: (prev: StickyNote) => StickyNote) => void;
  onOpenRotationManager: () => void;
  onOpenAbout?: () => void;
  onLockNow: () => void;
  onToast: (message: string) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  initialTab,
  settings,
  notes = [],
  activeNote,
  numberedNotesCount,
  supportsDocPiP,
  globalShortcutStatuses = {},
  onUpdateSettings,
  onApplyUITheme,
  onUpdateActiveNote,
  onOpenRotationManager,
  onOpenAbout,
  onLockNow,
  onToast,
  onClose,
}) => {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [newKeyword, setNewKeyword] = useState('');
  const [newColor, setNewColor] = useState('#DC2626');
  const [newCaseSensitive, setNewCaseSensitive] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  // Local Biometric & PIN Security state
  const isDesktopApp = isElectronDesktop();
  const [pinConfigured, setPinConfigured] = useState<boolean>(() => hasPinConfigured());
  const [biometricCap, setBiometricCap] = useState<LocalBiometricCapability | null>(null);
  const [biometricLoading, setBiometricLoading] = useState(true);
  const [biometricBusy, setBiometricBusy] = useState(false);
  const [securityMessage, setSecurityMessage] = useState<string | null>(null);
  const [showPinSetup, setShowPinSetup] = useState(false);
  const [showPinChange, setShowPinChange] = useState(false);
  const [currentPinInput, setCurrentPinInput] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [confirmPinInput, setConfirmPinInput] = useState('');
  const [pinBusy, setPinBusy] = useState(false);

  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    let active = true;
    setBiometricLoading(true);
    void getLocalBiometricCapability().then((cap) => {
      if (!active) return;
      setBiometricCap(cap);
      setBiometricLoading(false);
      // Keep biometric unlock disabled in unsupported environments
      if (!cap.supported && settings.biometricUnlockEnabled) {
        onUpdateSettings((prev) => ({ ...prev, biometricUnlockEnabled: false }));
      }
    });
    return () => {
      active = false;
    };
  }, [settings.biometricUnlockEnabled, onUpdateSettings]);

  const activeNoteTitle = activeNote
    ? activeNote.title.trim() ||
      (activeNote.autoTitleNumber > 0 ? `NeXus ${activeNote.autoTitleNumber}` : 'Current Draft')
    : null;

  const currentList: KeywordRule[] =
    tab === 'noteKeywords' && activeNote ? activeNote.keywordRules : settings.globalKeywords;

  const handleAddRule = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newKeyword.trim().slice(0, 80);
    if (!cleaned) return;
    if (currentList.length >= MAX_KEYWORD_RULES) return;

    const rule: KeywordRule = {
      id: createId('kw'),
      keyword: cleaned,
      color: newColor,
      caseSensitive: newCaseSensitive,
    };

    if (tab === 'noteKeywords' && activeNote) {
      onUpdateActiveNote((prev) => ({
        ...prev,
        useCustomKeywords: true,
        keywordRules: [...prev.keywordRules, rule],
      }));
    } else {
      onUpdateSettings((prev) => ({
        ...prev,
        globalKeywords: [...prev.globalKeywords, rule],
      }));
    }
    setNewKeyword('');
  };

  const handleDeleteRule = (id: string) => {
    if (tab === 'noteKeywords' && activeNote) {
      onUpdateActiveNote((prev) => ({
        ...prev,
        keywordRules: prev.keywordRules.filter((r) => r.id !== id),
      }));
    } else {
      onUpdateSettings((prev) => ({
        ...prev,
        globalKeywords: prev.globalKeywords.filter((r) => r.id !== id),
      }));
    }
  };

  const handleUpdateRuleColor = (id: string, color: string) => {
    if (tab === 'noteKeywords' && activeNote) {
      onUpdateActiveNote((prev) => ({
        ...prev,
        keywordRules: prev.keywordRules.map((r) => (r.id === id ? { ...r, color } : r)),
      }));
    } else {
      onUpdateSettings((prev) => ({
        ...prev,
        globalKeywords: prev.globalKeywords.map((r) => (r.id === id ? { ...r, color } : r)),
      }));
    }
  };

  const handleToggleBiometric = async () => {
    if (biometricBusy) return;
    setSecurityMessage(null);

    if (settings.biometricUnlockEnabled) {
      onUpdateSettings((prev) => ({ ...prev, biometricUnlockEnabled: false }));
      onToast('Biometric unlock disabled.');
      return;
    }

    if (!biometricCap?.available) {
      setSecurityMessage(
        biometricCap?.message ||
          'Native biometric authentication is not available in this environment.'
      );
      return;
    }

    setBiometricBusy(true);
    const res = await authenticateLocalBiometric('Verify your identity to enable Biometric Unlock for NeXus');
    setBiometricBusy(false);

    if (res.ok) {
      onUpdateSettings((prev) => ({ ...prev, biometricUnlockEnabled: true }));
      onToast(`${biometricCap.label} unlock enabled.`);
    } else {
      setSecurityMessage(
        res.error || 'Biometric verification was not completed. Biometric unlock remains disabled.'
      );
    }
  };

  const handleTogglePinLock = () => {
    setSecurityMessage(null);
    if (settings.pinLockEnabled) {
      onUpdateSettings((prev) => ({ ...prev, pinLockEnabled: false }));
      setShowPinSetup(false);
      setShowPinChange(false);
      onToast('5-digit PIN lock turned off.');
      return;
    }

    if (pinConfigured) {
      onUpdateSettings((prev) => ({ ...prev, pinLockEnabled: true }));
      onToast('5-digit PIN lock enabled.');
    } else {
      setNewPinInput('');
      setConfirmPinInput('');
      setShowPinSetup(true);
    }
  };

  const handleCreateInitialPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pinBusy) return;
    setSecurityMessage(null);
    if (!isValidFiveDigitPin(newPinInput)) {
      setSecurityMessage('PIN must be exactly 5 digits.');
      return;
    }
    if (newPinInput !== confirmPinInput) {
      setSecurityMessage('PIN confirmation does not match.');
      return;
    }
    setPinBusy(true);
    try {
      await setupFiveDigitPin(newPinInput);
      setPinConfigured(true);
      setNewPinInput('');
      setConfirmPinInput('');
      setShowPinSetup(false);
      onUpdateSettings((prev) => ({ ...prev, pinLockEnabled: true }));
      onToast('5-digit recovery PIN saved.');
    } catch {
      setSecurityMessage('Could not save PIN. Please try again.');
    } finally {
      setPinBusy(false);
    }
  };

  const handleRemovePin = () => {
    clearPinConfiguration();
    setPinConfigured(false);
    setShowPinChange(false);
    setShowPinSetup(false);
    setSecurityMessage(null);
    onUpdateSettings((prev) => ({ ...prev, pinLockEnabled: false }));
    onToast('5-digit PIN removed.');
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pinBusy) return;
    setSecurityMessage(null);
    if (!isValidFiveDigitPin(currentPinInput)) {
      setSecurityMessage('Enter your current 5-digit PIN.');
      return;
    }
    setPinBusy(true);
    try {
      const ok = await verifyFiveDigitPin(currentPinInput);
      if (!ok) {
        setSecurityMessage('Current 5-digit PIN is incorrect.');
        return;
      }
      if (!isValidFiveDigitPin(newPinInput)) {
        setSecurityMessage('New PIN must be exactly 5 digits.');
        return;
      }
      if (newPinInput !== confirmPinInput) {
        setSecurityMessage('New PIN confirmation does not match.');
        return;
      }
      await setupFiveDigitPin(newPinInput);
      setPinConfigured(true);
      setCurrentPinInput('');
      setNewPinInput('');
      setConfirmPinInput('');
      setShowPinChange(false);
      onToast('5-digit PIN updated.');
    } catch {
      setSecurityMessage('Could not update PIN. Please try again.');
    } finally {
      setPinBusy(false);
    }
  };

  const currentThemeFamily: UIThemeFamilyId = settings.uiTheme || 'cobalt';
  const currentThemeMode: UIThemeMode = settings.uiMode || 'light';

  return (
    <div
      className="fixed inset-0 z-[105] bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-2xl bg-[var(--nx-surface)] text-[var(--nx-text)] rounded-t-3xl sm:rounded-2xl shadow-2xl border border-[var(--nx-border)] overflow-hidden flex flex-col max-h-[88vh]">
        <div className="sm:hidden w-10 h-1.5 bg-[var(--nx-border)] rounded-full mx-auto mt-3" />

        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--nx-border)]">
          <div className="flex items-center gap-2.5">
            <NeXusLogo size="sm" />
            <h2 className="text-lg font-semibold text-[var(--nx-text)]">
              NeXus Settings &amp; Preferences
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[var(--nx-text-inactive)] hover:bg-[var(--nx-hover)] hover:text-[var(--nx-text)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Bar with Clear Contrasting Active vs Inactive States */}
        <div className="px-6 pt-3 pb-2 border-b border-[var(--nx-border)] bg-[var(--nx-inactive)] overflow-x-auto">
          <div className="inline-flex items-center p-1 bg-[var(--nx-bg)] border border-[var(--nx-border)] rounded-xl gap-1">
            <button
              type="button"
              onClick={() => setTab('general')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap ${
                tab === 'general'
                  ? 'bg-[var(--nx-accent)] text-[var(--nx-accent-fg)] shadow-xs'
                  : 'text-[var(--nx-text-inactive)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-hover)]'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Themes &amp; Preferences</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('shortcuts')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap ${
                tab === 'shortcuts'
                  ? 'bg-[var(--nx-accent)] text-[var(--nx-accent-fg)] shadow-xs'
                  : 'text-[var(--nx-text-inactive)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-hover)]'
              }`}
            >
              <Keyboard className="w-3.5 h-3.5" />
              <span>Keyboard Shortcuts</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('globalKeywords')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap ${
                tab === 'globalKeywords'
                  ? 'bg-[var(--nx-accent)] text-[var(--nx-accent-fg)] shadow-xs'
                  : 'text-[var(--nx-text-inactive)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-hover)]'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Global Keywords</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('noteKeywords')}
              disabled={!activeNote}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap disabled:opacity-40 ${
                tab === 'noteKeywords'
                  ? 'bg-[var(--nx-accent)] text-[var(--nx-accent-fg)] shadow-xs'
                  : 'text-[var(--nx-text-inactive)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-hover)]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>This Note Keywords</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* === KEYBOARD SHORTCUTS & QUICK CAPTURE TAB === */}
          {tab === 'shortcuts' && (
            <KeyboardShortcutsSettings
              settings={settings}
              notes={notes}
              globalShortcutStatuses={globalShortcutStatuses}
              onUpdateSettings={onUpdateSettings}
              onToast={onToast}
            />
          )}
          {/* === KEYWORD TABS (Global OR Per-Note) === */}
          {(tab === 'globalKeywords' || tab === 'noteKeywords') && (
            <>
              {tab === 'noteKeywords' && activeNote && (
                <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-[var(--nx-inactive)] border border-[var(--nx-border)]">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[var(--nx-text)] truncate">
                      Custom keyword colors for &ldquo;{activeNoteTitle}&rdquo;
                    </div>
                    <p className="text-xs text-[var(--nx-text-muted)] mt-0.5">
                      When enabled, keywords below color text specifically in this note and override matching global rules.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={activeNote.useCustomKeywords}
                    onClick={() =>
                      onUpdateActiveNote((prev) => ({
                        ...prev,
                        useCustomKeywords: !prev.useCustomKeywords,
                      }))
                    }
                    className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                      activeNote.useCustomKeywords
                        ? 'bg-[var(--nx-accent)]'
                        : 'bg-[var(--nx-border)]'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-sm transition ${
                        activeNote.useCustomKeywords ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              )}

              {tab === 'globalKeywords' && (
                <p className="text-sm text-[var(--nx-text-inactive)] leading-relaxed">
                  Global keyword colors automatically highlight matching words across all notes in regular text, lists, to-dos, tables, and PDF exports. Hyperlinks always appear in Royal Purple.
                </p>
              )}

              <form
                onSubmit={handleAddRule}
                className="p-4 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-inactive)] space-y-3"
              >
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    value={newKeyword}
                    onChange={(e) => setNewKeyword(e.target.value)}
                    placeholder="Keyword or phrase (e.g. URGENT, Bill, Call)"
                    maxLength={80}
                    className="flex-1 px-3.5 py-2.5 text-sm bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-border)] rounded-xl focus:outline-none focus:border-[var(--nx-border-active)]"
                  />
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label="Custom keyword text color"
                      value={newColor}
                      onChange={(e) => setNewColor(e.target.value)}
                      className="w-10 h-10 rounded-lg border border-[var(--nx-border)] cursor-pointer p-0.5 bg-[var(--nx-surface)] shrink-0"
                    />
                    <button
                      type="submit"
                      disabled={!newKeyword.trim() || currentList.length >= MAX_KEYWORD_RULES}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium bg-[var(--nx-accent)] hover:bg-[var(--nx-accent-hover)] text-[var(--nx-accent-fg)] disabled:opacity-40 rounded-xl transition-colors whitespace-nowrap"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Add</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-1.5">
                    {KEYWORD_COLOR_SWATCHES.filter(
                      (s) => s.hex.toLowerCase() !== HYPERLINK_ROYAL_PURPLE.toLowerCase()
                    ).map((swatch) => (
                      <button
                        key={swatch.hex}
                        type="button"
                        title={swatch.label}
                        onClick={() => setNewColor(swatch.hex)}
                        className={`w-6 h-6 rounded-full border transition-transform ${
                          newColor.toLowerCase() === swatch.hex.toLowerCase()
                            ? 'scale-115 ring-2 ring-[var(--nx-border-active)] ring-offset-1'
                            : 'border-black/15 hover:scale-105'
                        }`}
                        style={{ backgroundColor: swatch.hex }}
                      />
                    ))}
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs text-[var(--nx-text-inactive)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={newCaseSensitive}
                      onChange={(e) => setNewCaseSensitive(e.target.checked)}
                      className="rounded border-[var(--nx-border)]"
                    />
                    <span>Match exact case</span>
                  </label>
                </div>
              </form>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[var(--nx-text-muted)]">
                  <span>
                    {tab === 'noteKeywords' ? 'Per-note rules' : 'Global rules'} ({currentList.length}/{MAX_KEYWORD_RULES})
                  </span>
                  <span>Click swatch to recolor</span>
                </div>

                {currentList.length === 0 ? (
                  <div className="py-8 text-center text-sm text-[var(--nx-text-muted)] border border-dashed border-[var(--nx-border)] rounded-xl">
                    No keyword rules added yet. Add a word above to color it automatically.
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--nx-border)] border border-[var(--nx-border)] rounded-xl overflow-hidden">
                    {currentList.map((rule) => (
                      <div
                        key={rule.id}
                        className="flex items-center justify-between gap-3 px-4 py-3 bg-[var(--nx-surface)]"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <input
                            type="color"
                            value={rule.color}
                            aria-label={`Change color for ${rule.keyword}`}
                            onChange={(e) => handleUpdateRuleColor(rule.id, e.target.value)}
                            className="w-7 h-7 rounded-md border border-[var(--nx-border)] cursor-pointer p-0.5 shrink-0 bg-[var(--nx-surface)]"
                          />
                          <div className="min-w-0">
                            <span
                              className="text-sm font-semibold truncate block"
                              style={{ color: rule.color }}
                            >
                              {rule.keyword}
                            </span>
                            <span className="text-xs text-[var(--nx-text-muted)] font-mono">
                              {rule.color.toUpperCase()} · {rule.caseSensitive ? 'Case sensitive' : 'Any case'}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDeleteRule(rule.id)}
                          aria-label={`Delete keyword ${rule.keyword}`}
                          className="p-2 rounded-lg text-[var(--nx-text-muted)] hover:text-red-500 hover:bg-red-500/10 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {/* === THEMES, PREFERENCES, STICKY MODE & PIN TAB === */}
          {tab === 'general' && (
            <div className="space-y-6">
              {/* === UI COLOR SCHEMES: 3 LIGHT & 3 DARK === */}
              <div className="p-4 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-inactive)] space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Palette className="w-4 h-4 text-[var(--nx-text-active)] mt-0.5 shrink-0" />
                    <div>
                      <h3 className="text-sm font-semibold text-[var(--nx-text)]">
                        UI Color Themes (3 Light &amp; 3 Dark)
                      </h3>
                      <p className="text-xs text-[var(--nx-text-inactive)] mt-0.5 leading-relaxed">
                        Applying a theme updates both the app and the workspace automatically. You can still customize individual note paper anytime.
                      </p>
                    </div>
                  </div>

                  {/* Light vs Dark Mode Switcher */}
                  <div
                    role="group"
                    aria-label="Theme mode"
                    className="inline-flex items-center p-1 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border)] shrink-0 self-start"
                  >
                    <button
                      type="button"
                      aria-pressed={currentThemeMode === 'light'}
                      onClick={() => onApplyUITheme(currentThemeFamily, 'light')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                        currentThemeMode === 'light'
                          ? 'bg-[var(--nx-accent)] text-[var(--nx-accent-fg)] shadow-xs'
                          : 'text-[var(--nx-text-inactive)] hover:text-[var(--nx-text)]'
                      }`}
                    >
                      <Sun className="w-3.5 h-3.5" />
                      <span>Light</span>
                    </button>
                    <button
                      type="button"
                      aria-pressed={currentThemeMode === 'dark'}
                      onClick={() => onApplyUITheme(currentThemeFamily, 'dark')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                        currentThemeMode === 'dark'
                          ? 'bg-[var(--nx-accent)] text-[var(--nx-accent-fg)] shadow-xs'
                          : 'text-[var(--nx-text-inactive)] hover:text-[var(--nx-text)]'
                      }`}
                    >
                      <Moon className="w-3.5 h-3.5" />
                      <span>Dark</span>
                    </button>
                  </div>
                </div>

                {/* 3 Theme Families Grid (shows current Light or Dark variant details) */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {UI_THEME_FAMILY_LIST.map((family) => {
                    const variant = currentThemeMode === 'dark' ? family.dark : family.light;
                    const isSelected = currentThemeFamily === family.id;
                    return (
                      <button
                        key={family.id}
                        type="button"
                        onClick={() => onApplyUITheme(family.id, currentThemeMode)}
                        className={`text-left p-3 rounded-xl border transition-all flex flex-col gap-2.5 cursor-pointer ${
                          isSelected
                            ? 'bg-[var(--nx-active-soft)] border-[var(--nx-border-active)] ring-1 ring-[var(--nx-border-active)]'
                            : 'bg-[var(--nx-surface)] border-[var(--nx-border)] hover:bg-[var(--nx-hover)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[var(--nx-text)] truncate">
                            {family.label}
                          </span>
                          {isSelected && (
                            <Check className="w-3.5 h-3.5 text-[var(--nx-text-active)] shrink-0" />
                          )}
                        </div>

                        {/* Swatch Trio: Workspace BG | Contrasting Active Accent | Inactive Surface */}
                        <div className="flex items-center gap-1.5">
                          {variant.previewSwatches.map((hex, sIdx) => (
                            <span
                              key={`${family.id}-${sIdx}`}
                              className="h-5 flex-1 rounded-md border border-black/15"
                              style={{ backgroundColor: hex }}
                              title={
                                sIdx === 0
                                  ? `Background: ${variant.backgroundName}`
                                  : sIdx === 1
                                  ? 'Active contrast accent'
                                  : 'Inactive surface'
                              }
                            />
                          ))}
                        </div>

                        <div className="text-[11px] text-[var(--nx-text-muted)] leading-tight">
                          {variant.modeLabel}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Exclusive Hyperlink Color Legend */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--nx-border)] text-xs text-[var(--nx-text-inactive)]">
                  <span>Hyperlinks across all 6 schemes use exclusive Royal Purple</span>
                  <span
                    className="nx-link font-medium shrink-0"
                    style={{ color: HYPERLINK_ROYAL_PURPLE }}
                  >
                    example.com
                  </span>
                </div>
              </div>

              {/* App Lock & Local Biometric Security */}
              <div className="p-4 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-inactive)] space-y-4">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="w-4 h-4 text-[var(--nx-text-active)] mt-0.5 shrink-0" />
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--nx-text)]">
                      App Lock &amp; Local Biometric Security
                    </h3>
                    <p className="text-xs text-[var(--nx-text-inactive)] mt-0.5 leading-relaxed">
                      Protect local access to NeXus using your device&apos;s native authentication (works offline, no account required). Biometric data is never stored by NeXus.
                    </p>
                  </div>
                </div>

                {/* 1. Biometric Unlock: [Enabled / Disabled] */}
                <div className="pt-3 border-t border-[var(--nx-border)] space-y-2.5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-2.5">
                      <Fingerprint className="w-4 h-4 text-[var(--nx-text-active)] mt-0.5 shrink-0" />
                      <div>
                        <div className="text-xs font-semibold text-[var(--nx-text)]">
                          Biometric Unlock
                        </div>
                        <div className="text-xs text-[var(--nx-text-inactive)] mt-0.5 leading-relaxed">
                          {biometricLoading
                            ? 'Checking native biometric support on this device...'
                            : biometricCap?.available
                              ? settings.biometricUnlockEnabled
                                ? `Enabled — unlocks NeXus locally with ${biometricCap.label}.`
                                : `Available — use ${biometricCap.label} to lock and unlock NeXus offline.`
                              : biometricCap?.label || 'Unavailable in this environment'}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-label="Biometric Unlock"
                      aria-checked={Boolean(settings.biometricUnlockEnabled && biometricCap?.available)}
                      disabled={biometricLoading || biometricBusy || (!settings.biometricUnlockEnabled && !biometricCap?.available)}
                      onClick={() => void handleToggleBiometric()}
                      className={`relative inline-flex h-7 w-12 shrink-0 rounded-full border-2 border-transparent transition-colors mt-0.5 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                        settings.biometricUnlockEnabled && biometricCap?.available
                          ? 'bg-[var(--nx-accent)]'
                          : 'bg-[var(--nx-border)]'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-sm transition ${
                          settings.biometricUnlockEnabled && biometricCap?.available
                            ? 'translate-x-5'
                            : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {!biometricLoading && biometricCap && !biometricCap.available && (
                    <div className="text-xs text-[var(--nx-text-inactive)] bg-[var(--nx-surface)] border border-[var(--nx-border)] rounded-lg px-3 py-2 leading-relaxed">
                      {biometricCap.message}
                    </div>
                  )}
                </div>

                {/* 2. Lock Automatically */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[var(--nx-border)]">
                  <div className="flex items-start gap-2.5">
                    <Clock className="w-4 h-4 text-[var(--nx-text-inactive)] mt-0.5 shrink-0" />
                    <div>
                      <label
                        htmlFor="nexus-auto-lock-select"
                        className="text-xs font-semibold text-[var(--nx-text)] block"
                      >
                        Lock Automatically
                      </label>
                      <div className="text-xs text-[var(--nx-text-muted)] mt-0.5">
                        Automatically lock NeXus after inactivity when app lock is enabled.
                      </div>
                    </div>
                  </div>
                  <select
                    id="nexus-auto-lock-select"
                    value={settings.autoLockDelay || '5'}
                    onChange={(e) =>
                      onUpdateSettings((prev) => ({
                        ...prev,
                        autoLockDelay: e.target.value as AutoLockDelay,
                      }))
                    }
                    className="px-3 py-2 text-xs font-medium bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-border)] rounded-lg focus:outline-none focus:border-[var(--nx-border-active)] shrink-0"
                  >
                    {AUTO_LOCK_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* 3. Lock When Application Closes */}
                <div className="flex items-center justify-between gap-4 pt-3 border-t border-[var(--nx-border)]">
                  <div>
                    <div className="text-xs font-semibold text-[var(--nx-text)]">
                      Lock When Application Closes
                    </div>
                    <div className="text-xs text-[var(--nx-text-muted)] mt-0.5">
                      Require authentication the next time NeXus is opened.
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-label="Lock When Application Closes"
                    aria-checked={settings.lockOnClose !== false}
                    onClick={() =>
                      onUpdateSettings((prev) => ({
                        ...prev,
                        lockOnClose: prev.lockOnClose === false ? true : false,
                      }))
                    }
                    className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                      settings.lockOnClose !== false
                        ? 'bg-[var(--nx-accent)]'
                        : 'bg-[var(--nx-border)]'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-sm transition ${
                        settings.lockOnClose !== false ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* 4. Lock NeXus Now */}
                <div className="flex items-center justify-between gap-4 pt-3 border-t border-[var(--nx-border)]">
                  <div className="text-xs text-[var(--nx-text-inactive)]">
                    {(settings.biometricUnlockEnabled && biometricCap?.available) ||
                    (settings.pinLockEnabled && pinConfigured)
                      ? 'Immediately lock NeXus and hide all open sticky note windows.'
                      : 'Enable Biometric Unlock or a 5-digit local PIN to lock NeXus now.'}
                  </div>
                  <button
                    type="button"
                    disabled={
                      !(
                        (settings.biometricUnlockEnabled && biometricCap?.available) ||
                        (settings.pinLockEnabled && pinConfigured)
                      )
                    }
                    onClick={() => {
                      onClose();
                      onLockNow();
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[var(--nx-accent)] hover:bg-[var(--nx-accent-hover)] text-[var(--nx-accent-fg)] disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Lock NeXus Now</span>
                  </button>
                </div>

                {/* 5. Optional 5-Digit Local PIN (Standalone or Recovery Fallback) */}
                <div className="pt-3 border-t border-[var(--nx-border)] space-y-3">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-2.5">
                      <KeyRound className="w-4 h-4 text-[var(--nx-text-inactive)] mt-0.5 shrink-0" />
                      <div>
                        <div className="text-xs font-semibold text-[var(--nx-text)]">
                          5-Digit Local PIN (Recovery &amp; Fallback)
                        </div>
                        <p className="text-xs text-[var(--nx-text-muted)] mt-0.5 leading-relaxed">
                          {settings.pinLockEnabled && pinConfigured
                            ? 'Enabled — unlock NeXus with your 5-digit PIN if biometrics are unavailable.'
                            : 'Off by default. Optional local 5-digit PIN for browsers or biometric recovery.'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-label="5-Digit Local PIN"
                      aria-checked={Boolean(settings.pinLockEnabled && pinConfigured)}
                      onClick={handleTogglePinLock}
                      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors mt-0.5 ${
                        settings.pinLockEnabled && pinConfigured
                          ? 'bg-[var(--nx-accent)]'
                          : 'bg-[var(--nx-border)]'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-sm transition ${
                          settings.pinLockEnabled && pinConfigured ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {showPinSetup && !pinConfigured && (
                    <form
                      onSubmit={handleCreateInitialPin}
                      className="pt-2.5 border-t border-[var(--nx-border)] space-y-2.5"
                    >
                      <p className="text-xs font-medium text-[var(--nx-text)]">
                        Create a 5-digit local PIN:
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={5}
                          autoFocus
                          value={newPinInput}
                          onChange={(e) =>
                            setNewPinInput(e.target.value.replace(/\D/g, '').slice(0, 5))
                          }
                          placeholder="Enter 5-digit PIN"
                          className="px-3 py-2 text-xs bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-border)] rounded-lg font-mono"
                        />
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={5}
                          value={confirmPinInput}
                          onChange={(e) =>
                            setConfirmPinInput(e.target.value.replace(/\D/g, '').slice(0, 5))
                          }
                          placeholder="Confirm 5-digit PIN"
                          className="px-3 py-2 text-xs bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-border)] rounded-lg font-mono"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={pinBusy}
                          className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-[var(--nx-accent)] text-[var(--nx-accent-fg)] hover:bg-[var(--nx-accent-hover)] disabled:opacity-40"
                        >
                          {pinBusy ? 'Saving...' : 'Save PIN'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowPinSetup(false);
                            setSecurityMessage(null);
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-[var(--nx-text-inactive)] hover:bg-[var(--nx-hover)] rounded-lg"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}

                  {settings.pinLockEnabled && pinConfigured && (
                    <div className="pt-2 border-t border-[var(--nx-border)]">
                      {!showPinChange ? (
                        <div className="flex items-center gap-4">
                          <button
                            type="button"
                            onClick={() => {
                              setSecurityMessage(null);
                              setShowPinChange(true);
                            }}
                            className="text-xs font-medium text-[var(--nx-text-active)] hover:underline"
                          >
                            Change 5-digit PIN
                          </button>
                          <button
                            type="button"
                            onClick={handleRemovePin}
                            className="text-xs font-medium text-[var(--nx-text-muted)] hover:text-red-500 hover:underline"
                          >
                            Remove PIN
                          </button>
                        </div>
                      ) : (
                        <form onSubmit={handleChangePin} className="space-y-2.5">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <input
                              type="password"
                              inputMode="numeric"
                              maxLength={5}
                              value={currentPinInput}
                              onChange={(e) =>
                                setCurrentPinInput(e.target.value.replace(/\D/g, '').slice(0, 5))
                              }
                              placeholder="Current 5-digit PIN"
                              className="px-3 py-2 text-xs bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-border)] rounded-lg font-mono"
                            />
                            <input
                              type="password"
                              inputMode="numeric"
                              maxLength={5}
                              value={newPinInput}
                              onChange={(e) =>
                                setNewPinInput(e.target.value.replace(/\D/g, '').slice(0, 5))
                              }
                              placeholder="New 5-digit PIN"
                              className="px-3 py-2 text-xs bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-border)] rounded-lg font-mono"
                            />
                            <input
                              type="password"
                              inputMode="numeric"
                              maxLength={5}
                              value={confirmPinInput}
                              onChange={(e) =>
                                setConfirmPinInput(e.target.value.replace(/\D/g, '').slice(0, 5))
                              }
                              placeholder="Confirm new PIN"
                              className="px-3 py-2 text-xs bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-border)] rounded-lg font-mono"
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="submit"
                              disabled={pinBusy}
                              className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-[var(--nx-accent)] text-[var(--nx-accent-fg)] hover:bg-[var(--nx-accent-hover)] disabled:opacity-40"
                            >
                              {pinBusy ? 'Saving...' : 'Save New PIN'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setShowPinChange(false);
                                setSecurityMessage(null);
                              }}
                              className="px-3 py-1.5 text-xs font-medium text-[var(--nx-text-inactive)] hover:bg-[var(--nx-hover)] rounded-lg"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  )}
                </div>

                {securityMessage && (
                  <p className="text-xs text-red-500 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
                    {securityMessage}
                  </p>
                )}
              </div>

              {/* Sticky Mode 2.0 Settings */}
              <div className="p-4 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-inactive)] space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--nx-text)]">
                      Sticky Mode 2.0
                    </h3>
                    <p className="text-xs text-[var(--nx-text-inactive)] mt-1 leading-relaxed">
                      Present notes as genuinely frameless desktop sticky notes in their configured paper color. Hold <strong>Alt + Drag</strong> to move, drag edges to resize, or press <strong>Ctrl+Alt+S</strong> to toggle Sticky Mode.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-label="Enable Multi-Window Sticky Desk"
                    aria-checked={settings.stickyAlwaysOnTop}
                    onClick={() =>
                      onUpdateSettings((prev) => ({
                        ...prev,
                        stickyAlwaysOnTop: !prev.stickyAlwaysOnTop,
                      }))
                    }
                    className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors mt-0.5 ${
                      settings.stickyAlwaysOnTop
                        ? 'bg-[var(--nx-accent)]'
                        : 'bg-[var(--nx-border)]'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-sm transition ${
                        settings.stickyAlwaysOnTop ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-[var(--nx-border)]">
                  {/* Restore Sticky Notes at Startup */}
                  <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-border)]">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--nx-text)]">
                        Restore Sticky Notes at Startup
                      </div>
                      <p className="text-[11px] text-[var(--nx-text-muted)] mt-0.5">
                        Reopen previously open sticky windows when NeXus launches
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.restoreStickyNotesAtStartup}
                      onClick={() =>
                        onUpdateSettings((prev) => ({
                          ...prev,
                          restoreStickyNotesAtStartup: !prev.restoreStickyNotesAtStartup,
                        }))
                      }
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                        settings.restoreStickyNotesAtStartup
                          ? 'bg-[var(--nx-accent)]'
                          : 'bg-[var(--nx-border)]'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition ${
                          settings.restoreStickyNotesAtStartup ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Default Always on Top */}
                  <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-border)]">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--nx-text)]">
                        Default Always on Top
                      </div>
                      <p className="text-[11px] text-[var(--nx-text-muted)] mt-0.5">
                        Keep newly opened sticky notes floating above other windows
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.stickyDefaultAlwaysOnTop}
                      onClick={() =>
                        onUpdateSettings((prev) => ({
                          ...prev,
                          stickyDefaultAlwaysOnTop: !prev.stickyDefaultAlwaysOnTop,
                        }))
                      }
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                        settings.stickyDefaultAlwaysOnTop
                          ? 'bg-[var(--nx-accent)]'
                          : 'bg-[var(--nx-border)]'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition ${
                          settings.stickyDefaultAlwaysOnTop ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Remember Window Positions */}
                  <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-border)]">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--nx-text)]">
                        Remember Window Positions
                      </div>
                      <p className="text-[11px] text-[var(--nx-text-muted)] mt-0.5">
                        Restore saved coordinates &amp; sizes across monitors
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.stickyRememberPositions}
                      onClick={() =>
                        onUpdateSettings((prev) => ({
                          ...prev,
                          stickyRememberPositions: !prev.stickyRememberPositions,
                        }))
                      }
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                        settings.stickyRememberPositions
                          ? 'bg-[var(--nx-accent)]'
                          : 'bg-[var(--nx-border)]'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition ${
                          settings.stickyRememberPositions ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Sticky Window Appearance */}
                  <div className="p-3 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-border)] space-y-1.5">
                    <label className="block text-xs font-semibold text-[var(--nx-text)]">
                      Sticky Window Appearance
                    </label>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'rounded', label: 'Rounded' },
                          { id: 'sharp', label: 'Clean Edge' },
                          { id: 'elevated', label: 'Elevated' },
                        ] as Array<{ id: StickyWindowAppearance; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            onUpdateSettings((prev) => ({
                              ...prev,
                              stickyWindowAppearance: opt.id,
                            }))
                          }
                          className={`px-2 py-1.5 text-[11px] font-medium rounded-lg border transition-colors ${
                            (settings.stickyWindowAppearance || 'rounded') === opt.id
                              ? 'bg-[var(--nx-accent)] text-[var(--nx-accent-fg)] border-[var(--nx-border-active)]'
                              : 'bg-[var(--nx-inactive)] text-[var(--nx-text-inactive)] border-[var(--nx-border)] hover:bg-[var(--nx-hover)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Default Transparency Slider */}
                <div className="p-3 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-border)] space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[var(--nx-text)]">
                      Default Transparency
                    </span>
                    <span className="font-mono text-[11px] text-[var(--nx-text-muted)] tabular-nums">
                      {settings.stickyDefaultTransparency ?? 100}% opacity
                    </span>
                  </div>
                  <input
                    type="range"
                    min={45}
                    max={100}
                    step={5}
                    value={settings.stickyDefaultTransparency ?? 100}
                    aria-label="Default sticky transparency"
                    onChange={(e) =>
                      onUpdateSettings((prev) => ({
                        ...prev,
                        stickyDefaultTransparency: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-[var(--nx-accent)] cursor-pointer"
                  />
                </div>
              </div>

              {/* Defaults for New Notes (Customizable Workspace Paper & Typography) */}
              <div className="space-y-4">
                <h3 className="text-sm font-semibold text-[var(--nx-text)]">
                  Defaults for New Notes
                </h3>

                <div className="p-4 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-inactive)] space-y-3">
                  <div>
                    <div className="text-xs font-semibold text-[var(--nx-text)]">
                      Default Input Method
                    </div>
                    <p className="text-xs text-[var(--nx-text-muted)] mt-0.5">
                      Choose whether new notes open with the keyboard or directly on the finger/stylus handwriting pad.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2" role="group" aria-label="Default input method">
                    <button
                      type="button"
                      aria-pressed={settings.defaultInputMode !== 'handwriting'}
                      onClick={() =>
                        onUpdateSettings((prev) => ({
                          ...prev,
                          defaultInputMode: 'keyboard',
                        }))
                      }
                      className={`inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-medium transition-colors min-h-[42px] ${
                        settings.defaultInputMode !== 'handwriting'
                          ? 'border-[var(--nx-border-active)] bg-[var(--nx-active-soft)] text-[var(--nx-text)]'
                          : 'border-[var(--nx-border)] bg-[var(--nx-surface)] hover:bg-[var(--nx-hover)] text-[var(--nx-text-inactive)]'
                      }`}
                    >
                      <Keyboard className="w-4 h-4" />
                      <span>Keyboard</span>
                    </button>
                    <button
                      type="button"
                      aria-pressed={settings.defaultInputMode === 'handwriting'}
                      onClick={() =>
                        onUpdateSettings((prev) => ({
                          ...prev,
                          defaultInputMode: 'handwriting',
                        }))
                      }
                      className={`inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-medium transition-colors min-h-[42px] ${
                        settings.defaultInputMode === 'handwriting'
                          ? 'border-[var(--nx-border-active)] bg-[var(--nx-active-soft)] text-[var(--nx-text)]'
                          : 'border-[var(--nx-border)] bg-[var(--nx-surface)] hover:bg-[var(--nx-hover)] text-[var(--nx-text-inactive)]'
                      }`}
                    >
                      <PencilLine className="w-4 h-4" />
                      <span>Handwriting</span>
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-4 pt-2 border-t border-[var(--nx-border)]">
                    <div>
                      <div className="text-xs font-semibold text-[var(--nx-text)]">
                        Stylus Only (Palm Rejection)
                      </div>
                      <div className="text-xs text-[var(--nx-text-muted)] mt-0.5">
                        Ignore finger touch while writing so you can rest your hand with Apple Pencil or a stylus.
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-label="Stylus only palm rejection"
                      aria-checked={Boolean(settings.handwritingStylusOnly)}
                      onClick={() =>
                        onUpdateSettings((prev) => ({
                          ...prev,
                          handwritingStylusOnly: !prev.handwritingStylusOnly,
                        }))
                      }
                      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                        settings.handwritingStylusOnly
                          ? 'bg-[var(--nx-accent)]'
                          : 'bg-[var(--nx-border)]'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-sm transition ${
                          settings.handwritingStylusOnly ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--nx-text-muted)] mb-2">
                    Default Paper Color (Customizable)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    {(Object.keys(PAPER_THEMES) as PaperColorId[]).map((colorId) => {
                      const p = PAPER_THEMES[colorId];
                      const selected = settings.defaultPaperColor === colorId;
                      return (
                        <button
                          key={colorId}
                          type="button"
                          onClick={() =>
                            onUpdateSettings((prev) => ({
                              ...prev,
                              defaultPaperColor: colorId,
                            }))
                          }
                          className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-medium transition-colors ${
                            selected
                              ? 'border-[var(--nx-border-active)] bg-[var(--nx-active-soft)] text-[var(--nx-text)]'
                              : 'border-[var(--nx-border)] bg-[var(--nx-surface)] hover:bg-[var(--nx-hover)] text-[var(--nx-text-inactive)]'
                          }`}
                        >
                          <span
                            className="w-4 h-4 rounded-full border flex items-center justify-center"
                            style={{
                              backgroundColor: p.swatch,
                              borderColor: p.isDark ? '#525866' : 'rgba(0,0,0,0.18)',
                            }}
                          >
                            {selected && (
                              <Check
                                className="w-2.5 h-2.5"
                                style={{ color: p.isDark ? '#FFF' : '#171717' }}
                              />
                            )}
                          </span>
                          <span>{p.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[var(--nx-text-muted)] mb-1.5">
                      Default Font
                    </label>
                    <select
                      value={settings.defaultFont}
                      onChange={(e) =>
                        onUpdateSettings((prev) => ({
                          ...prev,
                          defaultFont: e.target.value as FontFamilyId,
                        }))
                      }
                      className="w-full px-3 py-2.5 text-sm bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-border)] rounded-xl focus:outline-none focus:border-[var(--nx-border-active)]"
                    >
                      {FONT_OPTIONS.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--nx-text-muted)] mb-1.5">
                      Default Text Size
                    </label>
                    <select
                      value={settings.defaultFontSize}
                      onChange={(e) =>
                        onUpdateSettings((prev) => ({
                          ...prev,
                          defaultFontSize: e.target.value as FontSizeId,
                        }))
                      }
                      className="w-full px-3 py-2.5 text-sm bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-border)] rounded-xl focus:outline-none focus:border-[var(--nx-border-active)]"
                    >
                      {(Object.keys(FONT_SIZE_MAP) as FontSizeId[]).map((sz) => (
                        <option key={sz} value={sz}>
                          {FONT_SIZE_MAP[sz].label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* NeXus 1–1000 Ascending Counter */}
              <div className="p-4 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-inactive)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <Hash className="w-4 h-4 text-[var(--nx-text-active)] mt-0.5 shrink-0" />
                  <div>
                    <div className="text-sm font-semibold text-[var(--nx-text)]">
                      Untitled Note Counter
                    </div>
                    <p className="text-xs text-[var(--nx-text-muted)] mt-0.5 font-mono tabular-nums">
                      Next label:{' '}
                      {settings.nextUntitledNumber > MAX_ROTATION_NUMBER
                        ? 'Rotation full (1000/1000)'
                        : `NeXus ${settings.nextUntitledNumber} of ${MAX_ROTATION_NUMBER}`}{' '}
                      · {numberedNotesCount} numbered saved
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenRotationManager();
                  }}
                  className="px-3.5 py-2 text-xs font-medium rounded-xl border border-[var(--nx-border)] bg-[var(--nx-surface)] hover:bg-[var(--nx-hover)] text-[var(--nx-text)] whitespace-nowrap"
                >
                  Manage Rotation
                </button>
              </div>

              {/* About NeXus */}
              {onOpenAbout && (
                <div className="p-4 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-inactive)] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <NeXusLogo size="sm" />
                    <div>
                      <div className="text-sm font-semibold text-[var(--nx-text)]">About NeXus</div>
                      <p className="text-xs text-[var(--nx-text-muted)] mt-0.5">
                        {APP_VERSION_LABEL} · View Help Center, keyboard tips, and app info
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenAbout}
                    className="px-3.5 py-2 text-xs font-medium rounded-xl border border-[var(--nx-border)] bg-[var(--nx-surface)] hover:bg-[var(--nx-hover)] text-[var(--nx-text)] whitespace-nowrap"
                  >
                    About NeXus
                  </button>
                </div>
              )}

              {/* Install on iPhone / Desktop (PWA — hidden when already running in native desktop app) */}
              {!isInstalled && !isDesktopApp && (
                <div className="p-4 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-inactive)] space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <Smartphone className="w-4 h-4 text-[var(--nx-text-active)] mt-0.5 shrink-0" />
                      <div>
                        <div className="text-sm font-semibold text-[var(--nx-text)]">
                          Install NeXus on iPhone or Desktop
                        </div>
                        <p className="text-xs text-[var(--nx-text-inactive)] mt-0.5 leading-relaxed">
                          Add NeXus to your Home Screen for standalone full-screen launch and offline access.
                        </p>
                      </div>
                    </div>

                    {isInstallable ? (
                      <button
                        type="button"
                        onClick={install}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl bg-[var(--nx-accent)] hover:bg-[var(--nx-accent-hover)] text-[var(--nx-accent-fg)] whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Install App</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setShowIOSGuide((v) => !v)}
                        className="px-3.5 py-2 text-xs font-medium rounded-xl border border-[var(--nx-border)] bg-[var(--nx-surface)] hover:bg-[var(--nx-hover)] text-[var(--nx-text)] whitespace-nowrap"
                      >
                        {isIOS ? 'iPhone Steps' : 'How to Install'}
                      </button>
                    )}
                  </div>

                  {showIOSGuide && (
                    <div className="text-xs text-[var(--nx-text-inactive)] bg-[var(--nx-surface)] border border-[var(--nx-border)] rounded-lg p-3 leading-relaxed">
                      <strong>On iPhone / iPad (Safari):</strong> Tap the <strong>Share</strong> icon in the bottom Safari bar, scroll down, and tap <strong>Add to Home Screen</strong>. NeXus will launch as a standalone app with its own icon.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
