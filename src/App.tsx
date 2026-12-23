import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  FileText,
  HelpCircle,
  Layers,
  Lock,
  Maximize2,
  Moon,
  PanelLeftOpen,
  PictureInPicture2,
  Pin,
  Search,
  Settings,
  StickyNote as StickyNoteIcon,
  Sun,
  X,
  Zap,
} from 'lucide-react';
import {
  MAX_ROTATION_NUMBER,
  PAPER_THEMES,
  createBlankDraftNote,
  getNoteImageCount,
  getNotePreviewSnippet,
  getNotePrimaryType,
  isNoteBlank,
  type FloatingWindowRect,
  type NoteType,
  type StickyNote,
  type UserSettings,
} from './types/notes';
import {
  loadLocalNotes,
  loadLocalSettings,
  loadOpenWindowIds,
  saveLocalNotes,
  saveLocalSettings,
  saveOpenWindowIds,
} from './lib/localStore';
import { deleteImageDataUrl } from './lib/imageStore';
import { getEffectiveKeywordRules } from './lib/keywords';
import {
  closeAllPiPWindows,
  isDocumentPiPSupported,
  openAlwaysOnTopPiPWindow,
} from './lib/pipStickyWindow';
import { NoteEditor, type NoteEditorHandle } from './components/NoteEditor';
import { FloatingStickyWindow } from './components/FloatingStickyWindow';
import { ExportModal } from './components/ExportModal';
import { SettingsModal, type SettingsTab } from './components/SettingsModal';
import { RotationLimitModal } from './components/RotationLimitModal';
import { WindowSwitcherModal } from './components/WindowSwitcherModal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallBanner';
import { HighlightedText } from './components/KeywordHighlightedInput';
import { PinLockScreen } from './components/PinLockScreen';
import { DesktopPopoutNote } from './components/DesktopPopoutNote';
import { QuickCaptureWindow } from './components/QuickCaptureWindow';
import { NeXusLogo } from './components/NeXusLogo';
import { SplashScreen } from './components/SplashScreen';
import { HelpAboutModal, type HelpAboutTab } from './components/HelpAboutModal';
import {
  checkLocalOllamaConnection,
  getDesktopBridge,
  getPopoutStickyNoteIdFromHash,
  isQuickCaptureWindowHash,
} from './lib/desktopBridge';
import {
  buildGlobalShortcutPayload,
  matchAppShortcutEvent,
  type GlobalShortcutRegistrationResult,
} from './lib/shortcuts';
import {
  loadStickyWindowsState,
  markStickyWindowClosed,
  removeStickyWindowState,
  transparencyToOpacity,
  upsertStickyWindowState,
  type StickyWindowsStateMap,
} from './lib/stickyWindows';
import {
  getAutoLockDurationMs,
  isAnyAppLockEnabled,
  isBiometricUnlockEffective,
  isInactivityExpired,
  isPinLockEffective,
  markAppLocked,
  markAppUnlocked,
  purgeLegacyWebAuthnPasskeyData,
  recordUserActivity,
  shouldStartLockedOnLaunch,
} from './lib/security';
import {
  applyUIThemeToDocument,
  resolveUITheme,
  type UIThemeFamilyId,
  type UIThemeMode,
} from './lib/uiThemes';

type MobileView = 'list' | 'editor';

interface InitialBootstrap {
  settings: UserSettings;
  notes: StickyNote[];
  draft: StickyNote | null;
  openWindowIds: string[];
  activeNoteId: string | null;
  mobileView: MobileView;
}

function buildInitialBootstrap(): InitialBootstrap {
  const settings = loadLocalSettings();
  const notes = loadLocalNotes();
  const savedWindows = loadOpenWindowIds().filter((id) => notes.some((n) => n.id === id));

  if (notes.length === 0) {
    const draft = createBlankDraftNote(settings, 'local');
    return {
      settings,
      notes,
      draft,
      openWindowIds: [draft.id],
      activeNoteId: draft.id,
      mobileView: 'editor',
    };
  }

  const openWindowIds = savedWindows.length > 0 ? savedWindows : [notes[0].id];
  return {
    settings,
    notes,
    draft: null,
    openWindowIds,
    activeNoteId: openWindowIds[0] || notes[0].id,
    mobileView: 'list',
  };
}

export default function App() {
  const desktopBridge = useMemo(() => getDesktopBridge(), []);
  const popoutNoteId = useMemo(() => getPopoutStickyNoteIdFromHash(), []);
  const isQuickCaptureStandalone = useMemo(() => isQuickCaptureWindowHash(), []);
  const isUtilityWindow = Boolean(popoutNoteId || isQuickCaptureStandalone);

  const initialRef = useRef<InitialBootstrap | null>(null);
  if (!initialRef.current) {
    initialRef.current = buildInitialBootstrap();
  }

  // === Security Gate (Off by default; requires native local biometric or PIN when enabled) ===
  const [isUnlocked, setIsUnlocked] = useState<boolean>(() => {
    purgeLegacyWebAuthnPasskeyData();
    return !shouldStartLockedOnLaunch(initialRef.current!.settings);
  });
  const lastActivityRef = useRef<number>(Date.now());

  // === Core Persistent State (Local-first, zero login required) ===
  const [settings, setSettings] = useState<UserSettings>(() => initialRef.current!.settings);
  const [notes, setNotes] = useState<StickyNote[]>(() => initialRef.current!.notes);
  const [draftNote, setDraftNote] = useState<StickyNote | null>(() => initialRef.current!.draft);

  // === Multi-Window, Sticky Mode 2.0, & Navigation State ===
  const [openWindowIds, setOpenWindowIds] = useState<string[]>(
    () => initialRef.current!.openWindowIds
  );
  const [activeNoteId, setActiveNoteId] = useState<string | null>(
    () => initialRef.current!.activeNoteId
  );

  const [windowRects, setWindowRects] = useState<Record<string, FloatingWindowRect>>({});
  const [stickyStates, setStickyStates] = useState<StickyWindowsStateMap>(() =>
    loadStickyWindowsState()
  );
  const [notePageMap, setNotePageMap] = useState<Record<string, number>>({});
  const zCounterRef = useRef<number>(10);
  const editorActionRef = useRef<NoteEditorHandle | null>(null);
  const noteHistoryRef = useRef<Array<{ noteId: string; pageIndex: number }>>([]);
  const startupStickyRestoredRef = useRef<boolean>(false);

  // === UI Chrome, Focus Mode, Quick Capture, & Modals ===
  const [showSplash, setShowSplash] = useState<boolean>(() => !isUtilityWindow);
  const [sidebarVisible, setSidebarVisible] = useState<boolean>(true);
  const [focusMode, setFocusMode] = useState<boolean>(false);
  const [showQuickCaptureModal, setShowQuickCaptureModal] = useState<boolean>(false);
  const [globalShortcutStatuses, setGlobalShortcutStatuses] = useState<
    Record<string, GlobalShortcutRegistrationResult>
  >({});
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileView, setMobileView] = useState<MobileView>(() => initialRef.current!.mobileView);
  const [settingsModalTab, setSettingsModalTab] = useState<SettingsTab | null>(null);
  const [helpAboutTab, setHelpAboutTab] = useState<HelpAboutTab | null>(null);
  const [exportNote, setExportNote] = useState<StickyNote | null>(null);
  const [showWindowSwitcher, setShowWindowSwitcher] = useState(false);
  const [showRotationModal, setShowRotationModal] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const supportsDocPiP = useMemo(
    () => Boolean(desktopBridge) || isDocumentPiPSupported(),
    [desktopBridge]
  );
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 2800);
  }, []);

  // Persist locally immediately & broadcast to open Sticky / Quick Capture windows
  const skipNextBroadcastRef = useRef(false);
  useEffect(() => {
    if (isUtilityWindow) return;
    saveLocalNotes(notes);
    if (skipNextBroadcastRef.current) {
      skipNextBroadcastRef.current = false;
      return;
    }
    void desktopBridge?.broadcastNotesUpdated?.({ source: 'main' });
  }, [notes, desktopBridge, isUtilityWindow]);

  useEffect(() => {
    if (isUtilityWindow) return;
    saveLocalSettings(settings);
    void desktopBridge?.broadcastNotesUpdated?.({ source: 'settings' });
  }, [settings, desktopBridge, isUtilityWindow]);

  // Apply selected Light/Dark UI theme tokens to document root
  useEffect(() => {
    applyUIThemeToDocument(resolveUITheme(settings.uiTheme, settings.uiMode));
  }, [settings.uiTheme, settings.uiMode]);

  useEffect(() => {
    if (isUtilityWindow) return;
    saveOpenWindowIds(openWindowIds);
  }, [openWindowIds, isUtilityWindow]);

  // Keep native Electron main window synced with Sticky Always-on-Top setting
  useEffect(() => {
    if (!desktopBridge || isUtilityWindow) return;
    void desktopBridge.setMainAlwaysOnTop(settings.stickyAlwaysOnTop);
  }, [desktopBridge, isUtilityWindow, settings.stickyAlwaysOnTop]);

  // Sync OS-level global shortcuts with Electron main process (only explicitly global shortcuts!)
  useEffect(() => {
    if (!desktopBridge || isUtilityWindow) return;
    const payload = buildGlobalShortcutPayload(settings).map(({ id, accelerator }) => ({
      id,
      accelerator,
    }));
    let cancelled = false;
    void desktopBridge.syncGlobalShortcuts(payload).then((results) => {
      if (cancelled) return;
      const map: Record<string, GlobalShortcutRegistrationResult> = {};
      for (const item of results) {
        map[item.id] = item;
      }
      setGlobalShortcutStatuses(map);
    });
    return () => {
      cancelled = true;
    };
  }, [
    desktopBridge,
    isUtilityWindow,
    settings.globalShortcutsEnabled,
    settings.quickCaptureEnabled,
    settings.shortcutOverrides,
  ]);

  // Live cross-window sync with Sticky Mode 2.0 windows and Quick Capture
  useEffect(() => {
    if (isUtilityWindow) return;
    const reloadFromDisk = () => {
      skipNextBroadcastRef.current = true;
      setNotes(loadLocalNotes());
      setSettings(loadLocalSettings());
      setStickyStates(loadStickyWindowsState());
    };
    const onStorage = (e: StorageEvent) => {
      if (
        e.key === 'inotes_saved_notes_v1' ||
        e.key === 'inotes_user_settings_v1' ||
        e.key === 'nexus_sticky_windows_state_v1'
      ) {
        reloadFromDisk();
      }
    };
    window.addEventListener('storage', onStorage);

    const unsubNotes = desktopBridge?.onNotesUpdated?.(() => {
      reloadFromDisk();
    });

    const unsubBounds = desktopBridge?.onStickyBoundsChanged?.((payload) => {
      const updated = upsertStickyWindowState(payload.noteId, {
        x: payload.x,
        y: payload.y,
        width: payload.width,
        height: payload.height,
        isOpen: true,
      });
      setStickyStates((prev) => ({ ...prev, [payload.noteId]: updated }));
    });

    const unsubState = desktopBridge?.onStickyStateChanged?.((payload) => {
      const updated = upsertStickyWindowState(payload.noteId, {
        minimized: payload.minimized,
      });
      setStickyStates((prev) => ({ ...prev, [payload.noteId]: updated }));
    });

    const unsubClosed = desktopBridge?.onStickyWindowClosed?.((payload) => {
      markStickyWindowClosed(payload.noteId);
      setStickyStates(loadStickyWindowsState());
    });

    const unsubFocusNote = desktopBridge?.onFocusNote?.((payload) => {
      reloadFromDisk();
      setFocusMode(false);
      setSidebarVisible(true);
      setSettings((prev) => (prev.stickyAlwaysOnTop ? { ...prev, stickyAlwaysOnTop: false } : prev));
      setActiveNoteId(payload.noteId);
      setNotePageMap((prev) => ({ ...prev, [payload.noteId]: payload.pageIndex }));
      setOpenWindowIds((prev) => (prev.includes(payload.noteId) ? prev : [...prev, payload.noteId]));
      setMobileView('editor');
      requestAnimationFrame(() => {
        editorActionRef.current?.setPageIndex(payload.pageIndex);
        if (typeof payload.cursorOffset === 'number') {
          editorActionRef.current?.restoreCursorOffset(payload.cursorOffset);
        }
      });
    });

    return () => {
      window.removeEventListener('storage', onStorage);
      unsubNotes?.();
      unsubBounds?.();
      unsubState?.();
      unsubClosed?.();
      unsubFocusNote?.();
    };
  }, [desktopBridge, isUtilityWindow]);

  // Restore previously open Sticky Mode 2.0 windows at startup when enabled
  useEffect(() => {
    if (!desktopBridge || isUtilityWindow || !isUnlocked) return;
    if (startupStickyRestoredRef.current) return;
    startupStickyRestoredRef.current = true;

    if (!settings.restoreStickyNotesAtStartup) return;
    const savedStates = loadStickyWindowsState();
    const openEntries = Object.values(savedStates).filter((entry) => entry.isOpen);
    if (openEntries.length === 0) return;

    const currentNotes = loadLocalNotes();
    for (const entry of openEntries) {
      const targetNote = currentNotes.find((n) => n.id === entry.noteId);
      if (!targetNote) {
        removeStickyWindowState(entry.noteId);
        continue;
      }
      const paperTheme = PAPER_THEMES[targetNote.paperColor] || PAPER_THEMES.butter;
      const title =
        targetNote.title.trim() ||
        (targetNote.autoTitleNumber > 0 ? `NeXus ${targetNote.autoTitleNumber}` : 'NeXus Note');
      void desktopBridge.openStickyWindow({
        noteId: targetNote.id,
        title,
        backgroundColor: paperTheme.bg,
        x: settings.stickyRememberPositions ? entry.x : undefined,
        y: settings.stickyRememberPositions ? entry.y : undefined,
        width: settings.stickyRememberPositions ? entry.width : 380,
        height: settings.stickyRememberPositions ? entry.height : 420,
        alwaysOnTop: entry.alwaysOnTop,
        opacity: transparencyToOpacity(entry.transparency),
        pageIndex: entry.pageIndex,
        minimized: entry.minimized,
      });
    }
  }, [
    desktopBridge,
    isUtilityWindow,
    isUnlocked,
    settings.restoreStickyNotesAtStartup,
    settings.stickyRememberPositions,
  ]);

  const ensureWindowRect = useCallback((noteId: string) => {
    setWindowRects((prev) => {
      if (prev[noteId]) {
        zCounterRef.current += 1;
        return {
          ...prev,
          [noteId]: {
            ...prev[noteId],
            minimized: false,
            zIndex: zCounterRef.current,
          },
        };
      }
      const existingCount = Object.keys(prev).length;
      const offset = (existingCount % 6) * 32;
      zCounterRef.current += 1;
      return {
        ...prev,
        [noteId]: {
          noteId,
          x: 28 + offset,
          y: 24 + offset,
          width: 480,
          height: 540,
          zIndex: zCounterRef.current,
          pinnedOnTop: false,
          minimized: false,
        },
      };
    });
  }, []);

  const activeNote: StickyNote | null = useMemo(() => {
    if (draftNote && (activeNoteId === draftNote.id || activeNoteId === null)) {
      return draftNote;
    }
    return notes.find((n) => n.id === activeNoteId) || draftNote || notes[0] || null;
  }, [draftNote, notes, activeNoteId]);

  const appLockEnabled = isAnyAppLockEnabled(settings);
  const biometricLockActive = isBiometricUnlockEffective(settings);
  const pinLockActive = isPinLockEffective(settings);

  useEffect(() => {
    if (!isUnlocked && appLockEnabled) {
      document.title = 'NeXus — Locked';
      return;
    }
    if (!activeNote) {
      document.title = 'NeXus — Sticky Note Workspace';
      return;
    }
    const t =
      activeNote.title.trim() ||
      (activeNote.autoTitleNumber > 0 ? `NeXus ${activeNote.autoTitleNumber}` : 'New Note');
    document.title = `${t} — NeXus`;
  }, [activeNote, isUnlocked, appLockEnabled]);

  // Sorted & Filtered Notes List across all pages
  const sortedFilteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? notes.filter((n) => {
          if (n.title.toLowerCase().includes(q)) return true;
          return n.pages.some((p) => {
            if (p.kind === 'image') {
              return p.title.toLowerCase().includes(q);
            }
            if (p.body.toLowerCase().includes(q)) return true;
            if (p.listItems.some((i) => i.text.toLowerCase().includes(q))) return true;
            if (p.todoItems.some((i) => i.text.toLowerCase().includes(q))) return true;
            if (
              p.hasTable &&
              (p.tableHeaders.some((h) => h.toLowerCase().includes(q)) ||
                p.tableRows.some((r) => r.cells.some((c) => c.toLowerCase().includes(q))))
            ) {
              return true;
            }
            return false;
          });
        })
      : notes;

    return [...filtered].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (settings.sortBy === 'titleAsc') {
        const cmp = a.title.localeCompare(b.title, undefined, {
          numeric: true,
          sensitivity: 'base',
        });
        if (cmp !== 0) return cmp;
        return b.updatedAtMs - a.updatedAtMs;
      }
      if (b.updatedAtMs !== a.updatedAtMs) return b.updatedAtMs - a.updatedAtMs;
      return a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' });
    });
  }, [notes, searchQuery, settings.sortBy]);

  const numberedNotes = useMemo(
    () =>
      notes
        .filter((n) => n.isAutoTitle && n.autoTitleNumber > 0)
        .sort((a, b) => a.autoTitleNumber - b.autoTitleNumber),
    [notes]
  );

  const openWindowNotes = useMemo(() => {
    const resolved: StickyNote[] = [];
    for (const id of openWindowIds) {
      if (draftNote && draftNote.id === id) {
        resolved.push(draftNote);
      } else {
        const found = notes.find((n) => n.id === id);
        if (found) resolved.push(found);
      }
    }
    if (draftNote && !resolved.some((n) => n.id === draftNote.id) && activeNoteId === draftNote.id) {
      resolved.push(draftNote);
    }
    return resolved;
  }, [openWindowIds, notes, draftNote, activeNoteId]);

  const updateSettings = useCallback((updater: (prev: UserSettings) => UserSettings) => {
    setSettings((prev) => updater(prev));
  }, []);

  // Apply UI theme & synchronize the workspace (desk + default paper + active note paper) while remaining customizable
  const handleApplyUITheme = useCallback(
    (family: UIThemeFamilyId, mode: UIThemeMode) => {
      const tokens = resolveUITheme(family, mode);
      applyUIThemeToDocument(tokens);
      setSettings((prev) => ({
        ...prev,
        uiTheme: family,
        uiMode: mode,
        defaultPaperColor: tokens.matchedPaperColor,
      }));
      if (activeNote) {
        if (draftNote && draftNote.id === activeNote.id) {
          setDraftNote((prev) =>
            prev ? { ...prev, paperColor: tokens.matchedPaperColor } : prev
          );
        } else {
          setNotes((prev) =>
            prev.map((n) =>
              n.id === activeNote.id
                ? { ...n, paperColor: tokens.matchedPaperColor, updatedAtMs: Date.now() }
                : n
            )
          );
        }
      }
      showToast(`Theme: ${tokens.name} (${tokens.modeLabel})`);
    },
    [activeNote, draftNote, showToast]
  );

  const handleSelectNote = useCallback(
    (noteId: string, pageIndex?: number) => {
      if (activeNoteId && activeNoteId !== noteId) {
        const prevPage = editorActionRef.current?.getPageIndex() ?? notePageMap[activeNoteId] ?? 0;
        noteHistoryRef.current = [
          ...noteHistoryRef.current.slice(-29),
          { noteId: activeNoteId, pageIndex: prevPage },
        ];
      }
      setActiveNoteId(noteId);
      if (typeof pageIndex === 'number') {
        setNotePageMap((prev) => ({ ...prev, [noteId]: pageIndex }));
      }
      setOpenWindowIds((prev) => (prev.includes(noteId) ? prev : [...prev, noteId]));
      ensureWindowRect(noteId);
      setMobileView('editor');
    },
    [activeNoteId, notePageMap, ensureWindowRect]
  );

  const handleNavigateHistoryBack = useCallback(() => {
    const stack = noteHistoryRef.current;
    while (stack.length > 0) {
      const prevEntry = stack.pop()!;
      if (notes.some((n) => n.id === prevEntry.noteId)) {
        setActiveNoteId(prevEntry.noteId);
        setNotePageMap((prev) => ({ ...prev, [prevEntry.noteId]: prevEntry.pageIndex }));
        setMobileView('editor');
        requestAnimationFrame(() => {
          editorActionRef.current?.setPageIndex(prevEntry.pageIndex);
        });
        return;
      }
    }
    if (mobileView === 'editor') {
      setMobileView('list');
    } else {
      showToast('No earlier note in navigation history.');
    }
  }, [notes, mobileView, showToast]);

  const handleCreateNewNote = useCallback(
    (noteType?: NoteType) => {
      const fresh = createBlankDraftNote(settings, 'local', noteType);
      setDraftNote(fresh);
      setActiveNoteId(fresh.id);
      setOpenWindowIds((prev) => {
        const cleaned = prev.filter((id) => notes.some((n) => n.id === id));
        return [...cleaned, fresh.id];
      });
      ensureWindowRect(fresh.id);
      setMobileView('editor');
    },
    [settings, notes, ensureWindowRect]
  );

  const handleToggleStylusOnly = useCallback(
    (next: boolean) => {
      updateSettings((prev) => ({ ...prev, handwritingStylusOnly: next }));
      showToast(
        next
          ? 'Stylus Only mode enabled (palm rejection on).'
          : 'Finger & Stylus handwriting enabled.'
      );
    },
    [updateSettings, showToast]
  );

  const handleUpdateNoteById = useCallback(
    (noteId: string, updater: (prev: StickyNote) => StickyNote) => {
      // Case 1: Updating unsaved draft
      if (draftNote && draftNote.id === noteId) {
        const candidate = updater(draftNote);
        const now = Date.now();
        const updatedCandidate: StickyNote = { ...candidate, updatedAtMs: now };

        if (isNoteBlank(updatedCandidate)) {
          setDraftNote(updatedCandidate);
          return;
        }

        const hasCustomTitle =
          !updatedCandidate.isAutoTitle && updatedCandidate.title.trim().length > 0;
        if (hasCustomTitle) {
          const promoted: StickyNote = {
            ...updatedCandidate,
            title: updatedCandidate.title.slice(0, 140),
            isAutoTitle: false,
            autoTitleNumber: 0,
            isDraft: false,
          };
          setDraftNote(null);
          setNotes((prev) => [promoted, ...prev]);
          setActiveNoteId(promoted.id);
          setOpenWindowIds((prev) => (prev.includes(promoted.id) ? prev : [...prev, promoted.id]));
          return;
        }

        // Untitled note -> strictly ascending NeXus 1..1000
        if (settings.nextUntitledNumber > MAX_ROTATION_NUMBER) {
          setDraftNote(updatedCandidate);
          setShowRotationModal(true);
          return;
        }

        const assignedNumber = settings.nextUntitledNumber;
        const promoted: StickyNote = {
          ...updatedCandidate,
          title: `NeXus ${assignedNumber}`,
          isAutoTitle: true,
          autoTitleNumber: assignedNumber,
          isDraft: false,
        };

        setDraftNote(null);
        setSettings((prev) => ({ ...prev, nextUntitledNumber: assignedNumber + 1 }));
        setNotes((prev) => [promoted, ...prev]);
        setActiveNoteId(promoted.id);
        setOpenWindowIds((prev) => (prev.includes(promoted.id) ? prev : [...prev, promoted.id]));
        return;
      }

      // Case 2: Updating already-saved note (resolve side effects OUTSIDE setNotes updater)
      const existing = notes.find((n) => n.id === noteId);
      if (!existing) return;

      const next = updater(existing);
      const now = Date.now();
      let finalNote: StickyNote = { ...next, updatedAtMs: now, isDraft: false };
      let shouldAdvanceCounterTo: number | null = null;
      let shouldTriggerRotation = false;

      if (finalNote.isAutoTitle && !finalNote.title.trim()) {
        if (finalNote.autoTitleNumber > 0) {
          finalNote = {
            ...finalNote,
            title: `NeXus ${finalNote.autoTitleNumber}`,
          };
        } else if (settings.nextUntitledNumber <= MAX_ROTATION_NUMBER) {
          const assigned = settings.nextUntitledNumber;
          finalNote = {
            ...finalNote,
            title: `NeXus ${assigned}`,
            autoTitleNumber: assigned,
          };
          shouldAdvanceCounterTo = assigned + 1;
        } else {
          finalNote = {
            ...finalNote,
            title: existing.title,
            isAutoTitle: existing.isAutoTitle,
          };
          shouldTriggerRotation = true;
        }
      }

      setNotes((prev) => prev.map((n) => (n.id === noteId ? finalNote : n)));
      if (shouldAdvanceCounterTo !== null) {
        setSettings((s) => ({ ...s, nextUntitledNumber: shouldAdvanceCounterTo! }));
      }
      if (shouldTriggerRotation) {
        setShowRotationModal(true);
      }
    },
    [draftNote, notes, settings.nextUntitledNumber]
  );

  const handleDeleteNote = useCallback(
    (noteId: string) => {
      if (draftNote && draftNote.id === noteId) {
        draftNote.pages.forEach((p) => {
          if (p.kind === 'image') {
            void deleteImageDataUrl(p.imageId);
          }
        });
        setDraftNote(null);
        setOpenWindowIds((prev) => prev.filter((id) => id !== noteId));
        setWindowRects((prev) => {
          const next = { ...prev };
          delete next[noteId];
          return next;
        });
        if (notes.length > 0) {
          setActiveNoteId(notes[0].id);
        } else {
          const fresh = createBlankDraftNote(settings, 'local');
          setDraftNote(fresh);
          setActiveNoteId(fresh.id);
          setOpenWindowIds([fresh.id]);
        }
        showToast('Draft cleared.');
        return;
      }

      const target = notes.find((n) => n.id === noteId);
      if (target) {
        target.pages.forEach((p) => {
          if (p.kind === 'image') {
            void deleteImageDataUrl(p.imageId);
          }
        });
      }
      const remaining = notes.filter((n) => n.id !== noteId);
      setNotes(remaining);
      setOpenWindowIds((prev) => prev.filter((id) => id !== noteId));
      setWindowRects((prev) => {
        const next = { ...prev };
        delete next[noteId];
        return next;
      });
      if (activeNoteId === noteId) {
        if (remaining.length > 0) {
          setActiveNoteId(remaining[0].id);
        } else {
          const fresh = createBlankDraftNote(settings, 'local');
          setDraftNote(fresh);
          setActiveNoteId(fresh.id);
          setOpenWindowIds([fresh.id]);
        }
      }
      showToast('Note deleted.');
    },
    [draftNote, notes, activeNoteId, settings, showToast]
  );

  const handleCloseWindow = useCallback(
    (noteId: string) => {
      if (draftNote && draftNote.id === noteId && isNoteBlank(draftNote)) {
        setDraftNote(null);
      }
      const nextOpenIds = openWindowIds.filter((id) => id !== noteId);
      setOpenWindowIds(nextOpenIds);
      if (activeNoteId === noteId) {
        setActiveNoteId(nextOpenIds[nextOpenIds.length - 1] ?? notes[0]?.id ?? null);
      }
      setWindowRects((prev) => {
        const next = { ...prev };
        delete next[noteId];
        return next;
      });
    },
    [draftNote, openWindowIds, activeNoteId, notes]
  );

  const handleRenameToKeep = useCallback(
    (noteId: string, newTitle: string) => {
      setNotes((prev) =>
        prev.map((n) =>
          n.id === noteId
            ? {
                ...n,
                title: newTitle.slice(0, 140),
                isAutoTitle: false,
                autoTitleNumber: 0,
                updatedAtMs: Date.now(),
              }
            : n
        )
      );
      showToast(`Kept note as "${newTitle}"`);
    },
    [showToast]
  );

  const handleResetAndDeleteNumbered = useCallback(() => {
    const toDelete = notes.filter((n) => n.isAutoTitle && n.autoTitleNumber > 0);
    const deleteIds = toDelete.map((n) => n.id);

    toDelete.forEach((n) => {
      n.pages.forEach((p) => {
        if (p.kind === 'image') {
          void deleteImageDataUrl(p.imageId);
        }
      });
    });

    const keptNotes = notes.filter((n) => !(n.isAutoTitle && n.autoTitleNumber > 0));
    const deleteSet = new Set(deleteIds);

    if (draftNote && !isNoteBlank(draftNote)) {
      const promoted: StickyNote = {
        ...draftNote,
        title: 'NeXus 1',
        isAutoTitle: true,
        autoTitleNumber: 1,
        isDraft: false,
        updatedAtMs: Date.now(),
      };
      setDraftNote(null);
      setSettings((prev) => ({ ...prev, nextUntitledNumber: 2 }));
      setNotes([promoted, ...keptNotes]);
      setActiveNoteId(promoted.id);
      setOpenWindowIds((prev) => [
        ...prev.filter((id) => !deleteSet.has(id) && id !== promoted.id),
        promoted.id,
      ]);
    } else {
      setSettings((prev) => ({ ...prev, nextUntitledNumber: 1 }));
      setNotes(keptNotes);
      setOpenWindowIds((prev) => prev.filter((id) => !deleteSet.has(id)));
      if (activeNoteId && deleteSet.has(activeNoteId)) {
        setActiveNoteId(keptNotes[0]?.id ?? null);
      }
    }

    setShowRotationModal(false);
    showToast(
      `Reset labeling to NeXus 1${deleteIds.length > 0 ? ` and deleted ${deleteIds.length} numbered notes` : ''}.`
    );
  }, [notes, draftNote, activeNoteId, showToast]);

  const handleTitleCurrentDraft = useCallback(
    (customTitle: string) => {
      if (!draftNote) return;
      const promoted: StickyNote = {
        ...draftNote,
        title: customTitle.slice(0, 140),
        isAutoTitle: false,
        autoTitleNumber: 0,
        isDraft: false,
        updatedAtMs: Date.now(),
      };
      setDraftNote(null);
      setNotes((prev) => [promoted, ...prev]);
      setActiveNoteId(promoted.id);
      setOpenWindowIds((prev) => (prev.includes(promoted.id) ? prev : [...prev, promoted.id]));
      setShowRotationModal(false);
      showToast(`Saved as "${promoted.title}"`);
    },
    [draftNote, showToast]
  );

  const handlePopOutPiP = useCallback(
    async (note: StickyNote, explicitPageIndex?: number) => {
      try {
        const currentPageIndex =
          typeof explicitPageIndex === 'number'
            ? explicitPageIndex
            : editorActionRef.current?.getPageIndex() ?? notePageMap[note.id] ?? 0;

        if (desktopBridge) {
          if (note.isDraft && isNoteBlank(note)) {
            showToast('Type a title or note text first to open it in Sticky Mode.');
            return;
          }
          const title =
            note.title.trim() ||
            (note.autoTitleNumber > 0 ? `NeXus ${note.autoTitleNumber}` : 'NeXus Note');
          const paperTheme = PAPER_THEMES[note.paperColor] || PAPER_THEMES.butter;
          const saved = loadStickyWindowsState()[note.id];
          const persisted = upsertStickyWindowState(
            note.id,
            {
              pageIndex: currentPageIndex,
              isOpen: true,
              minimized: false,
            },
            settings
          );
          setStickyStates((prev) => ({ ...prev, [note.id]: persisted }));

          const opened = await desktopBridge.openStickyWindow({
            noteId: note.id,
            title,
            backgroundColor: paperTheme.bg,
            x: settings.stickyRememberPositions ? saved?.x : undefined,
            y: settings.stickyRememberPositions ? saved?.y : undefined,
            width: settings.stickyRememberPositions ? persisted.width : 380,
            height: settings.stickyRememberPositions ? persisted.height : 420,
            alwaysOnTop: persisted.alwaysOnTop,
            opacity: transparencyToOpacity(persisted.transparency),
            pageIndex: currentPageIndex,
          });
          if (opened) {
            showToast(`Opened "${title}" in Sticky Mode (Alt+Drag to move, Ctrl+Alt+S to return).`);
          } else {
            showToast('Could not open Sticky Mode window.');
          }
          return;
        }

        const opened = await openAlwaysOnTopPiPWindow(
          note,
          settings,
          (id, pageId, nextBody) => {
            handleUpdateNoteById(id, (prev) => ({
              ...prev,
              pages: prev.pages.map((p) =>
                p.id === pageId && p.kind === 'content' ? { ...p, body: nextBody } : p
              ),
            }));
          }
        );
        if (opened) {
          showToast(`Floating "${note.title || 'NeXus Note'}" above all apps.`);
        } else {
          showToast('Always-on-top pop-out requires the Windows desktop app or a desktop Chromium browser.');
        }
      } catch {
        showToast('Could not open Sticky Mode window.');
      }
    },
    [desktopBridge, settings, notePageMap, handleUpdateNoteById, showToast]
  );

  const handleToggleStickyModeShortcut = useCallback(async () => {
    if (desktopBridge && activeNote) {
      const openIds = await desktopBridge.getOpenStickyIds();
      if (openIds.includes(activeNote.id)) {
        markStickyWindowClosed(activeNote.id);
        await desktopBridge.closeStickyWindow(activeNote.id);
        setStickyStates(loadStickyWindowsState());
        showToast('Returned note to Normal Mode.');
      } else {
        await handlePopOutPiP(activeNote);
      }
      return;
    }

    updateSettings((prev) => ({
      ...prev,
      stickyAlwaysOnTop: !prev.stickyAlwaysOnTop,
    }));
  }, [desktopBridge, activeNote, handlePopOutPiP, updateSettings, showToast]);

  const handleOpenQuickCapture = useCallback(() => {
    if (!settings.quickCaptureEnabled) {
      showToast('Quick Capture is disabled in Settings > Keyboard Shortcuts.');
      return;
    }
    if (desktopBridge) {
      void desktopBridge.openQuickCapture();
    } else {
      setShowQuickCaptureModal(true);
    }
  }, [desktopBridge, settings.quickCaptureEnabled, showToast]);

  const handleUnlocked = useCallback(() => {
    const now = Date.now();
    lastActivityRef.current = now;
    markAppUnlocked(now);
    setIsUnlocked(true);
  }, []);

  const handleLockApp = useCallback(() => {
    if (!isAnyAppLockEnabled(settings)) {
      setSettingsModalTab('general');
      showToast('Enable Biometric Unlock or a 5-digit PIN in Settings to lock NeXus.');
      return;
    }
    markAppLocked();
    closeAllPiPWindows();
    if (desktopBridge) {
      void desktopBridge.closeAllStickyWindows();
    }
    setSettingsModalTab(null);
    setHelpAboutTab(null);
    setExportNote(null);
    setShowWindowSwitcher(false);
    setShowRotationModal(false);
    setIsUnlocked(false);
  }, [desktopBridge, settings, showToast]);

  // Lock automatically after configured inactivity period & on backgrounding when set to "Immediately"
  useEffect(() => {
    if (popoutNoteId || !appLockEnabled || !isUnlocked) return;

    const thresholdMs = getAutoLockDurationMs(settings.autoLockDelay || '5');
    if (thresholdMs === null) return;

    let lastRecordedMs = Date.now();
    lastActivityRef.current = lastRecordedMs;
    recordUserActivity(lastRecordedMs);

    const onActivity = () => {
      const now = Date.now();
      lastActivityRef.current = now;
      if (now - lastRecordedMs >= 4000) {
        lastRecordedMs = now;
        recordUserActivity(now);
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        if (thresholdMs === 0) {
          handleLockApp();
        }
        return;
      }
      if (isInactivityExpired(settings.autoLockDelay || '5', lastActivityRef.current, Date.now())) {
        handleLockApp();
      }
    };

    const events: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'touchstart',
      'wheel',
      'input',
    ];
    events.forEach((evt) => window.addEventListener(evt, onActivity, { passive: true }));
    document.addEventListener('visibilitychange', onVisibilityChange);

    const intervalId =
      thresholdMs > 0
        ? window.setInterval(() => {
            if (
              isInactivityExpired(
                settings.autoLockDelay || '5',
                lastActivityRef.current,
                Date.now()
              )
            ) {
              handleLockApp();
            }
          }, 5000)
        : null;

    return () => {
      events.forEach((evt) => window.removeEventListener(evt, onActivity));
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (intervalId !== null) window.clearInterval(intervalId);
    };
  }, [popoutNoteId, appLockEnabled, isUnlocked, settings.autoLockDelay, handleLockApp]);

  // Lock when application closes (when enabled in Settings)
  useEffect(() => {
    if (popoutNoteId || !appLockEnabled || settings.lockOnClose === false) return;

    const onClosing = () => {
      markAppLocked();
    };

    window.addEventListener('beforeunload', onClosing);
    window.addEventListener('pagehide', onClosing);
    return () => {
      window.removeEventListener('beforeunload', onClosing);
      window.removeEventListener('pagehide', onClosing);
    };
  }, [popoutNoteId, appLockEnabled, settings.lockOnClose]);

  const handleReturnHome = useCallback(() => {
    setFocusMode(false);
    setSidebarVisible(true);
    setSettingsModalTab(null);
    setHelpAboutTab(null);
    setExportNote(null);
    setShowWindowSwitcher(false);
    setShowRotationModal(false);
    setShowQuickCaptureModal(false);
    setSearchQuery('');
    setMobileView('list');
  }, []);

  // === Dedicated NeXus Keyboard Shortcut System (Centralized, Editor-Safe) ===
  useEffect(() => {
    if (isUtilityWindow || (!isUnlocked && appLockEnabled)) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const isRecording = document.body.dataset.nexusRecordingShortcut === 'true';
      if (isRecording) return;

      const matched = matchAppShortcutEvent(e, settings, {
        isRecordingShortcut: isRecording,
        includeGlobalFallback: !desktopBridge,
      });
      if (!matched) return;

      switch (matched.id) {
        case 'newNote':
          e.preventDefault();
          handleCreateNewNote();
          break;
        case 'toggleStickyMode':
          e.preventDefault();
          void handleToggleStickyModeShortcut();
          break;
        case 'togglePinSticky':
          e.preventDefault();
          if (activeNote) {
            if (settings.stickyAlwaysOnTop) {
              setWindowRects((prev) => {
                const cur = prev[activeNote.id];
                if (!cur) return prev;
                return {
                  ...prev,
                  [activeNote.id]: { ...cur, pinnedOnTop: !cur.pinnedOnTop },
                };
              });
              showToast('Toggled sticky note pin state.');
            } else {
              handleUpdateNoteById(activeNote.id, (prev) => ({ ...prev, pinned: !prev.pinned }));
              showToast(activeNote.pinned ? 'Note unpinned.' : 'Note pinned to top.');
            }
          }
          break;
        case 'focusMainWindow':
          e.preventDefault();
          if (desktopBridge) void desktopBridge.focusMainWindow();
          else window.focus();
          break;
        case 'toggleFocusMode':
          e.preventDefault();
          setFocusMode((v) => {
            const next = !v;
            showToast(next ? 'Focus Mode enabled (Ctrl+Alt+F to exit).' : 'Focus Mode off.');
            return next;
          });
          break;
        case 'closeStickyWindow':
          e.preventDefault();
          if (activeNote && settings.stickyAlwaysOnTop) {
            handleCloseWindow(activeNote.id);
            showToast('Sticky window closed (note remains in your library).');
          } else if (desktopBridge && activeNote) {
            markStickyWindowClosed(activeNote.id);
            void desktopBridge.closeStickyWindow(activeNote.id);
            setStickyStates(loadStickyWindowsState());
          }
          break;
        case 'nextPage':
          e.preventDefault();
          editorActionRef.current?.nextPage();
          break;
        case 'prevPage':
          e.preventDefault();
          editorActionRef.current?.prevPage();
          break;
        case 'firstPage':
          e.preventDefault();
          editorActionRef.current?.firstPage();
          break;
        case 'lastPage':
          e.preventDefault();
          editorActionRef.current?.lastPage();
          break;
        case 'addPage':
          e.preventDefault();
          editorActionRef.current?.addPage();
          break;
        case 'aiInsertTrigger':
          e.preventDefault();
          editorActionRef.current?.insertSlashTrigger();
          break;
        case 'aiExecuteCommand':
          e.preventDefault();
          editorActionRef.current?.executeSlashCommand();
          break;
        case 'aiConnectionStatus':
          e.preventDefault();
          void checkLocalOllamaConnection().then((status) => showToast(status.message));
          break;
        case 'openSettings':
          e.preventDefault();
          setSettingsModalTab((cur) => (cur ? null : 'general'));
          break;
        case 'openHelp':
          e.preventDefault();
          setHelpAboutTab((cur) => (cur ? null : 'help'));
          break;
        case 'toggleSidebar':
          e.preventDefault();
          setFocusMode(false);
          setSidebarVisible((v) => !v);
          break;
        case 'openThemeEditor':
          e.preventDefault();
          setSettingsModalTab('general');
          showToast('Theme Editor opened in Settings.');
          break;
        case 'navigateBack':
          e.preventDefault();
          handleNavigateHistoryBack();
          break;
        case 'globalQuickCapture':
          e.preventDefault();
          handleOpenQuickCapture();
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isUtilityWindow,
    isUnlocked,
    appLockEnabled,
    settings,
    desktopBridge,
    activeNote,
    handleCreateNewNote,
    handleToggleStickyModeShortcut,
    handleUpdateNoteById,
    handleCloseWindow,
    handleNavigateHistoryBack,
    handleOpenQuickCapture,
    showToast,
  ]);

  // Dedicated Global Quick Capture floating window (Electron desktop)
  if (isQuickCaptureStandalone) {
    return <QuickCaptureWindow standalone />;
  }

  // Dedicated frameless native sticky note pop-out window (Electron desktop)
  if (popoutNoteId) {
    return <DesktopPopoutNote noteId={popoutNoteId} />;
  }

  // Prevent access to notes & application content while locked
  if (!isUnlocked && appLockEnabled) {
    return (
      <>
        {showSplash && <SplashScreen onComplete={() => setShowSplash(false)} />}
        <PinLockScreen
          biometricEnabled={biometricLockActive}
          pinEnabled={pinLockActive}
          onUnlocked={handleUnlocked}
        />
      </>
    );
  }

  const formatShortDate = (ms: number) => {
    const d = new Date(ms);
    const now = new Date();
    const sameDay =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate();
    if (sameDay) {
      return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    }
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  const noteTypeLabel = (t: NoteType) => {
    if (t === 'handwriting') return 'Handwriting';
    if (t === 'todo') return 'To-Do';
    if (t === 'table') return 'Table';
    if (t === 'list') return 'List';
    return 'Note';
  };

  return (
    <div className="h-dvh w-screen overflow-hidden bg-[var(--nx-bg)] text-[var(--nx-text)] flex flex-col transition-colors">
      {showSplash && <SplashScreen onComplete={() => setShowSplash(false)} />}

      {/* === TOP BAR (Hidden in Focus Mode) === */}
      {!focusMode && (
      <header className="pt-safe shrink-0 bg-[var(--nx-surface)] border-b border-[var(--nx-border)] z-30 transition-colors">
        <div className="h-14 px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Clickable Official NeXus Brand Wordmark + Optional Sidebar Restore / Back */}
        <div className="flex items-center gap-2 shrink-0">
          {!sidebarVisible && (
            <button
              type="button"
              onClick={() => setSidebarVisible(true)}
              title="Show sidebar (Ctrl+Alt+B)"
              aria-label="Show sidebar"
              className="hidden md:inline-flex items-center justify-center w-9 h-9 rounded-xl text-[var(--nx-text)] bg-[var(--nx-inactive)] hover:bg-[var(--nx-hover)] border border-[var(--nx-border)] transition-colors cursor-pointer"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          )}
          {mobileView === 'editor' && (
            <button
              type="button"
              onClick={() => setMobileView('list')}
              aria-label="Back to notes list"
              className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded-xl text-[var(--nx-text)] bg-[var(--nx-inactive)] hover:bg-[var(--nx-hover)] border border-[var(--nx-border)] transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={handleReturnHome}
            aria-label="NeXus Home"
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 rounded-xl py-1 pr-2 hover:bg-[var(--nx-hover)] transition-colors cursor-pointer"
          >
            <NeXusLogo size="sm" />
            <span className="font-display text-lg font-bold tracking-tight text-[var(--nx-text)] whitespace-nowrap shrink-0">
              NeXus
            </span>
          </button>
        </div>

        {/* Zone 2: Concise Single-Line Navigation Links */}
        <nav className="hidden md:flex items-center gap-5 text-sm font-medium text-[var(--nx-text-inactive)]">
          <button
            type="button"
            onClick={() => setShowWindowSwitcher(true)}
            className="hover:text-[var(--nx-text)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Windows ({openWindowNotes.length})
          </button>
          <button
            type="button"
            onClick={() => void handleToggleStickyModeShortcut()}
            title="Toggle Sticky Mode 2.0 (Ctrl+Alt+S)"
            className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              settings.stickyAlwaysOnTop
                ? 'text-[var(--nx-text-active)] font-semibold'
                : 'hover:text-[var(--nx-text)]'
            }`}
          >
            Sticky Mode{desktopBridge ? '' : `: ${settings.stickyAlwaysOnTop ? 'On' : 'Off'}`}
          </button>
          <button
            type="button"
            onClick={handleOpenQuickCapture}
            title="Open Quick Capture (Ctrl+Alt+Space)"
            className="inline-flex items-center gap-1 hover:text-[var(--nx-text)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5 text-[var(--nx-text-active)]" />
            <span>Quick Capture</span>
          </button>
          <button
            type="button"
            onClick={() => setSettingsModalTab('general')}
            className="hover:text-[var(--nx-text)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Settings
          </button>
          <button
            type="button"
            onClick={() => setHelpAboutTab('help')}
            className="hover:text-[var(--nx-text)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Help
          </button>
          {!desktopBridge && <PWAInstallButton />}
        </nav>

        {/* Zone 3: Quick Light/Dark Toggle, Help (mobile) & Lock Action */}
        <div className="flex items-center gap-2 shrink-0">
          {!desktopBridge && (
            <div className="md:hidden">
              <PWAInstallButton />
            </div>
          )}
          <button
            type="button"
            onClick={() =>
              handleApplyUITheme(
                settings.uiTheme || 'cobalt',
                settings.uiMode === 'dark' ? 'light' : 'dark'
              )
            }
            aria-label={
              settings.uiMode === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme'
            }
            title={
              settings.uiMode === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme'
            }
            className="inline-flex items-center justify-center w-10 h-10 rounded-xl text-[var(--nx-text-active)] bg-[var(--nx-inactive)] hover:bg-[var(--nx-hover)] border border-[var(--nx-border)] transition-colors shrink-0 cursor-pointer"
          >
            {settings.uiMode === 'dark' ? (
              <Sun className="w-4 h-4" />
            ) : (
              <Moon className="w-4 h-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setHelpAboutTab('help')}
            aria-label="Open NeXus Help Center"
            title="Help & About NeXus"
            className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-xl text-[var(--nx-text)] bg-[var(--nx-inactive)] hover:bg-[var(--nx-hover)] border border-[var(--nx-border)] transition-colors shrink-0"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
          {appLockEnabled && (
            <button
              type="button"
              onClick={handleLockApp}
              title="Lock NeXus Now"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-[var(--nx-text)] bg-[var(--nx-inactive)] hover:bg-[var(--nx-hover)] border border-[var(--nx-border)] rounded-xl transition-colors whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Lock</span>
            </button>
          )}
        </div>
        </div>
      </header>
      )}

      {/* Subtle floating Exit Focus Mode button */}
      {focusMode && (
        <button
          type="button"
          onClick={() => setFocusMode(false)}
          className="fixed top-3 right-3 z-50 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--nx-surface)]/90 text-[var(--nx-text)] border border-[var(--nx-border)] shadow-lg text-xs font-medium opacity-70 hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
        >
          <Maximize2 className="w-3.5 h-3.5 text-[var(--nx-text-active)]" />
          <span>Exit Focus Mode</span>
        </button>
      )}

      {/* === MAIN WORKSPACE === */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {/* === LEFT SIDEBAR: SAVED NOTES LIST & SORTING === */}
        {!focusMode && sidebarVisible && (
        <aside
          className={`w-full md:w-[320px] lg:w-[340px] shrink-0 bg-[var(--nx-surface)] border-r border-[var(--nx-border)] flex flex-col min-h-0 transition-colors ${
            mobileView === 'list' ? 'flex' : 'hidden md:flex'
          }`}
        >
          <div className="p-3.5 border-b border-[var(--nx-border)] space-y-2.5 shrink-0">
            <div className="relative">
              <Search className="w-4 h-4 text-[var(--nx-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search notes, pages, images..."
                aria-label="Search notes"
                className="w-full pl-9 pr-3 py-2 text-sm text-[var(--nx-text)] placeholder:text-[var(--nx-text-muted)] bg-[var(--nx-inactive)] border border-[var(--nx-border)] focus:border-[var(--nx-border-active)] focus:bg-[var(--nx-surface)] rounded-xl focus:outline-none transition-colors"
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center p-0.5 bg-[var(--nx-inactive)] rounded-lg border border-[var(--nx-border)]">
                <button
                  type="button"
                  onClick={() => updateSettings((prev) => ({ ...prev, sortBy: 'dateDesc' }))}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    settings.sortBy === 'dateDesc'
                      ? 'bg-[var(--nx-accent)] text-[var(--nx-accent-fg)] shadow-xs'
                      : 'text-[var(--nx-text-inactive)] hover:text-[var(--nx-text)]'
                  }`}
                >
                  Newest
                </button>
                <button
                  type="button"
                  onClick={() => updateSettings((prev) => ({ ...prev, sortBy: 'titleAsc' }))}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    settings.sortBy === 'titleAsc'
                      ? 'bg-[var(--nx-accent)] text-[var(--nx-accent-fg)] shadow-xs'
                      : 'text-[var(--nx-text-inactive)] hover:text-[var(--nx-text)]'
                  }`}
                >
                  Title A–Z
                </button>
              </div>

              <span className="text-xs text-[var(--nx-text-muted)] font-mono tabular-nums">
                {notes.length} {notes.length === 1 ? 'note' : 'notes'}
              </span>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[var(--nx-border)] pb-20 md:pb-4">
            {sortedFilteredNotes.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-sm font-medium text-[var(--nx-text)]">
                  {searchQuery ? 'No matching notes' : 'No saved notes yet'}
                </p>
                <p className="text-xs text-[var(--nx-text-inactive)] mt-1 leading-relaxed">
                  {searchQuery
                    ? 'Try a different keyword or clear the search.'
                    : `Start typing on your sticky note — non-blank notes auto-save as NeXus ${Math.min(
                        1000,
                        settings.nextUntitledNumber
                      )} when untitled.`}
                </p>
              </div>
            ) : (
              sortedFilteredNotes.map((note) => {
                const theme = PAPER_THEMES[note.paperColor] || PAPER_THEMES.butter;
                const isSelected = activeNote?.id === note.id;
                const isOpenWindow = openWindowIds.includes(note.id);
                const rules = getEffectiveKeywordRules(note, settings);
                const previewText = getNotePreviewSnippet(note);
                const imgCount = getNoteImageCount(note);
                const primaryType = getNotePrimaryType(note);

                return (
                  <button
                    key={note.id}
                    type="button"
                    onClick={() => handleSelectNote(note.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors flex items-start gap-3 min-h-[68px] border-l-3 cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--nx-active-soft)] border-l-[var(--nx-border-active)]'
                        : 'bg-transparent border-l-transparent hover:bg-[var(--nx-hover)]'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-sm border mt-1 shrink-0"
                      style={{
                        backgroundColor: theme.swatch,
                        borderColor: theme.isDark ? '#525866' : 'rgba(0,0,0,0.16)',
                      }}
                    />

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-sm font-semibold truncate ${
                            isSelected ? 'text-[var(--nx-text-active)]' : 'text-[var(--nx-text)]'
                          }`}
                        >
                          {note.title}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0 text-xs text-[var(--nx-text-muted)] tabular-nums">
                          {note.pinned && <Pin className="w-3 h-3 text-[var(--nx-text-active)]" />}
                          <span>{formatShortDate(note.updatedAtMs)}</span>
                        </div>
                      </div>

                      {previewText && (
                        <p className="text-xs text-[var(--nx-text-inactive)] truncate mt-1">
                          <HighlightedText text={previewText} rules={rules} />
                        </p>
                      )}

                      <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[var(--nx-text-muted)] tabular-nums">
                        <span>{noteTypeLabel(primaryType)}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {note.pages.length} {note.pages.length === 1 ? 'page' : 'pages'}
                        </span>
                        {imgCount > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{imgCount} img</span>
                          </>
                        )}
                        {settings.stickyAlwaysOnTop && isOpenWindow && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[var(--nx-text-active)] font-medium">
                              Open window
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>
        )}

        {/* === RIGHT MAIN AREA: REGULAR SHEET OR MULTI-WINDOW STICKY DESK === */}
        <main
          className={`flex-1 min-w-0 min-h-0 flex flex-col relative overflow-hidden bg-[var(--nx-bg)] transition-colors ${
            mobileView === 'editor' ? 'flex' : 'hidden md:flex'
          }`}
        >
          {settings.stickyAlwaysOnTop ? (
            <>
              <div className="hidden md:block flex-1 relative overflow-auto sticky-desk-grid">
                {openWindowNotes.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center p-8 text-center">
                    <NeXusLogo size="lg" className="mb-4" />
                    <h2 className="text-lg font-semibold text-[var(--nx-text)]">
                      Sticky Note Mode Active
                    </h2>
                    <p className="text-sm text-[var(--nx-text-inactive)] max-w-md mt-1.5 leading-relaxed">
                      Select any saved note from the sidebar or start a new note to open it as an independent floating sticky window.
                    </p>
                    <button
                      type="button"
                      onClick={() => handleCreateNewNote()}
                      className="mt-5 px-5 py-2.5 text-sm font-semibold text-[var(--nx-accent-fg)] bg-[var(--nx-accent)] hover:bg-[var(--nx-accent-hover)] rounded-xl transition-colors cursor-pointer"
                    >
                      New Note
                    </button>
                  </div>
                ) : (
                  openWindowNotes.map((winNote, winIdx) => {
                    const staggerOffset = (winIdx % 6) * 32;
                    const fallbackRect: FloatingWindowRect = windowRects[winNote.id] || {
                      noteId: winNote.id,
                      x: 28 + staggerOffset,
                      y: 24 + staggerOffset,
                      width: 480,
                      height: 540,
                      zIndex: 10 + winIdx,
                      pinnedOnTop: false,
                      minimized: false,
                    };
                    const persistedSticky = stickyStates[winNote.id];
                    return (
                      <FloatingStickyWindow
                        key={winNote.id}
                        note={winNote}
                        rect={fallbackRect}
                        settings={settings}
                        isFocused={activeNote?.id === winNote.id}
                        supportsDocPiP={supportsDocPiP}
                        transparency={
                          persistedSticky?.transparency ?? settings.stickyDefaultTransparency ?? 100
                        }
                        pageIndex={notePageMap[winNote.id] ?? persistedSticky?.pageIndex ?? 0}
                        actionRef={editorActionRef}
                        onFocus={() => {
                          setActiveNoteId(winNote.id);
                          ensureWindowRect(winNote.id);
                        }}
                        onMoveResize={(patch) =>
                          setWindowRects((prev) => ({
                            ...prev,
                            [winNote.id]: { ...(prev[winNote.id] || fallbackRect), ...patch },
                          }))
                        }
                        onTransparencyChange={(pct) => {
                          const updated = upsertStickyWindowState(
                            winNote.id,
                            { transparency: pct },
                            settings
                          );
                          setStickyStates((prev) => ({ ...prev, [winNote.id]: updated }));
                        }}
                        onPageIndexChange={(idx) => {
                          setNotePageMap((prev) => ({ ...prev, [winNote.id]: idx }));
                          const updated = upsertStickyWindowState(
                            winNote.id,
                            { pageIndex: idx },
                            settings
                          );
                          setStickyStates((prev) => ({ ...prev, [winNote.id]: updated }));
                        }}
                        onReturnToNormalMode={() => {
                          setActiveNoteId(winNote.id);
                          updateSettings((prev) => ({ ...prev, stickyAlwaysOnTop: false }));
                        }}
                        onCloseWindow={() => handleCloseWindow(winNote.id)}
                        onPopOutPiP={() => void handlePopOutPiP(winNote)}
                        onUpdateNote={(updater) => handleUpdateNoteById(winNote.id, updater)}
                        onToggleStylusOnly={handleToggleStylusOnly}
                        onCreateNewNote={() => handleCreateNewNote()}
                        onDeleteNote={handleDeleteNote}
                        onOpenExport={(n) => setExportNote(n)}
                        onOpenNoteKeywords={(n) => {
                          setActiveNoteId(n.id);
                          setSettingsModalTab('noteKeywords');
                        }}
                        onOpenPreferences={() => setSettingsModalTab('general')}
                        onOpenWindowSwitcher={() => setShowWindowSwitcher(true)}
                        onLockApp={handleLockApp}
                        onToast={showToast}
                      />
                    );
                  })
                )}
              </div>

              {/* Desktop Bottom Open-Windows Dock */}
              <div className="hidden md:flex items-center justify-between gap-3 px-4 py-2 bg-[var(--nx-surface)] border-t border-[var(--nx-border)] shrink-0 z-40">
                <div className="flex items-center gap-1.5 overflow-x-auto min-w-0 py-0.5">
                  <button
                    type="button"
                    onClick={() => setShowWindowSwitcher(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[var(--nx-text-inactive)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-hover)] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5 text-[var(--nx-text-active)]" />
                    <span>All Windows</span>
                  </button>
                  <span className="h-4 w-px bg-[var(--nx-border)] mx-1 shrink-0" />
                  {openWindowNotes.map((wNote) => {
                    const p = PAPER_THEMES[wNote.paperColor] || PAPER_THEMES.butter;
                    const rect = windowRects[wNote.id];
                    const isFocused = activeNote?.id === wNote.id && !rect?.minimized;
                    const title =
                      wNote.title.trim() ||
                      (wNote.autoTitleNumber > 0 ? `NeXus ${wNote.autoTitleNumber}` : 'New Draft');
                    return (
                      <div
                        key={wNote.id}
                        className={`inline-flex items-center gap-1.5 pl-2.5 pr-1 py-1 rounded-lg border text-xs transition-colors shrink-0 ${
                          isFocused
                            ? 'bg-[var(--nx-accent)] text-[var(--nx-accent-fg)] border-[var(--nx-border-active)]'
                            : 'bg-[var(--nx-inactive)] text-[var(--nx-text-inactive)] border-[var(--nx-border)] hover:bg-[var(--nx-hover)] hover:text-[var(--nx-text)]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setActiveNoteId(wNote.id);
                            ensureWindowRect(wNote.id);
                          }}
                          className="inline-flex items-center gap-1.5 max-w-[140px] cursor-pointer"
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-xs border shrink-0"
                            style={{ backgroundColor: p.swatch, borderColor: 'rgba(0,0,0,0.2)' }}
                          />
                          <span className="truncate font-medium">{title}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCloseWindow(wNote.id)}
                          aria-label={`Close ${title}`}
                          className="p-0.5 rounded hover:bg-white/20 opacity-75 hover:opacity-100 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>

                {activeNote && supportsDocPiP && (
                  <button
                    type="button"
                    onClick={() => void handlePopOutPiP(activeNote)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[var(--nx-active-soft)] text-[var(--nx-text-active)] border border-[var(--nx-border-active)] hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <PictureInPicture2 className="w-3.5 h-3.5" />
                    <span>Float Above All Apps</span>
                  </button>
                )}
              </div>

              {/* Mobile View when Sticky Mode is ON */}
              <div className="md:hidden flex-1 min-h-0 flex flex-col pb-14">
                {activeNote ? (
                  <NoteEditor
                    note={activeNote}
                    settings={settings}
                    onUpdate={(updater) => handleUpdateNoteById(activeNote.id, updater)}
                    onToggleStylusOnly={handleToggleStylusOnly}
                    onCreateNewNote={handleCreateNewNote}
                    onDelete={handleDeleteNote}
                    onOpenExport={(n) => setExportNote(n)}
                    onOpenNoteKeywords={() => setSettingsModalTab('noteKeywords')}
                    onOpenPreferences={() => setSettingsModalTab('general')}
                    onOpenWindowSwitcher={() => setShowWindowSwitcher(true)}
                    onLockApp={handleLockApp}
                    onToast={showToast}
                  />
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
                    <p className="text-sm text-[var(--nx-text-inactive)]">No note open.</p>
                    <button
                      type="button"
                      onClick={() => handleCreateNewNote()}
                      className="mt-4 px-5 py-2.5 text-sm font-semibold text-[var(--nx-accent-fg)] bg-[var(--nx-accent)] hover:bg-[var(--nx-accent-hover)] rounded-xl transition-colors"
                    >
                      New Note
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            /* MODE B: Regular Single-Window Focused Sticky Sheet */
            <div className="flex-1 min-h-0 flex flex-col md:p-6 lg:p-8 overflow-hidden pb-14 md:pb-6">
              {activeNote ? (
                <div
                  className="flex-1 min-h-0 w-full max-w-4xl mx-auto md:rounded-2xl overflow-hidden md:border md:shadow-sm flex flex-col"
                  style={{
                    borderColor: (PAPER_THEMES[activeNote.paperColor] || PAPER_THEMES.butter).border,
                  }}
                >
                  <NoteEditor
                    note={activeNote}
                    settings={settings}
                    onUpdate={(updater) => handleUpdateNoteById(activeNote.id, updater)}
                    onToggleStylusOnly={handleToggleStylusOnly}
                    onCreateNewNote={handleCreateNewNote}
                    onDelete={handleDeleteNote}
                    onOpenExport={(n) => setExportNote(n)}
                    onOpenNoteKeywords={() => setSettingsModalTab('noteKeywords')}
                    onOpenPreferences={() => setSettingsModalTab('general')}
                    onOpenWindowSwitcher={() => setShowWindowSwitcher(true)}
                    onLockApp={handleLockApp}
                    onToast={showToast}
                    onPopOutSticky={(n, pageIdx) => void handlePopOutPiP(n, pageIdx)}
                    initialPageIndex={notePageMap[activeNote.id] ?? 0}
                    onPageIndexChange={(idx) =>
                      setNotePageMap((prev) => ({ ...prev, [activeNote.id]: idx }))
                    }
                    actionRef={editorActionRef}
                  />
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                  <NeXusLogo size="lg" className="mb-4" />
                  <h2 className="text-lg font-semibold text-[var(--nx-text)]">
                    Welcome to NeXus
                  </h2>
                  <p className="text-sm text-[var(--nx-text-inactive)] mt-1 max-w-sm">
                    Create a multi-page sticky note with keyboard typing, finger or stylus handwriting, lists, to-dos, 3×10 tables, and image pages.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleCreateNewNote()}
                    className="mt-5 px-5 py-2.5 text-sm font-semibold text-[var(--nx-accent-fg)] bg-[var(--nx-accent)] hover:bg-[var(--nx-accent-hover)] rounded-xl transition-colors cursor-pointer"
                  >
                    New Note
                  </button>
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* === MOBILE THUMB-ZONE BOTTOM NAV BAR (Compact 56px + safe area) === */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 min-h-14 pb-safe bg-[var(--nx-surface)] border-t border-[var(--nx-border)] grid grid-cols-4 items-center"
      >
        <button
          type="button"
          onClick={() => setMobileView('list')}
          className={`flex flex-col items-center justify-center py-2 gap-0.5 ${
            mobileView === 'list'
              ? 'text-[var(--nx-text-active)] font-semibold'
              : 'text-[var(--nx-text-inactive)]'
          }`}
        >
          <StickyNoteIcon className="w-5 h-5" />
          <span className="text-[10px]">Notes</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileView('editor')}
          className={`flex flex-col items-center justify-center py-2 gap-0.5 ${
            mobileView === 'editor'
              ? 'text-[var(--nx-text-active)] font-semibold'
              : 'text-[var(--nx-text-inactive)]'
          }`}
        >
          <FileText className="w-5 h-5" />
          <span className="text-[10px]">Editor</span>
        </button>

        <button
          type="button"
          onClick={() => setShowWindowSwitcher(true)}
          className="flex flex-col items-center justify-center py-2 gap-0.5 text-[var(--nx-text-inactive)]"
        >
          <Layers className="w-5 h-5" />
          <span className="text-[10px]">Windows ({openWindowNotes.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSettingsModalTab('general')}
          className="flex flex-col items-center justify-center py-2 gap-0.5 text-[var(--nx-text-inactive)]"
        >
          <Settings className="w-5 h-5" />
          <span className="text-[10px]">Settings</span>
        </button>
      </nav>

      {/* === MODALS & OVERLAYS === */}
      {settingsModalTab && (
        <SettingsModal
          initialTab={settingsModalTab}
          settings={settings}
          notes={notes}
          activeNote={activeNote}
          numberedNotesCount={numberedNotes.length}
          supportsDocPiP={supportsDocPiP}
          globalShortcutStatuses={globalShortcutStatuses}
          onUpdateSettings={updateSettings}
          onApplyUITheme={handleApplyUITheme}
          onUpdateActiveNote={(updater) => {
            if (activeNote) handleUpdateNoteById(activeNote.id, updater);
          }}
          onOpenRotationManager={() => setShowRotationModal(true)}
          onOpenAbout={() => {
            setSettingsModalTab(null);
            setHelpAboutTab('about');
          }}
          onLockNow={handleLockApp}
          onToast={showToast}
          onClose={() => setSettingsModalTab(null)}
        />
      )}

      {showQuickCaptureModal && (
        <QuickCaptureWindow
          activeNoteId={activeNote?.id ?? null}
          onSaved={(savedId, savedPage) => {
            setNotes(loadLocalNotes());
            setSettings(loadLocalSettings());
            setActiveNoteId(savedId);
            setNotePageMap((prev) => ({ ...prev, [savedId]: savedPage }));
            showToast('Captured to NeXus.');
          }}
          onClose={() => setShowQuickCaptureModal(false)}
        />
      )}

      {helpAboutTab && (
        <HelpAboutModal
          initialTab={helpAboutTab}
          onClose={() => setHelpAboutTab(null)}
          onOpenSettings={() => setSettingsModalTab('general')}
        />
      )}

      {exportNote && (
        <ExportModal
          note={exportNote}
          settings={settings}
          onClose={() => setExportNote(null)}
          onToast={showToast}
        />
      )}

      {showWindowSwitcher && (
        <WindowSwitcherModal
          openNotes={openWindowNotes}
          activeNoteId={activeNote?.id ?? null}
          stickyAlwaysOnTop={settings.stickyAlwaysOnTop}
          supportsDocPiP={supportsDocPiP}
          onFocusWindow={(noteId) => handleSelectNote(noteId)}
          onCloseWindow={handleCloseWindow}
          onPopOutPiP={(n) => void handlePopOutPiP(n)}
          onCreateNewWindow={() => handleCreateNewNote()}
          onClose={() => setShowWindowSwitcher(false)}
        />
      )}

      {showRotationModal && (
        <RotationLimitModal
          numberedNotes={numberedNotes}
          pendingDraftNoteId={draftNote && !isNoteBlank(draftNote) ? draftNote.id : null}
          onRenameToKeep={handleRenameToKeep}
          onResetAndDeleteNumbered={handleResetAndDeleteNumbered}
          onTitleCurrentDraft={handleTitleCurrentDraft}
          onClose={() => setShowRotationModal(false)}
        />
      )}

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-18 md:bottom-6 right-4 sm:right-6 z-[130] px-4 py-2.5 rounded-xl bg-[var(--nx-accent)] text-[var(--nx-accent-fg)] border border-[var(--nx-border-active)] text-xs font-medium shadow-lg"
        >
          {toastMessage}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
