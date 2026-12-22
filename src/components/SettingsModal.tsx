import React, { useEffect, useState } from 'react';
import {
  Check,
  Download,
  Fingerprint,
  Globe,
  Hash,
  KeyRound,
  Keyboard,
  Layers,
  Lock,
  PencilLine,
  Plus,
  Smartphone,
  Sparkles,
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
  type FontFamilyId,
  type FontSizeId,
  type KeywordRule,
  type PaperColorId,
  type StickyNote,
  type UserSettings,
} from '../types/notes';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  hasBiometricPasskey,
  isBiometricPlatformAvailable,
  isValidFiveDigitPin,
  registerBiometricPasskey,
  removeBiometricPasskey,
  setupFiveDigitPin,
  verifyFiveDigitPin,
} from '../lib/security';

export type SettingsTab = 'globalKeywords' | 'noteKeywords' | 'general';

interface SettingsModalProps {
  initialTab: SettingsTab;
  settings: UserSettings;
  activeNote: StickyNote | null;
  numberedNotesCount: number;
  supportsDocPiP: boolean;
  onUpdateSettings: (updater: (prev: UserSettings) => UserSettings) => void;
  onUpdateActiveNote: (updater: (prev: StickyNote) => StickyNote) => void;
  onOpenRotationManager: () => void;
  onLockNow: () => void;
  onToast: (message: string) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  initialTab,
  settings,
  activeNote,
  numberedNotesCount,
  supportsDocPiP,
  onUpdateSettings,
  onUpdateActiveNote,
  onOpenRotationManager,
  onLockNow,
  onToast,
  onClose,
}) => {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [newKeyword, setNewKeyword] = useState('');
  const [newColor, setNewColor] = useState('#DC2626');
  const [newCaseSensitive, setNewCaseSensitive] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  // PIN & Biometric Security state
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricEnrolled, setBiometricEnrolled] = useState<boolean>(() => hasBiometricPasskey());
  const [biometricBusy, setBiometricBusy] = useState(false);
  const [securityMessage, setSecurityMessage] = useState<string | null>(null);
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
    void isBiometricPlatformAvailable().then((avail) => {
      if (active) setBiometricAvailable(avail);
    });
    return () => {
      active = false;
    };
  }, []);

  const activeNoteTitle = activeNote
    ? activeNote.title.trim() ||
      (activeNote.autoTitleNumber > 0 ? `INOTE ${activeNote.autoTitleNumber}` : 'Current Draft')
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
    setSecurityMessage(null);
    if (biometricEnrolled) {
      removeBiometricPasskey();
      setBiometricEnrolled(false);
      onToast('Biometric passkey disabled.');
      return;
    }
    setBiometricBusy(true);
    const res = await registerBiometricPasskey();
    setBiometricBusy(false);
    if (res.ok) {
      setBiometricEnrolled(true);
      onToast('Face ID / Fingerprint passkey enabled.');
    } else {
      setSecurityMessage(res.error || 'Could not enable biometric passkey on this device.');
    }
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

  return (
    <div
      className="fixed inset-0 z-[105] bg-black/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full sm:max-w-2xl bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-neutral-200 overflow-hidden flex flex-col max-h-[88vh]"
      >
        <div className="sm:hidden w-10 h-1.5 bg-neutral-300 rounded-full mx-auto mt-3" />

        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-200">
          <h2 className="text-lg font-semibold text-neutral-900">INotes Settings &amp; Preferences</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-neutral-500 hover:bg-neutral-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="px-6 pt-3 pb-2 border-b border-neutral-100 bg-neutral-50/70">
          <div className="inline-flex items-center p-1 bg-neutral-200/70 rounded-xl gap-1">
            <button
              type="button"
              onClick={() => setTab('globalKeywords')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap ${
                tab === 'globalKeywords'
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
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
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>This Note Keywords</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('general')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap ${
                tab === 'general'
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Preferences &amp; PIN</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* === KEYWORD TABS (Global OR Per-Note) === */}
          {(tab === 'globalKeywords' || tab === 'noteKeywords') && (
            <>
              {tab === 'noteKeywords' && activeNote && (
                <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-neutral-50 border border-neutral-200">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-neutral-900 truncate">
                      Custom keyword colors for &ldquo;{activeNoteTitle}&rdquo;
                    </div>
                    <p className="text-xs text-neutral-500 mt-0.5">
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
                      activeNote.useCustomKeywords ? 'bg-amber-600' : 'bg-neutral-300'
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
                <p className="text-sm text-neutral-600 leading-relaxed">
                  Global keyword colors automatically highlight matching words across all notes in regular text, lists, to-dos, tables, and PDF exports.
                </p>
              )}

              <form
                onSubmit={handleAddRule}
                className="p-4 rounded-xl border border-neutral-200 bg-neutral-50/70 space-y-3"
              >
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    value={newKeyword}
                    onChange={(e) => setNewKeyword(e.target.value)}
                    placeholder="Keyword or phrase (e.g. URGENT, Bill, Call)"
                    maxLength={80}
                    className="flex-1 px-3.5 py-2.5 text-sm bg-white border border-neutral-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label="Custom keyword text color"
                      value={newColor}
                      onChange={(e) => setNewColor(e.target.value)}
                      className="w-10 h-10 rounded-lg border border-neutral-300 cursor-pointer p-0.5 bg-white shrink-0"
                    />
                    <button
                      type="submit"
                      disabled={!newKeyword.trim() || currentList.length >= MAX_KEYWORD_RULES}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-40 rounded-xl transition-colors whitespace-nowrap"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Add</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-1.5">
                    {KEYWORD_COLOR_SWATCHES.map((swatch) => (
                      <button
                        key={swatch.hex}
                        type="button"
                        title={swatch.label}
                        onClick={() => setNewColor(swatch.hex)}
                        className={`w-6 h-6 rounded-full border transition-transform ${
                          newColor.toLowerCase() === swatch.hex.toLowerCase()
                            ? 'scale-115 ring-2 ring-neutral-900 ring-offset-1'
                            : 'border-black/15 hover:scale-105'
                        }`}
                        style={{ backgroundColor: swatch.hex }}
                      />
                    ))}
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs text-neutral-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={newCaseSensitive}
                      onChange={(e) => setNewCaseSensitive(e.target.checked)}
                      className="rounded border-neutral-300 text-amber-600 focus:ring-amber-500"
                    />
                    <span>Match exact case</span>
                  </label>
                </div>
              </form>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-neutral-500">
                  <span>
                    {tab === 'noteKeywords' ? 'Per-note rules' : 'Global rules'} ({currentList.length}/{MAX_KEYWORD_RULES})
                  </span>
                  <span>Click swatch to recolor</span>
                </div>

                {currentList.length === 0 ? (
                  <div className="py-8 text-center text-sm text-neutral-500 border border-dashed border-neutral-200 rounded-xl">
                    No keyword rules added yet. Add a word above to color it automatically.
                  </div>
                ) : (
                  <div className="divide-y divide-neutral-200/80 border border-neutral-200 rounded-xl overflow-hidden">
                    {currentList.map((rule) => (
                      <div
                        key={rule.id}
                        className="flex items-center justify-between gap-3 px-4 py-3 bg-white"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <input
                            type="color"
                            value={rule.color}
                            aria-label={`Change color for ${rule.keyword}`}
                            onChange={(e) => handleUpdateRuleColor(rule.id, e.target.value)}
                            className="w-7 h-7 rounded-md border border-neutral-200 cursor-pointer p-0.5 shrink-0"
                          />
                          <div className="min-w-0">
                            <span
                              className="text-sm font-semibold truncate block"
                              style={{ color: rule.color }}
                            >
                              {rule.keyword}
                            </span>
                            <span className="text-xs text-neutral-400 font-mono">
                              {rule.color.toUpperCase()} · {rule.caseSensitive ? 'Case sensitive' : 'Any case'}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDeleteRule(rule.id)}
                          aria-label={`Delete keyword ${rule.keyword}`}
                          className="p-2 rounded-lg text-neutral-400 hover:text-red-600 hover:bg-red-50 transition-colors"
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

          {/* === PREFERENCES, STICKY MODE, PIN & BIOMETRICS TAB === */}
          {tab === 'general' && (
            <div className="space-y-6">
              {/* 5-Digit PIN & Biometric Passkey Security */}
              <div className="p-4 rounded-xl border border-neutral-200 bg-neutral-50/70 space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <KeyRound className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
                    <div>
                      <h3 className="text-sm font-semibold text-neutral-900">
                        5-Digit PIN &amp; Biometric Passkey
                      </h3>
                      <p className="text-xs text-neutral-600 mt-0.5 leading-relaxed">
                        No account login needed. Your saved notes are protected by your 5-digit PIN and optional Face ID / Touch ID / Fingerprint passkey.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onLockNow();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-800 whitespace-nowrap shrink-0"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Lock Now</span>
                  </button>
                </div>

                {/* Biometric Passkey Toggle */}
                <div className="flex items-center justify-between gap-4 pt-3 border-t border-neutral-200/80">
                  <div className="flex items-start gap-2.5">
                    <Fingerprint className="w-4 h-4 text-neutral-700 mt-0.5 shrink-0" />
                    <div>
                      <div className="text-xs font-semibold text-neutral-900">
                        Face ID / Touch ID / Fingerprint Passkey
                      </div>
                      <div className="text-xs text-neutral-500 mt-0.5">
                        {biometricEnrolled
                          ? 'Active — scan biometrics to unlock without entering your 5-digit PIN.'
                          : biometricAvailable
                            ? 'Available on this device — enroll to unlock with biometrics.'
                            : 'Tap to register a device passkey (works in standalone Safari / Chrome).'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={biometricBusy}
                    onClick={handleToggleBiometric}
                    className={`px-3.5 py-2 text-xs font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 ${
                      biometricEnrolled
                        ? 'border border-neutral-300 bg-white hover:bg-neutral-100 text-neutral-800'
                        : 'bg-amber-600 hover:bg-amber-700 text-white'
                    }`}
                  >
                    {biometricBusy
                      ? 'Scanning...'
                      : biometricEnrolled
                        ? 'Disable'
                        : 'Enable Passkey'}
                  </button>
                </div>

                {/* Change 5-Digit PIN */}
                <div className="pt-3 border-t border-neutral-200/80">
                  {!showPinChange ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSecurityMessage(null);
                        setShowPinChange(true);
                      }}
                      className="text-xs font-medium text-amber-700 hover:underline"
                    >
                      Change 5-digit PIN
                    </button>
                  ) : (
                    <form onSubmit={handleChangePin} className="space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={5}
                          value={currentPinInput}
                          onChange={(e) => setCurrentPinInput(e.target.value.replace(/\D/g, '').slice(0, 5))}
                          placeholder="Current 5-digit PIN"
                          className="px-3 py-2 text-xs bg-white border border-neutral-300 rounded-lg font-mono"
                        />
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={5}
                          value={newPinInput}
                          onChange={(e) => setNewPinInput(e.target.value.replace(/\D/g, '').slice(0, 5))}
                          placeholder="New 5-digit PIN"
                          className="px-3 py-2 text-xs bg-white border border-neutral-300 rounded-lg font-mono"
                        />
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={5}
                          value={confirmPinInput}
                          onChange={(e) => setConfirmPinInput(e.target.value.replace(/\D/g, '').slice(0, 5))}
                          placeholder="Confirm new PIN"
                          className="px-3 py-2 text-xs bg-white border border-neutral-300 rounded-lg font-mono"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={pinBusy}
                          className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-neutral-900 text-white hover:bg-neutral-800 disabled:opacity-40"
                        >
                          {pinBusy ? 'Saving...' : 'Save New PIN'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowPinChange(false);
                            setSecurityMessage(null);
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-neutral-600 hover:bg-neutral-200/70 rounded-lg"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}
                </div>

                {securityMessage && (
                  <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    {securityMessage}
                  </p>
                )}
              </div>

              {/* Sticky Note Always-on-Top Feature */}
              <div className="p-4 rounded-xl border border-neutral-200 bg-neutral-50/70">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-semibold text-neutral-900">
                      Sticky Note Always-on-Top Mode
                    </h3>
                    <p className="text-xs text-neutral-600 mt-1 leading-relaxed">
                      When activated, every open note behaves as its own titled floating window that stays on top regardless of size.{' '}
                      {supportsDocPiP
                        ? 'Your browser supports popping any note out above all other OS apps.'
                        : 'On mobile/Safari, notes open as stacked multi-window pages in the Window Switcher; desktop Chromium browsers also support popping notes above all other apps.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.stickyAlwaysOnTop}
                    onClick={() =>
                      onUpdateSettings((prev) => ({
                        ...prev,
                        stickyAlwaysOnTop: !prev.stickyAlwaysOnTop,
                      }))
                    }
                    className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors mt-0.5 ${
                      settings.stickyAlwaysOnTop ? 'bg-amber-600' : 'bg-neutral-300'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-sm transition ${
                        settings.stickyAlwaysOnTop ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* Defaults for New Notes */}
              <div className="space-y-4">
                <h3 className="text-sm font-semibold text-neutral-900">Defaults for New Notes</h3>

                {/* Default Input Method: Keyboard vs. Finger/Stylus Handwriting */}
                <div className="p-4 rounded-xl border border-neutral-200 bg-neutral-50/70 space-y-3">
                  <div>
                    <div className="text-xs font-semibold text-neutral-900">
                      Default Input Method
                    </div>
                    <p className="text-xs text-neutral-500 mt-0.5">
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
                          ? 'border-amber-600 bg-amber-50 text-neutral-900'
                          : 'border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700'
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
                          ? 'border-amber-600 bg-amber-50 text-neutral-900'
                          : 'border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700'
                      }`}
                    >
                      <PencilLine className="w-4 h-4" />
                      <span>Handwriting</span>
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-4 pt-2 border-t border-neutral-200/80">
                    <div>
                      <div className="text-xs font-semibold text-neutral-900">
                        Stylus Only (Palm Rejection)
                      </div>
                      <div className="text-xs text-neutral-500 mt-0.5">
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
                        settings.handwritingStylusOnly ? 'bg-amber-600' : 'bg-neutral-300'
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
                  <label className="block text-xs font-medium text-neutral-500 mb-2">
                    Default Paper Color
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
                              ? 'border-amber-600 bg-amber-50 text-neutral-900'
                              : 'border-neutral-200 hover:bg-neutral-50 text-neutral-700'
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
                    <label className="block text-xs font-medium text-neutral-500 mb-1.5">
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
                      className="w-full px-3 py-2.5 text-sm bg-white border border-neutral-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                    >
                      {FONT_OPTIONS.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-neutral-500 mb-1.5">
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
                      className="w-full px-3 py-2.5 text-sm bg-white border border-neutral-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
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

              {/* INOTE 1–1000 Ascending Counter */}
              <div className="p-4 rounded-xl border border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <Hash className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-sm font-semibold text-neutral-900">
                      Untitled INOTE Counter
                    </div>
                    <p className="text-xs text-neutral-500 mt-0.5 font-mono tabular-nums">
                      Next label:{' '}
                      {settings.nextUntitledNumber > MAX_ROTATION_NUMBER
                        ? 'Rotation full (1000/1000)'
                        : `INOTE ${settings.nextUntitledNumber} of ${MAX_ROTATION_NUMBER}`}{' '}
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
                  className="px-3.5 py-2 text-xs font-medium rounded-xl border border-neutral-300 hover:bg-neutral-50 text-neutral-800 whitespace-nowrap"
                >
                  Manage Rotation
                </button>
              </div>

              {/* Install on iPhone / Desktop (PWA) */}
              {!isInstalled && (
                <div className="p-4 rounded-xl border border-neutral-200 bg-neutral-50/60 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <Smartphone className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
                      <div>
                        <div className="text-sm font-semibold text-neutral-900">
                          Install INotes on iPhone or Desktop
                        </div>
                        <p className="text-xs text-neutral-600 mt-0.5 leading-relaxed">
                          Add INotes to your Home Screen for standalone full-screen launch and offline access.
                        </p>
                      </div>
                    </div>

                    {isInstallable ? (
                      <button
                        type="button"
                        onClick={install}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl bg-amber-600 hover:bg-amber-700 text-white whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Install App</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setShowIOSGuide((v) => !v)}
                        className="px-3.5 py-2 text-xs font-medium rounded-xl border border-neutral-300 hover:bg-white text-neutral-800 whitespace-nowrap"
                      >
                        {isIOS ? 'iPhone Steps' : 'How to Install'}
                      </button>
                    )}
                  </div>

                  {showIOSGuide && (
                    <div className="text-xs text-neutral-700 bg-white border border-neutral-200 rounded-lg p-3 leading-relaxed">
                      <strong>On iPhone / iPad (Safari):</strong> Tap the <strong>Share</strong> icon in the bottom Safari bar, scroll down, and tap <strong>Add to Home Screen</strong>. INotes will launch as a standalone app with its own icon.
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
