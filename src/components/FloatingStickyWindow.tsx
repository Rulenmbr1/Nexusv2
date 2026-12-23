import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, Maximize2, Minus, PictureInPicture2, Pin, X } from 'lucide-react';
import {
  PAPER_THEMES,
  type FloatingWindowRect,
  type StickyNote,
  type UserSettings,
} from '../types/notes';
import {
  clampTransparency,
  getStickyAppearanceClasses,
  transparencyToOpacity,
} from '../lib/stickyWindows';
import { NoteEditor, type NoteEditorHandle } from './NoteEditor';

type ResizeDirection = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

const TRANSPARENCY_PRESETS = [100, 90, 80, 70, 55];

interface FloatingStickyWindowProps {
  note: StickyNote;
  rect: FloatingWindowRect;
  settings: UserSettings;
  isFocused: boolean;
  supportsDocPiP: boolean;
  transparency?: number;
  pageIndex?: number;
  actionRef?: React.MutableRefObject<NoteEditorHandle | null>;
  onFocus: () => void;
  onMoveResize: (next: Partial<FloatingWindowRect>) => void;
  onTransparencyChange?: (pct: number) => void;
  onPageIndexChange?: (pageIndex: number) => void;
  onReturnToNormalMode?: () => void;
  onCloseWindow: () => void;
  onPopOutPiP: () => void;
  onUpdateNote: (updater: (prev: StickyNote) => StickyNote) => void;
  onToggleStylusOnly: (next: boolean) => void;
  onCreateNewNote: () => void;
  onDeleteNote: (noteId: string) => void;
  onOpenExport: (note: StickyNote) => void;
  onOpenNoteKeywords: (note: StickyNote) => void;
  onOpenPreferences: () => void;
  onOpenWindowSwitcher: () => void;
  onLockApp: () => void;
  onToast: (message: string) => void;
}

export const FloatingStickyWindow: React.FC<FloatingStickyWindowProps> = ({
  note,
  rect,
  settings,
  isFocused,
  supportsDocPiP,
  transparency = 100,
  pageIndex = 0,
  actionRef,
  onFocus,
  onMoveResize,
  onTransparencyChange,
  onPageIndexChange,
  onReturnToNormalMode,
  onCloseWindow,
  onPopOutPiP,
  onUpdateNote,
  onToggleStylusOnly,
  onCreateNewNote,
  onDeleteNote,
  onOpenExport,
  onOpenNoteKeywords,
  onOpenPreferences,
  onOpenWindowSwitcher,
  onLockApp,
  onToast,
}) => {
  const theme = PAPER_THEMES[note.paperColor] || PAPER_THEMES.butter;
  const [altPressed, setAltPressed] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const cleanupDragRef = useRef<(() => void) | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setAltPressed(true);
      if (e.key === 'Escape') setContextMenu(null);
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
      cleanupDragRef.current?.();
      cleanupDragRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!contextMenu) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setContextMenu(null);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [contextMenu]);

  const handleAltDragStart = useCallback(
    (e: React.PointerEvent) => {
      if (!e.altKey || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      setContextMenu(null);
      cleanupDragRef.current?.();
      onFocus();

      const startX = e.clientX;
      const startY = e.clientY;
      const origX = rect.x;
      const origY = rect.y;

      const handleMove = (moveEvent: PointerEvent) => {
        const dx = moveEvent.clientX - startX;
        const dy = moveEvent.clientY - startY;
        onMoveResize({
          x: Math.max(8, origX + dx),
          y: Math.max(8, origY + dy),
        });
      };

      const handleUp = () => {
        window.removeEventListener('pointermove', handleMove);
        window.removeEventListener('pointerup', handleUp);
        window.removeEventListener('pointercancel', handleUp);
        cleanupDragRef.current = null;
      };

      cleanupDragRef.current = handleUp;
      window.addEventListener('pointermove', handleMove);
      window.addEventListener('pointerup', handleUp);
      window.addEventListener('pointercancel', handleUp);
    },
    [onFocus, onMoveResize, rect.x, rect.y]
  );

  const handleResizeStart = useCallback(
    (dir: ResizeDirection, e: React.PointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      setContextMenu(null);
      cleanupDragRef.current?.();
      onFocus();

      const startX = e.clientX;
      const startY = e.clientY;
      const orig = { x: rect.x, y: rect.y, width: rect.width, height: rect.height };

      const handleMove = (moveEvent: PointerEvent) => {
        const dx = moveEvent.clientX - startX;
        const dy = moveEvent.clientY - startY;
        let { x, y, width, height } = orig;

        if (dir.includes('e')) width = Math.max(240, orig.width + dx);
        if (dir.includes('s')) height = Math.max(180, orig.height + dy);
        if (dir.includes('w')) {
          const nextW = Math.max(240, orig.width - dx);
          x = Math.max(8, orig.x + (orig.width - nextW));
          width = nextW;
        }
        if (dir.includes('n')) {
          const nextH = Math.max(180, orig.height - dy);
          y = Math.max(8, orig.y + (orig.height - nextH));
          height = nextH;
        }
        onMoveResize({ x, y, width, height });
      };

      const handleUp = () => {
        window.removeEventListener('pointermove', handleMove);
        window.removeEventListener('pointerup', handleUp);
        window.removeEventListener('pointercancel', handleUp);
        cleanupDragRef.current = null;
      };

      cleanupDragRef.current = handleUp;
      window.addEventListener('pointermove', handleMove);
      window.addEventListener('pointerup', handleUp);
      window.addEventListener('pointercancel', handleUp);
    },
    [onFocus, onMoveResize, rect]
  );

  const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    const selectionText = window.getSelection()?.toString() || '';
    if (!e.shiftKey && selectionText.trim().length > 0) return;

    const target = e.target as HTMLElement | null;
    if (!e.shiftKey && target) {
      const tag = target.tagName.toUpperCase();
      if (tag === 'TEXTAREA' || tag === 'INPUT' || target.isContentEditable) {
        const box = e.currentTarget.getBoundingClientRect();
        const nearBorder =
          e.clientX - box.left <= 14 ||
          e.clientY - box.top <= 14 ||
          box.right - e.clientX <= 14 ||
          box.bottom - e.clientY <= 14;
        if (!nearBorder) return;
      }
    }

    e.preventDefault();
    onFocus();
    const box = e.currentTarget.getBoundingClientRect();
    const relX = Math.max(8, Math.min(e.clientX - box.left, Math.max(8, box.width - 230)));
    const relY = Math.max(8, Math.min(e.clientY - box.top, Math.max(8, box.height - 240)));
    setContextMenu({ x: relX, y: relY });
  };

  if (rect.minimized) return null;

  const appearanceClasses = getStickyAppearanceClasses(settings.stickyWindowAppearance || 'rounded');
  const clampedTransparency = clampTransparency(transparency);

  return (
    <div
      onPointerDown={onFocus}
      onPointerDownCapture={handleAltDragStart}
      onContextMenu={handleContextMenu}
      className={`absolute overflow-hidden flex flex-col border transition-shadow ${appearanceClasses} ${
        isFocused ? 'ring-2 ring-[var(--nx-border-active)]' : ''
      } ${altPressed ? 'cursor-grab' : ''}`}
      style={{
        left: `${rect.x}px`,
        top: `${rect.y}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        zIndex: rect.pinnedOnTop ? 60 + rect.zIndex : 20 + rect.zIndex,
        borderColor: theme.border,
        backgroundColor: theme.bg,
        opacity: transparencyToOpacity(clampedTransparency),
      }}
      aria-label={`Sticky note: ${note.title || 'NeXus Note'}`}
    >
      {/* Keyboard-accessible menu button (hidden until focused via Tab) */}
      <button
        type="button"
        onClick={() => setContextMenu({ x: 10, y: 10 })}
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-[90] focus:px-2.5 focus:py-1 focus:rounded-lg focus:bg-[var(--nx-accent)] focus:text-[var(--nx-accent-fg)] focus:text-xs focus:font-semibold"
      >
        Sticky Note Menu
      </button>

      {/* Pure Frameless Sticky Note Surface */}
      <div className="flex-1 min-h-0 overflow-hidden">
        <NoteEditor
          note={note}
          settings={settings}
          onUpdate={onUpdateNote}
          onToggleStylusOnly={onToggleStylusOnly}
          onCreateNewNote={onCreateNewNote}
          onDelete={onDeleteNote}
          onOpenExport={onOpenExport}
          onOpenNoteKeywords={onOpenNoteKeywords}
          onOpenPreferences={onOpenPreferences}
          onOpenWindowSwitcher={onOpenWindowSwitcher}
          onLockApp={onLockApp}
          onToast={onToast}
          compact
          stickyFrameless
          initialPageIndex={pageIndex}
          onPageIndexChange={onPageIndexChange}
          actionRef={isFocused ? actionRef : undefined}
        />
      </div>

      {/* 8-Direction Perimeter Resize Handles */}
      <div
        aria-hidden="true"
        onPointerDown={(e) => handleResizeStart('n', e)}
        className="absolute top-0 left-2.5 right-2.5 h-1.5 cursor-ns-resize z-30"
      />
      <div
        aria-hidden="true"
        onPointerDown={(e) => handleResizeStart('s', e)}
        className="absolute bottom-0 left-2.5 right-2.5 h-1.5 cursor-ns-resize z-30"
      />
      <div
        aria-hidden="true"
        onPointerDown={(e) => handleResizeStart('w', e)}
        className="absolute left-0 top-2.5 bottom-2.5 w-1.5 cursor-ew-resize z-30"
      />
      <div
        aria-hidden="true"
        onPointerDown={(e) => handleResizeStart('e', e)}
        className="absolute right-0 top-2.5 bottom-2.5 w-1.5 cursor-ew-resize z-30"
      />
      <div
        aria-hidden="true"
        onPointerDown={(e) => handleResizeStart('nw', e)}
        className="absolute top-0 left-0 w-2.5 h-2.5 cursor-nwse-resize z-40"
      />
      <div
        aria-hidden="true"
        onPointerDown={(e) => handleResizeStart('ne', e)}
        className="absolute top-0 right-0 w-2.5 h-2.5 cursor-nesw-resize z-40"
      />
      <div
        aria-hidden="true"
        onPointerDown={(e) => handleResizeStart('sw', e)}
        className="absolute bottom-0 left-0 w-2.5 h-2.5 cursor-nesw-resize z-40"
      />
      <div
        aria-hidden="true"
        onPointerDown={(e) => handleResizeStart('se', e)}
        className="absolute bottom-0 right-0 w-2.5 h-2.5 cursor-nwse-resize z-40"
      />

      {/* Compact Sticky Context Menu */}
      {contextMenu && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Sticky note options"
          className="absolute z-[95] w-56 rounded-xl bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-border)] shadow-2xl py-1.5 text-xs"
          style={{ left: contextMenu.x, top: contextMenu.y }}
        >
          {onReturnToNormalMode && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setContextMenu(null);
                onReturnToNormalMode();
              }}
              className="w-full flex items-center gap-2 px-3 py-2 hover:bg-[var(--nx-hover)] text-left font-medium"
            >
              <Maximize2 className="w-3.5 h-3.5 text-[var(--nx-text-active)]" />
              <span>Return to Normal Mode</span>
            </button>
          )}
          {supportsDocPiP && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setContextMenu(null);
                onPopOutPiP();
              }}
              className="w-full flex items-center gap-2 px-3 py-2 hover:bg-[var(--nx-hover)] text-left"
            >
              <PictureInPicture2 className="w-3.5 h-3.5 text-[var(--nx-text-active)]" />
              <span>Float on Desktop</span>
            </button>
          )}
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={rect.pinnedOnTop}
            onClick={() => {
              onMoveResize({ pinnedOnTop: !rect.pinnedOnTop });
              setContextMenu(null);
            }}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 hover:bg-[var(--nx-hover)] text-left"
          >
            <span className="inline-flex items-center gap-2">
              <Pin className="w-3.5 h-3.5 text-[var(--nx-text-active)]" />
              <span>Always on Top</span>
            </span>
            <span className="font-mono text-[11px]">{rect.pinnedOnTop ? 'On' : 'Off'}</span>
          </button>

          {onTransparencyChange && (
            <div className="px-3 py-2 border-y border-[var(--nx-border)] my-1 space-y-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Eye className="w-3.5 h-3.5 text-[var(--nx-text-active)]" />
                  <span>Transparency</span>
                </span>
                <span className="font-mono text-[11px] text-[var(--nx-text-muted)]">
                  {clampedTransparency}%
                </span>
              </div>
              <input
                type="range"
                min={45}
                max={100}
                step={5}
                value={clampedTransparency}
                aria-label="Sticky note transparency"
                onChange={(e) => onTransparencyChange(Number(e.target.value))}
                className="w-full accent-[var(--nx-accent)] cursor-pointer"
              />
              <div className="flex items-center justify-between gap-1">
                {TRANSPARENCY_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onTransparencyChange(preset)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                      clampedTransparency === preset
                        ? 'bg-[var(--nx-accent)] text-[var(--nx-accent-fg)]'
                        : 'bg-[var(--nx-inactive)] text-[var(--nx-text-inactive)] hover:bg-[var(--nx-hover)]'
                    }`}
                  >
                    {preset}%
                  </button>
                ))}
              </div>
            </div>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setContextMenu(null);
              onMoveResize({ minimized: true });
            }}
            className="w-full flex items-center gap-2 px-3 py-2 hover:bg-[var(--nx-hover)] text-left"
          >
            <Minus className="w-3.5 h-3.5 text-[var(--nx-text-inactive)]" />
            <span>Minimize</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setContextMenu(null);
              onCloseWindow();
            }}
            className="w-full flex items-center gap-2 px-3 py-2 hover:bg-red-500/10 text-red-600 dark:text-red-400 text-left"
          >
            <X className="w-3.5 h-3.5" />
            <span>Close Sticky Note</span>
          </button>
        </div>
      )}
    </div>
  );
};
