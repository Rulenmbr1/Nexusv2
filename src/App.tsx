import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  Layers,
  Lock,
  PictureInPicture2,
  Pin,
  Search,
  Settings,
  StickyNote as StickyNoteIcon,
  X,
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
import { NoteEditor } from './components/NoteEditor';
import { FloatingStickyWindow } from './components/FloatingStickyWindow';
import { ExportModal } from './components/ExportModal';
import { SettingsModal, type SettingsTab } from './components/SettingsModal';
import { RotationLimitModal } from './components/RotationLimitModal';
import { WindowSwitcherModal } from './components/WindowSwitcherModal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallBanner';
import { HighlightedText } from './components/KeywordHighlightedInput';
import { PinLockScreen } from './components/PinLockScreen';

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
  // === Security Gate (5-Digit PIN + Biometric Passkey — held strictly in memory) ===
  const [isUnlocked, setIsUnlocked] = useState(false);

  const initialRef = useRef<InitialBootstrap | null>(null);
  if (!initialRef.current) {
    initialRef.current = buildInitialBootstrap();
  }

  // === Core Persistent State (Local-first, zero login required) ===
  const [settings, setSettings] = useState<UserSettings>(() => initialRef.current!.settings);
  const [notes, setNotes] = useState<StickyNote[]>(() => initialRef.current!.notes);
  const [draftNote, setDraftNote] = useState<StickyNote | null>(() => initialRef.current!.draft);

  // === Multi-Window & Navigation State ===
  const [openWindowIds, setOpenWindowIds] = useState<string[]>(
    () => initialRef.current!.openWindowIds
  );
  const [activeNoteId, setActiveNoteId] = useState<string | null>(
    () => initialRef.current!.activeNoteId
  );

  const [windowRects, setWindowRects] = useState<Record<string, FloatingWindowRect>>({});
  const zCounterRef = useRef<number>(10);

  // === UI Chrome & Modals ===
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileView, setMobileView] = useState<MobileView>(() => initialRef.current!.mobileView);
  const [settingsModalTab, setSettingsModalTab] = useState<SettingsTab | null>(null);
  const [exportNote, setExportNote] = useState<StickyNote | null>(null);
  const [showWindowSwitcher, setShowWindowSwitcher] = useState(false);
  const [showRotationModal, setShowRotationModal] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const supportsDocPiP = useMemo(() => isDocumentPiPSupported(), []);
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

  // Persist locally immediately
  useEffect(() => {
    saveLocalNotes(notes);
  }, [notes]);

  useEffect(() => {
    saveLocalSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveOpenWindowIds(openWindowIds);
  }, [openWindowIds]);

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

  useEffect(() => {
    if (!isUnlocked) {
      document.title = 'INotes — Locked';
      return;
    }
    if (!activeNote) {
      document.title = 'INotes — Sticky Note Notepad';
      return;
    }
    const t =
      activeNote.title.trim() ||
      (activeNote.autoTitleNumber > 0 ? `INOTE ${activeNote.autoTitleNumber}` : 'New Note');
    document.title = `${t} — INotes`;
  }, [activeNote, isUnlocked]);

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

  const handleSelectNote = useCallback(
    (noteId: string) => {
      setActiveNoteId(noteId);
      setOpenWindowIds((prev) => (prev.includes(noteId) ? prev : [...prev, noteId]));
      ensureWindowRect(noteId);
      setMobileView('editor');
    },
    [ensureWindowRect]
  );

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

        // Untitled note -> strictly ascending INOTE 1..1000
        if (settings.nextUntitledNumber > MAX_ROTATION_NUMBER) {
          setDraftNote(updatedCandidate);
          setShowRotationModal(true);
          return;
        }

        const assignedNumber = settings.nextUntitledNumber;
        const promoted: StickyNote = {
          ...updatedCandidate,
          title: `INOTE ${assignedNumber}`,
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
            title: `INOTE ${finalNote.autoTitleNumber}`,
          };
        } else if (settings.nextUntitledNumber <= MAX_ROTATION_NUMBER) {
          const assigned = settings.nextUntitledNumber;
          finalNote = {
            ...finalNote,
            title: `INOTE ${assigned}`,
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
        title: 'INOTE 1',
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
      `Reset labeling to INOTE 1${deleteIds.length > 0 ? ` and deleted ${deleteIds.length} numbered notes` : ''}.`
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
    async (note: StickyNote) => {
      try {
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
          showToast(`Floating "${note.title || 'INote'}" above all apps.`);
        } else {
          showToast('Always-on-top pop-out requires a desktop Chromium browser.');
        }
      } catch {
        showToast('Could not open Always-on-Top pop-out window.');
      }
    },
    [settings, handleUpdateNoteById, showToast]
  );

  const handleLockApp = useCallback(() => {
    closeAllPiPWindows();
    setSettingsModalTab(null);
    setExportNote(null);
    setShowWindowSwitcher(false);
    setShowRotationModal(false);
    setIsUnlocked(false);
  }, []);

  // Gate all saved notes behind initial 5-digit PIN setup / unlock & biometric passkey
  if (!isUnlocked) {
    return <PinLockScreen onUnlocked={() => setIsUnlocked(true)} />;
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
    <div className="h-dvh w-screen overflow-hidden bg-[#F6F6F4] text-neutral-900 flex flex-col">
      {/* === TOP BAR (Clean 3-Zone Contract — No Login, No Duplicate New Note Button) === */}
      <header className="pt-safe shrink-0 bg-white/90 backdrop-blur-md border-b border-neutral-200/80 z-30">
        <div className="h-14 px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Brand Wordmark */}
        <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
          <span className="w-7 h-7 rounded-lg bg-amber-400 text-neutral-900 flex items-center justify-center shadow-xs">
            <StickyNoteIcon className="w-4 h-4 stroke-[2.2]" />
          </span>
          <span className="font-display text-lg font-bold tracking-tight text-neutral-900 whitespace-nowrap shrink-0">
            INotes
          </span>
        </div>

        {/* Zone 2: Concise Single-Line Navigation Links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-neutral-600">
          <button
            type="button"
            onClick={() => setShowWindowSwitcher(true)}
            className="hover:text-neutral-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Windows ({openWindowNotes.length})
          </button>
          <button
            type="button"
            onClick={() =>
              updateSettings((prev) => ({
                ...prev,
                stickyAlwaysOnTop: !prev.stickyAlwaysOnTop,
              }))
            }
            className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              settings.stickyAlwaysOnTop
                ? 'text-amber-700 font-semibold'
                : 'hover:text-neutral-900'
            }`}
          >
            Sticky Mode: {settings.stickyAlwaysOnTop ? 'On' : 'Off'}
          </button>
          <button
            type="button"
            onClick={() => setSettingsModalTab('general')}
            className="hover:text-neutral-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Settings
          </button>
          <PWAInstallButton />
        </nav>

        {/* Zone 3: Single Lock Action */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="md:hidden">
            <PWAInstallButton />
          </div>
          <button
            type="button"
            onClick={handleLockApp}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-neutral-800 bg-neutral-100 hover:bg-neutral-200/80 rounded-xl transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Lock</span>
          </button>
        </div>
        </div>
      </header>

      {/* === MAIN WORKSPACE === */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {/* === LEFT SIDEBAR: SAVED NOTES LIST & SORTING === */}
        <aside
          className={`w-full md:w-[320px] lg:w-[340px] shrink-0 bg-white border-r border-neutral-200/80 flex flex-col min-h-0 ${
            mobileView === 'list' ? 'flex' : 'hidden md:flex'
          }`}
        >
          <div className="p-3.5 border-b border-neutral-200/70 space-y-2.5 shrink-0">
            <div className="relative">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search notes, pages, images..."
                aria-label="Search notes"
                className="w-full pl-9 pr-3 py-2 text-sm bg-neutral-100/80 border border-transparent focus:border-amber-500/60 focus:bg-white rounded-xl focus:outline-none transition-colors"
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center p-0.5 bg-neutral-100 rounded-lg border border-neutral-200/60">
                <button
                  type="button"
                  onClick={() => updateSettings((prev) => ({ ...prev, sortBy: 'dateDesc' }))}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    settings.sortBy === 'dateDesc'
                      ? 'bg-white text-neutral-900 shadow-xs'
                      : 'text-neutral-500 hover:text-neutral-800'
                  }`}
                >
                  Newest
                </button>
                <button
                  type="button"
                  onClick={() => updateSettings((prev) => ({ ...prev, sortBy: 'titleAsc' }))}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    settings.sortBy === 'titleAsc'
                      ? 'bg-white text-neutral-900 shadow-xs'
                      : 'text-neutral-500 hover:text-neutral-800'
                  }`}
                >
                  Title A–Z
                </button>
              </div>

              <span className="text-xs text-neutral-400 font-mono tabular-nums">
                {notes.length} {notes.length === 1 ? 'note' : 'notes'}
              </span>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-neutral-100 pb-20 md:pb-4">
            {sortedFilteredNotes.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-sm font-medium text-neutral-700">
                  {searchQuery ? 'No matching notes' : 'No saved notes yet'}
                </p>
                <p className="text-xs text-neutral-500 mt-1 leading-relaxed">
                  {searchQuery
                    ? 'Try a different keyword or clear the search.'
                    : `Start typing on your sticky note — non-blank notes auto-save as INOTE ${Math.min(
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
                    className={`w-full text-left px-4 py-3.5 transition-colors flex items-start gap-3 min-h-[68px] ${
                      isSelected ? 'bg-amber-50/70' : 'hover:bg-neutral-50'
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
                        <span className="text-sm font-semibold text-neutral-900 truncate">
                          {note.title}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0 text-xs text-neutral-400 tabular-nums">
                          {note.pinned && <Pin className="w-3 h-3 text-amber-600" />}
                          <span>{formatShortDate(note.updatedAtMs)}</span>
                        </div>
                      </div>

                      {previewText && (
                        <p className="text-xs text-neutral-600 truncate mt-1">
                          <HighlightedText text={previewText} rules={rules} />
                        </p>
                      )}

                      <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-neutral-400 tabular-nums">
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
                            <span className="text-amber-700 font-medium">Open window</span>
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

        {/* === RIGHT MAIN AREA: REGULAR SHEET OR MULTI-WINDOW STICKY DESK === */}
        <main
          className={`flex-1 min-w-0 min-h-0 flex flex-col relative overflow-hidden ${
            mobileView === 'editor' ? 'flex' : 'hidden md:flex'
          }`}
        >
          {settings.stickyAlwaysOnTop ? (
            <>
              <div className="hidden md:block flex-1 relative overflow-auto sticky-desk-grid">
                {openWindowNotes.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center p-8 text-center">
                    <h2 className="text-lg font-semibold text-neutral-800">
                      Sticky Note Mode Active
                    </h2>
                    <p className="text-sm text-neutral-500 max-w-md mt-1.5 leading-relaxed">
                      Select any saved note from the sidebar or start a new note to open it as an independent floating sticky window.
                    </p>
                    <button
                      type="button"
                      onClick={() => handleCreateNewNote()}
                      className="mt-5 px-5 py-2.5 text-sm font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-xl"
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
                    return (
                      <FloatingStickyWindow
                        key={winNote.id}
                        note={winNote}
                        rect={fallbackRect}
                        settings={settings}
                        isFocused={activeNote?.id === winNote.id}
                        supportsDocPiP={supportsDocPiP}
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
              <div className="hidden md:flex items-center justify-between gap-3 px-4 py-2 bg-white/95 backdrop-blur-md border-t border-neutral-200/80 shrink-0 z-40">
                <div className="flex items-center gap-1.5 overflow-x-auto min-w-0 py-0.5">
                  <button
                    type="button"
                    onClick={() => setShowWindowSwitcher(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-neutral-700 hover:bg-neutral-100 whitespace-nowrap shrink-0"
                  >
                    <Layers className="w-3.5 h-3.5 text-amber-600" />
                    <span>All Windows</span>
                  </button>
                  <span className="h-4 w-px bg-neutral-200 mx-1 shrink-0" />
                  {openWindowNotes.map((wNote) => {
                    const p = PAPER_THEMES[wNote.paperColor] || PAPER_THEMES.butter;
                    const rect = windowRects[wNote.id];
                    const isFocused = activeNote?.id === wNote.id && !rect?.minimized;
                    const title =
                      wNote.title.trim() ||
                      (wNote.autoTitleNumber > 0 ? `INOTE ${wNote.autoTitleNumber}` : 'New Draft');
                    return (
                      <div
                        key={wNote.id}
                        className={`inline-flex items-center gap-1.5 pl-2.5 pr-1 py-1 rounded-lg border text-xs transition-colors shrink-0 ${
                          isFocused
                            ? 'bg-neutral-900 text-white border-neutral-900'
                            : 'bg-neutral-50 text-neutral-700 border-neutral-200 hover:bg-neutral-100'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setActiveNoteId(wNote.id);
                            ensureWindowRect(wNote.id);
                          }}
                          className="inline-flex items-center gap-1.5 max-w-[140px]"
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
                          className="p-0.5 rounded hover:bg-white/20 opacity-70 hover:opacity-100"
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
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 whitespace-nowrap shrink-0"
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
                    <p className="text-sm text-neutral-500">No note open.</p>
                    <button
                      type="button"
                      onClick={() => handleCreateNewNote()}
                      className="mt-4 px-5 py-2.5 text-sm font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-xl"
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
                  />
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                  <h2 className="text-lg font-semibold text-neutral-800">
                    Ready for your next note
                  </h2>
                  <p className="text-sm text-neutral-500 mt-1 max-w-sm">
                    Create a multi-page sticky note with keyboard typing, finger or stylus handwriting, lists, to-dos, 3×10 tables, and image pages.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleCreateNewNote()}
                    className="mt-5 px-5 py-2.5 text-sm font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-xl"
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
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 min-h-14 pb-safe bg-white/95 backdrop-blur-md border-t border-neutral-200 grid grid-cols-4 items-center"
      >
        <button
          type="button"
          onClick={() => setMobileView('list')}
          className={`flex flex-col items-center justify-center py-2 gap-0.5 ${
            mobileView === 'list' ? 'text-amber-700 font-semibold' : 'text-neutral-500'
          }`}
        >
          <StickyNoteIcon className="w-5 h-5" />
          <span className="text-[10px]">Notes</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileView('editor')}
          className={`flex flex-col items-center justify-center py-2 gap-0.5 ${
            mobileView === 'editor' ? 'text-amber-700 font-semibold' : 'text-neutral-500'
          }`}
        >
          <FileText className="w-5 h-5" />
          <span className="text-[10px]">Editor</span>
        </button>

        <button
          type="button"
          onClick={() => setShowWindowSwitcher(true)}
          className="flex flex-col items-center justify-center py-2 gap-0.5 text-neutral-500"
        >
          <Layers className="w-5 h-5" />
          <span className="text-[10px]">Windows ({openWindowNotes.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSettingsModalTab('general')}
          className="flex flex-col items-center justify-center py-2 gap-0.5 text-neutral-500"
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
          activeNote={activeNote}
          numberedNotesCount={numberedNotes.length}
          supportsDocPiP={supportsDocPiP}
          onUpdateSettings={updateSettings}
          onUpdateActiveNote={(updater) => {
            if (activeNote) handleUpdateNoteById(activeNote.id, updater);
          }}
          onOpenRotationManager={() => setShowRotationModal(true)}
          onLockNow={handleLockApp}
          onToast={showToast}
          onClose={() => setSettingsModalTab(null)}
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
          className="fixed bottom-18 md:bottom-6 right-4 sm:right-6 z-[130] px-4 py-2.5 rounded-xl bg-neutral-900 text-white text-xs font-medium shadow-lg"
        >
          {toastMessage}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
