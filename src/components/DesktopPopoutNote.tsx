import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eye, Maximize2, Minus, Pin, X } from 'lucide-react';
import {
  PAPER_THEMES,
  type StickyNote,
  type UserSettings,
} from '../types/notes';
import {
  loadLocalNotes,
  loadLocalSettings,
  saveLocalNotes,
  saveLocalSettings,
} from '../lib/localStore';
import {
  checkLocalOllamaConnection,
  getDesktopBridge,
  getPopoutInitialPageFromHash,
} from '../lib/desktopBridge';
import { applyUIThemeToDocument, resolveUITheme } from '../lib/uiThemes';
import {
  clampTransparency,
  getStickyAppearanceClasses,
  loadStickyWindowsState,
  markStickyWindowClosed,
  transparencyToOpacity,
  upsertStickyWindowState,
} from '../lib/stickyWindows';
import { matchAppShortcutEvent } from '../lib/shortcuts';
import { NoteEditor, type NoteEditorHandle } from './NoteEditor';
import { ExportModal } from './ExportModal';

interface DesktopPopoutNoteProps {
  noteId: string;
}

type ResizeDirection = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

const TRANSPARENCY_PRESETS = [100, 90, 80, 70, 55];

/**
 * Sticky Mode 2.0: Genuinely frameless desktop sticky note window.
 * Hides all outer chrome, toolbars, page tabs, and window decorations — showing ONLY
 * the current note's interactive editing surface in its configured paper color.
 *
 * Controls:
 * - Alt + Drag anywhere: move the sticky window freely without interfering with text selection
 * - Edges & Corners: smooth 8-direction resize with native cursors
 * - Right-click non-editing area (or Shift + Right-Click / Shift+F10): compact Sticky Context Menu
 * - Dedicated NeXus keyboard shortcuts (Ctrl+Alt+S Return to Normal, Ctrl+Alt+P Pin, Ctrl+Alt+W Close,
 *   Ctrl+Alt+Arrows Page Navigation, Ctrl+Alt+A Add Page)
 */
export const DesktopPopoutNote: React.FC<DesktopPopoutNoteProps> = ({ noteId }) => {
  const desktopBridge = useMemo(() => getDesktopBridge(), []);
  const initialHashPage = useMemo(() => getPopoutInitialPageFromHash(), []);
  const initialStickyState = useMemo(() => loadStickyWindowsState()[noteId], [noteId]);

  const [notes, setNotes] = useState<StickyNote[]>(() => loadLocalNotes());
  const [settings, setSettings] = useState<UserSettings>(() => loadLocalSettings());
  const [pageIndex, setPageIndex] = useState<number>(
    () => initialStickyState?.pageIndex ?? initialHashPage
  );
  const [alwaysOnTop, setAlwaysOnTop] = useState<boolean>(
    () => initialStickyState?.alwaysOnTop ?? settings.stickyDefaultAlwaysOnTop ?? true
  );
  const [transparency, setTransparency] = useState<number>(() =>
    clampTransparency(initialStickyState?.transparency ?? settings.stickyDefaultTransparency ?? 100)
  );
  const [altPressed, setAltPressed] = useState(false);
  const [isDraggingWindow, setIsDraggingWindow] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [exportNote, setExportNote] = useState<StickyNote | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const editorActionRef = useRef<NoteEditorHandle | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const contextMenuRef = useRef<HTMLDivElement | null>(null);

  const note = useMemo(() => notes.find((n) => n.id === noteId) || null, [notes, noteId]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Mark sticky state open & apply initial opacity + always-on-top
  useEffect(() => {
    upsertStickyWindowState(
      noteId,
      {
        isOpen: true,
        minimized: false,
        pageIndex,
        alwaysOnTop,
        transparency,
      },
      settings
    );
    if (desktopBridge) {
      void desktopBridge.setCurrentAlwaysOnTop(alwaysOnTop);
      void desktopBridge.setCurrentOpacity(transparencyToOpacity(transparency));
    }
    // Only on mount for this noteId
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noteId]);

  // Live bidirectional sync with main window, other sticky windows, and Quick Capture
  useEffect(() => {
    const refreshNotes = () => setNotes(loadLocalNotes());
    const refreshSettings = () => setSettings(loadLocalSettings());

    const onStorage = (e: StorageEvent) => {
      if (e.key === 'inotes_saved_notes_v1') {
        refreshNotes();
      } else if (e.key === 'inotes_user_settings_v1') {
        refreshSettings();
      }
    };
    window.addEventListener('storage', onStorage);

    const unsubNotes = desktopBridge?.onNotesUpdated?.(() => {
      refreshNotes();
      refreshSettings();
    });

    const unsubBounds = desktopBridge?.onStickyBoundsChanged?.((payload) => {
      if (payload.noteId !== noteId) return;
      upsertStickyWindowState(noteId, {
        x: payload.x,
        y: payload.y,
        width: payload.width,
        height: payload.height,
        isOpen: true,
      });
    });

    const unsubState = desktopBridge?.onStickyStateChanged?.((payload) => {
      if (payload.noteId !== noteId) return;
      upsertStickyWindowState(noteId, { minimized: payload.minimized });
    });

    const unsubPage = desktopBridge?.onStickySetPage?.((payload) => {
      if (payload.noteId !== noteId) return;
      setPageIndex(payload.pageIndex);
      editorActionRef.current?.setPageIndex(payload.pageIndex);
    });

    return () => {
      window.removeEventListener('storage', onStorage);
      unsubNotes?.();
      unsubBounds?.();
      unsubState?.();
      unsubPage?.();
    };
  }, [desktopBridge, noteId]);

  useEffect(() => {
    applyUIThemeToDocument(resolveUITheme(settings.uiTheme, settings.uiMode));
  }, [settings.uiTheme, settings.uiMode]);

  useEffect(() => {
    if (!note) {
      document.title = 'NeXus Sticky Note';
      return;
    }
    const label =
      note.title.trim() ||
      (note.autoTitleNumber > 0 ? `NeXus ${note.autoTitleNumber}` : 'NeXus Note');
    document.title = `${label} — NeXus`;
  }, [note]);

  // Track Alt key for Alt+Drag cursor feedback
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setAltPressed(true);
      if (e.key === 'Escape' && contextMenu) {
        setContextMenu(null);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setAltPressed(false);
    };
    const onBlur = () => setAltPressed(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [contextMenu]);

  // Dismiss compact context menu on outside click
  useEffect(() => {
    if (!contextMenu) return;
    const onOutside = (e: MouseEvent) => {
      if (contextMenuRef.current && !contextMenuRef.current.contains(e.target as Node)) {
        setContextMenu(null);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [contextMenu]);

  const handleUpdateNote = useCallback(
    (updater: (prev: StickyNote) => StickyNote) => {
      setNotes((prev) => {
        const next = prev.map((n) =>
          n.id === noteId ? { ...updater(n), updatedAtMs: Date.now(), isDraft: false } : n
        );
        saveLocalNotes(next);
        void desktopBridge?.broadcastNotesUpdated?.({ noteId, source: 'sticky' });
        return next;
      });
    },
    [noteId, desktopBridge]
  );

  const handlePageIndexChange = useCallback(
    (nextIdx: number) => {
      setPageIndex(nextIdx);
      upsertStickyWindowState(noteId, { pageIndex: nextIdx, isOpen: true });
    },
    [noteId]
  );

  const handleToggleStylusOnly = useCallback(
    (nextVal: boolean) => {
      setSettings((prev) => {
        const updated = { ...prev, handwritingStylusOnly: nextVal };
        saveLocalSettings(updated);
        return updated;
      });
      showToast(nextVal ? 'Stylus Only enabled.' : 'Finger & Stylus enabled.');
    },
    [showToast]
  );

  const handleToggleAlwaysOnTop = useCallback(async () => {
    const next = !alwaysOnTop;
    setAlwaysOnTop(next);
    let confirmed = next;
    if (desktopBridge) {
      confirmed = await desktopBridge.setCurrentAlwaysOnTop(next);
      setAlwaysOnTop(confirmed);
    }
    upsertStickyWindowState(noteId, { alwaysOnTop: confirmed });
    showToast(confirmed ? 'Always on Top: On' : 'Always on Top: Off');
  }, [alwaysOnTop, desktopBridge, noteId, showToast]);

  const handleChangeTransparency = useCallback(
    async (pct: number) => {
      const clamped = clampTransparency(pct);
      setTransparency(clamped);
      upsertStickyWindowState(noteId, { transparency: clamped });
      if (desktopBridge) {
        await desktopBridge.setCurrentOpacity(transparencyToOpacity(clamped));
      }
    },
    [desktopBridge, noteId]
  );

  const handleReturnToNormalMode = useCallback(async () => {
    setContextMenu(null);
    const currentIdx = editorActionRef.current?.getPageIndex() ?? pageIndex;
    const cursorOffset = editorActionRef.current?.getCursorOffset();
    markStickyWindowClosed(noteId);
    if (desktopBridge) {
      await desktopBridge.returnToNormalMode({
        noteId,
        pageIndex: currentIdx,
        cursorOffset,
      });
    } else {
      window.close();
    }
  }, [desktopBridge, noteId, pageIndex]);

  const handleCloseSticky = useCallback(() => {
    setContextMenu(null);
    markStickyWindowClosed(noteId);
    if (desktopBridge) {
      void desktopBridge.windowAction('close');
    } else {
      window.close();
    }
  }, [desktopBridge, noteId]);

  const handleMinimize = useCallback(() => {
    setContextMenu(null);
    upsertStickyWindowState(noteId, { minimized: true });
    if (desktopBridge) {
      void desktopBridge.windowAction('minimize');
    }
  }, [desktopBridge, noteId]);

  // === Alt + Drag Window Movement (never interferes with normal text selection) ===
  const handleAltDragPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!e.altKey || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      setContextMenu(null);
      setIsDraggingWindow(true);

      let lastScreenX = e.screenX;
      let lastScreenY = e.screenY;

      const onMove = (moveEvt: PointerEvent) => {
        const dx = Math.round(moveEvt.screenX - lastScreenX);
        const dy = Math.round(moveEvt.screenY - lastScreenY);
        if (dx === 0 && dy === 0) return;
        lastScreenX = moveEvt.screenX;
        lastScreenY = moveEvt.screenY;
        if (desktopBridge) {
          void desktopBridge.moveCurrentWindowBy({ dx, dy });
        }
      };

      const onUp = () => {
        setIsDraggingWindow(false);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [desktopBridge]
  );

  // === 8-Direction Perimeter Resize Handles ===
  const handleEdgeResizePointerDown = useCallback(
    async (dir: ResizeDirection, e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      setContextMenu(null);
      if (!desktopBridge) return;

      const startBounds = await desktopBridge.getCurrentBounds();
      if (!startBounds) return;
      const startScreenX = e.screenX;
      const startScreenY = e.screenY;

      const onMove = (moveEvt: PointerEvent) => {
        const dx = Math.round(moveEvt.screenX - startScreenX);
        const dy = Math.round(moveEvt.screenY - startScreenY);

        let { x, y, width, height } = startBounds;
        if (dir.includes('e')) {
          width = Math.max(240, startBounds.width + dx);
        }
        if (dir.includes('s')) {
          height = Math.max(180, startBounds.height + dy);
        }
        if (dir.includes('w')) {
          const nextW = Math.max(240, startBounds.width - dx);
          x = startBounds.x + (startBounds.width - nextW);
          width = nextW;
        }
        if (dir.includes('n')) {
          const nextH = Math.max(180, startBounds.height - dy);
          y = startBounds.y + (startBounds.height - nextH);
          height = nextH;
        }

        void desktopBridge.setCurrentBounds({ x, y, width, height });
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [desktopBridge]
  );

  // === Compact Sticky Context Menu (Preserves normal Copy/Paste on selected text) ===
  const openCompactMenuAt = useCallback((clientX: number, clientY: number) => {
    const menuWidth = 224;
    const menuHeight = 250;
    const x = Math.max(8, Math.min(clientX, window.innerWidth - menuWidth - 8));
    const y = Math.max(8, Math.min(clientY, window.innerHeight - menuHeight - 8));
    setContextMenu({ x, y });
  }, []);

  const handleStickyContextMenu = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement | null;
      const selectionText = window.getSelection()?.toString() || '';

      // If Shift is held, ALWAYS open the compact Sticky Context Menu reliably
      if (e.shiftKey) {
        e.preventDefault();
        openCompactMenuAt(e.clientX, e.clientY);
        return;
      }

      // Preserve standard Cut/Copy/Paste editing menu when right-clicking selected text or an active text input
      if (selectionText.trim().length > 0) {
        return;
      }

      if (target) {
        const tag = target.tagName.toUpperCase();
        if (tag === 'TEXTAREA' || tag === 'INPUT' || target.isContentEditable) {
          // Allow right-clicking near the 12px outer border margin to still open Sticky Menu
          const nearBorder =
            e.clientX <= 14 ||
            e.clientY <= 14 ||
            e.clientX >= window.innerWidth - 14 ||
            e.clientY >= window.innerHeight - 14;
          if (!nearBorder) {
            return;
          }
        }
      }

      e.preventDefault();
      openCompactMenuAt(e.clientX, e.clientY);
    },
    [openCompactMenuAt]
  );

  // === Dedicated NeXus Keyboard Shortcuts inside Sticky Window ===
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Shift+F10 opens Sticky Context Menu via keyboard for full accessibility
      if (e.shiftKey && e.key === 'F10') {
        e.preventDefault();
        openCompactMenuAt(16, 16);
        return;
      }

      const matched = matchAppShortcutEvent(e, settings, {
        includeGlobalFallback: !desktopBridge,
      });
      if (!matched) return;

      switch (matched.id) {
        case 'toggleStickyMode':
          e.preventDefault();
          void handleReturnToNormalMode();
          break;
        case 'togglePinSticky':
          e.preventDefault();
          void handleToggleAlwaysOnTop();
          break;
        case 'closeStickyWindow':
          e.preventDefault();
          handleCloseSticky();
          break;
        case 'focusMainWindow':
          e.preventDefault();
          void desktopBridge?.focusMainWindow();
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
        case 'globalQuickCapture':
          e.preventDefault();
          void desktopBridge?.openQuickCapture();
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    settings,
    desktopBridge,
    handleReturnToNormalMode,
    handleToggleAlwaysOnTop,
    handleCloseSticky,
    openCompactMenuAt,
    showToast,
  ]);

  if (!note) {
    return (
      <div className="h-dvh w-screen bg-[var(--nx-surface)] text-[var(--nx-text)] flex flex-col items-center justify-center p-6 text-center">
        <p className="text-sm font-medium">This note is no longer available.</p>
        <button
          type="button"
          onClick={handleCloseSticky}
          className="mt-4 px-4 py-2 text-xs font-medium rounded-lg bg-[var(--nx-accent)] text-[var(--nx-accent-fg)]"
        >
          Close Sticky Window
        </button>
      </div>
    );
  }

  const theme = PAPER_THEMES[note.paperColor] || PAPER_THEMES.butter;
  const appearanceClasses = getStickyAppearanceClasses(settings.stickyWindowAppearance || 'rounded');

  return (
    <div
      onPointerDownCapture={handleAltDragPointerDown}
      onContextMenu={handleStickyContextMenu}
      className={`h-dvh w-screen overflow-hidden flex flex-col relative select-text border ${appearanceClasses} ${
        altPressed ? (isDraggingWindow ? 'cursor-grabbing' : 'cursor-grab') : ''
      }`}
      style={{
        backgroundColor: theme.bg,
        borderColor: theme.border,
        color: theme.text,
      }}
      aria-label={`Sticky note: ${note.title || 'NeXus Note'}`}
    >
      {/* Screen-reader / keyboard-only accessible Sticky Menu trigger (invisible until focused via Tab) */}
      <button
        type="button"
        onClick={() => openCompactMenuAt(12, 12)}
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[120] focus:px-3 focus:py-1.5 focus:rounded-lg focus:bg-[var(--nx-accent)] focus:text-[var(--nx-accent-fg)] focus:text-xs focus:font-semibold focus:shadow-lg"
      >
        Sticky Note Options (Return to Normal Mode · Ctrl+Alt+S)
      </button>

      {/* Pure Frameless Note Surface — NO title bar, NO toolbars, NO tabs, NO outer chrome */}
      <div className="flex-1 min-h-0 overflow-hidden">
        <NoteEditor
          note={note}
          settings={settings}
          onUpdate={handleUpdateNote}
          onToggleStylusOnly={handleToggleStylusOnly}
          onCreateNewNote={() => void desktopBridge?.focusMainWindow()}
          onDelete={() => {
            // Closing a sticky window never deletes; delete only via explicit action
            handleCloseSticky();
          }}
          onOpenExport={(n) => setExportNote(n)}
          onOpenNoteKeywords={() => void handleReturnToNormalMode()}
          onOpenPreferences={() => void handleReturnToNormalMode()}
          onOpenWindowSwitcher={() => void handleReturnToNormalMode()}
          onLockApp={() => {
            if (desktopBridge) void desktopBridge.closeAllStickyWindows();
            handleCloseSticky();
          }}
          onToast={showToast}
          compact
          stickyFrameless
          initialPageIndex={pageIndex}
          onPageIndexChange={handlePageIndexChange}
          actionRef={editorActionRef}
        />
      </div>

      {/* === 8-Direction Subtle Perimeter Resize Handles (Edge-only, prevents accidental editing interference) === */}
      <div
        aria-hidden="true"
        onPointerDown={(e) => void handleEdgeResizePointerDown('n', e)}
        className="fixed top-0 left-2.5 right-2.5 h-1.5 cursor-ns-resize z-40"
      />
      <div
        aria-hidden="true"
        onPointerDown={(e) => void handleEdgeResizePointerDown('s', e)}
        className="fixed bottom-0 left-2.5 right-2.5 h-1.5 cursor-ns-resize z-40"
      />
      <div
        aria-hidden="true"
        onPointerDown={(e) => void handleEdgeResizePointerDown('w', e)}
        className="fixed left-0 top-2.5 bottom-2.5 w-1.5 cursor-ew-resize z-40"
      />
      <div
        aria-hidden="true"
        onPointerDown={(e) => void handleEdgeResizePointerDown('e', e)}
        className="fixed right-0 top-2.5 bottom-2.5 w-1.5 cursor-ew-resize z-40"
      />
      <div
        aria-hidden="true"
        onPointerDown={(e) => void handleEdgeResizePointerDown('nw', e)}
        className="fixed top-0 left-0 w-2.5 h-2.5 cursor-nwse-resize z-50"
      />
      <div
        aria-hidden="true"
        onPointerDown={(e) => void handleEdgeResizePointerDown('ne', e)}
        className="fixed top-0 right-0 w-2.5 h-2.5 cursor-nesw-resize z-50"
      />
      <div
        aria-hidden="true"
        onPointerDown={(e) => void handleEdgeResizePointerDown('sw', e)}
        className="fixed bottom-0 left-0 w-2.5 h-2.5 cursor-nesw-resize z-50"
      />
      <div
        aria-hidden="true"
        onPointerDown={(e) => void handleEdgeResizePointerDown('se', e)}
        className="fixed bottom-0 right-0 w-2.5 h-2.5 cursor-nwse-resize z-50"
      />

      {/* === COMPACT STICKY NOTE CONTEXT MENU === */}
      {contextMenu && (
        <div
          ref={contextMenuRef}
          role="menu"
          aria-label="Sticky note window menu"
          className="fixed z-[110] w-56 rounded-xl bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-border)] shadow-2xl py-1.5 text-xs"
          style={{ left: contextMenu.x, top: contextMenu.y }}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => void handleReturnToNormalMode()}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 hover:bg-[var(--nx-hover)] text-left font-medium transition-colors"
          >
            <span className="inline-flex items-center gap-2">
              <Maximize2 className="w-3.5 h-3.5 text-[var(--nx-text-active)]" />
              <span>Return to Normal Mode</span>
            </span>
          </button>

          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={alwaysOnTop}
            onClick={() => {
              void handleToggleAlwaysOnTop();
              setContextMenu(null);
            }}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 hover:bg-[var(--nx-hover)] text-left transition-colors"
          >
            <span className="inline-flex items-center gap-2">
              <Pin className="w-3.5 h-3.5 text-[var(--nx-text-active)]" />
              <span>Always on Top</span>
            </span>
            <span
              className={`font-mono text-[11px] font-semibold ${
                alwaysOnTop ? 'text-[var(--nx-text-active)]' : 'text-[var(--nx-text-muted)]'
              }`}
            >
              {alwaysOnTop ? 'On' : 'Off'}
            </span>
          </button>

          {/* Transparency Presets & Slider */}
          <div className="px-3 py-2 border-y border-[var(--nx-border)] my-1 space-y-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Eye className="w-3.5 h-3.5 text-[var(--nx-text-active)]" />
                <span>Transparency</span>
              </span>
              <span className="font-mono text-[11px] text-[var(--nx-text-muted)] tabular-nums">
                {transparency}%
              </span>
            </div>
            <input
              type="range"
              min={45}
              max={100}
              step={5}
              value={transparency}
              aria-label="Sticky note opacity"
              onChange={(e) => void handleChangeTransparency(Number(e.target.value))}
              className="w-full accent-[var(--nx-accent)] cursor-pointer"
            />
            <div className="flex items-center justify-between gap-1">
              {TRANSPARENCY_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => void handleChangeTransparency(preset)}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums transition-colors ${
                    transparency === preset
                      ? 'bg-[var(--nx-accent)] text-[var(--nx-accent-fg)]'
                      : 'bg-[var(--nx-inactive)] text-[var(--nx-text-inactive)] hover:bg-[var(--nx-hover)]'
                  }`}
                >
                  {preset}%
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            role="menuitem"
            onClick={handleMinimize}
            className="w-full flex items-center gap-2 px-3 py-2 hover:bg-[var(--nx-hover)] text-left transition-colors"
          >
            <Minus className="w-3.5 h-3.5 text-[var(--nx-text-inactive)]" />
            <span>Minimize</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={handleCloseSticky}
            className="w-full flex items-center gap-2 px-3 py-2 hover:bg-red-500/10 text-red-600 dark:text-red-400 text-left transition-colors"
          >
            <X className="w-3.5 h-3.5" />
            <span>Close Sticky Note</span>
          </button>
        </div>
      )}

      {exportNote && (
        <ExportModal
          note={exportNote}
          settings={settings}
          onClose={() => setExportNote(null)}
          onToast={showToast}
        />
      )}

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-2.5 right-2.5 z-[120] px-2.5 py-1 rounded-lg bg-neutral-900/90 text-white text-[11px] font-medium shadow-lg pointer-events-none"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
};
