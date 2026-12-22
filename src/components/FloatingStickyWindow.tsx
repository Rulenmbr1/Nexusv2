import React, { useEffect, useRef } from 'react';
import {
  GripHorizontal,
  Minus,
  PictureInPicture2,
  Pin,
  X,
} from 'lucide-react';
import {
  PAPER_THEMES,
  type FloatingWindowRect,
  type StickyNote,
  type UserSettings,
} from '../types/notes';
import { NoteEditor } from './NoteEditor';

interface FloatingStickyWindowProps {
  note: StickyNote;
  rect: FloatingWindowRect;
  settings: UserSettings;
  isFocused: boolean;
  supportsDocPiP: boolean;
  onFocus: () => void;
  onMoveResize: (next: Partial<FloatingWindowRect>) => void;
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
  onFocus,
  onMoveResize,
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
  const dragOriginRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);
  const cleanupDragRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cleanupDragRef.current?.();
      cleanupDragRef.current = null;
    };
  }, []);

  const windowTitle =
    note.title.trim() ||
    (note.autoTitleNumber > 0 ? `INOTE ${note.autoTitleNumber}` : 'New INote');

  const handleDragStart = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    cleanupDragRef.current?.();
    onFocus();
    dragOriginRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: rect.x,
      origY: rect.y,
      origW: rect.width,
      origH: rect.height,
    };

    const handleMove = (moveEvent: PointerEvent) => {
      if (!dragOriginRef.current) return;
      const dx = moveEvent.clientX - dragOriginRef.current.startX;
      const dy = moveEvent.clientY - dragOriginRef.current.startY;
      onMoveResize({
        x: Math.max(8, dragOriginRef.current.origX + dx),
        y: Math.max(8, dragOriginRef.current.origY + dy),
      });
    };

    const handleUp = () => {
      dragOriginRef.current = null;
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      cleanupDragRef.current = null;
    };

    cleanupDragRef.current = handleUp;
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  };

  const handleResizeStart = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    cleanupDragRef.current?.();
    onFocus();
    dragOriginRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: rect.x,
      origY: rect.y,
      origW: rect.width,
      origH: rect.height,
    };

    const handleMove = (moveEvent: PointerEvent) => {
      if (!dragOriginRef.current) return;
      const dx = moveEvent.clientX - dragOriginRef.current.startX;
      const dy = moveEvent.clientY - dragOriginRef.current.startY;
      onMoveResize({
        width: Math.max(340, dragOriginRef.current.origW + dx),
        height: Math.max(320, dragOriginRef.current.origH + dy),
      });
    };

    const handleUp = () => {
      dragOriginRef.current = null;
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      cleanupDragRef.current = null;
    };

    cleanupDragRef.current = handleUp;
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  };

  if (rect.minimized) return null;

  return (
    <div
      onPointerDown={onFocus}
      className={`absolute rounded-2xl overflow-hidden flex flex-col border transition-shadow ${
        isFocused ? 'shadow-2xl ring-2 ring-amber-500/70' : 'shadow-lg'
      }`}
      style={{
        left: `${rect.x}px`,
        top: `${rect.y}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        zIndex: rect.pinnedOnTop ? 60 + rect.zIndex : 20 + rect.zIndex,
        borderColor: theme.border,
        backgroundColor: theme.bg,
      }}
    >
      {/* Window Drag Bar */}
      <div
        onPointerDown={handleDragStart}
        className="flex items-center justify-between gap-2 px-3 py-2 border-b cursor-grab active:cursor-grabbing select-none shrink-0"
        style={{
          backgroundColor: theme.headerBg,
          borderColor: theme.border,
          color: theme.text,
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <GripHorizontal className="w-4 h-4 opacity-50 shrink-0" />
          <span className="text-xs font-semibold truncate">{windowTitle}</span>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {supportsDocPiP && (
            <button
              type="button"
              onClick={onPopOutPiP}
              title="Float above all other apps (Always-on-Top Window)"
              className="p-1.5 rounded-md hover:bg-black/10 transition-colors"
            >
              <PictureInPicture2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onMoveResize({ pinnedOnTop: !rect.pinnedOnTop })}
            title={rect.pinnedOnTop ? 'Unpin from top layer' : 'Keep in front of other notes'}
            className={`p-1.5 rounded-md transition-colors ${
              rect.pinnedOnTop ? 'bg-amber-600 text-white' : 'hover:bg-black/10'
            }`}
          >
            <Pin className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onMoveResize({ minimized: true })}
            title="Minimize to window dock"
            className="p-1.5 rounded-md hover:bg-black/10 transition-colors"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onCloseWindow}
            title="Close window"
            className="p-1.5 rounded-md hover:bg-black/10 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Live Note Editor Inside Window */}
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
        />
      </div>

      {/* Bottom-Right Resize Corner */}
      <div
        onPointerDown={handleResizeStart}
        title="Drag to resize sticky note"
        className="absolute bottom-0 right-0 w-5 h-5 cursor-nwse-resize flex items-end justify-end p-1 opacity-45 hover:opacity-90"
      >
        <svg className="w-3 h-3" viewBox="0 0 12 12" fill="none">
          <path
            d="M11 3L3 11M11 7L7 11"
            stroke={theme.text}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      </div>
    </div>
  );
};
