import React from 'react';
import { Layers, PictureInPicture2, Plus, X } from 'lucide-react';
import {
  PAPER_THEMES,
  getNotePreviewSnippet,
  getNotePrimaryType,
  type StickyNote,
} from '../types/notes';

interface WindowSwitcherModalProps {
  openNotes: StickyNote[];
  activeNoteId: string | null;
  stickyAlwaysOnTop: boolean;
  supportsDocPiP: boolean;
  onFocusWindow: (noteId: string) => void;
  onCloseWindow: (noteId: string) => void;
  onPopOutPiP: (note: StickyNote) => void;
  onCreateNewWindow: () => void;
  onClose: () => void;
}

export const WindowSwitcherModal: React.FC<WindowSwitcherModalProps> = ({
  openNotes,
  activeNoteId,
  stickyAlwaysOnTop,
  supportsDocPiP,
  onFocusWindow,
  onCloseWindow,
  onPopOutPiP,
  onCreateNewWindow,
  onClose,
}) => {
  return (
    <div
      className="fixed inset-0 z-[105] bg-neutral-950/65 backdrop-blur-md flex flex-col"
      onClick={onClose}
    >
      {/* Top Switcher Bar */}
      <div
        className="flex items-center justify-between px-6 py-4 text-white border-b border-white/10"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5">
          <Layers className="w-5 h-5 text-[var(--nx-text-active)]" />
          <h2 className="text-base font-semibold tracking-tight">
            Open NeXus Windows ({openNotes.length})
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              onCreateNewWindow();
              onClose();
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl bg-[var(--nx-accent)] hover:bg-[var(--nx-accent-hover)] text-[var(--nx-accent-fg)] transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>New Note</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close switcher"
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* App Switcher Card Deck */}
      <div
        className="flex-1 overflow-y-auto p-6 sm:p-10"
        onClick={(e) => e.stopPropagation()}
      >
        {openNotes.length === 0 ? (
          <div className="max-w-md mx-auto text-center text-neutral-300 mt-16">
            <p className="text-base font-medium">No open note windows yet</p>
            <p className="text-sm text-neutral-400 mt-1">
              Open any saved note or create a new note to see its dedicated window here.
            </p>
          </div>
        ) : (
          <div className="max-w-6xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {openNotes.map((note) => {
              const theme = PAPER_THEMES[note.paperColor] || PAPER_THEMES.butter;
              const isActive = note.id === activeNoteId;
              const title =
                note.title.trim() ||
                (note.autoTitleNumber > 0 ? `NeXus ${note.autoTitleNumber}` : 'New Draft');

              const snippet = getNotePreviewSnippet(note) || 'Blank note';
              const primaryType = getNotePrimaryType(note);

              return (
                <div
                  key={note.id}
                  onClick={() => {
                    onFocusWindow(note.id);
                    onClose();
                  }}
                  className={`group cursor-pointer rounded-2xl overflow-hidden border transition-all duration-150 hover:-translate-y-1 flex flex-col h-64 shadow-lg ${
                    isActive
                      ? 'ring-2 ring-[var(--nx-border-active)] border-[var(--nx-border-active)]'
                      : 'border-white/15'
                  }`}
                  style={{
                    backgroundColor: theme.bg,
                    color: theme.text,
                  }}
                >
                  {/* Miniature Window Title Bar */}
                  <div
                    className="flex items-center justify-between gap-2 px-4 py-2.5 border-b shrink-0"
                    style={{
                      backgroundColor: theme.headerBg,
                      borderColor: theme.border,
                    }}
                  >
                    <span className="text-sm font-semibold truncate">{title}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {stickyAlwaysOnTop && supportsDocPiP && (
                        <button
                          type="button"
                          title="Float above all other apps"
                          onClick={(e) => {
                            e.stopPropagation();
                            onPopOutPiP(note);
                            onClose();
                          }}
                          className="p-1.5 rounded-lg hover:bg-black/10 transition-colors"
                        >
                          <PictureInPicture2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        title="Close window"
                        aria-label={`Close ${title} window`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onCloseWindow(note.id);
                        }}
                        className="p-1.5 rounded-lg hover:bg-black/10 transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Miniature Window Content Preview */}
                  <div className="p-4 flex-1 overflow-hidden flex flex-col justify-between">
                    <p className="text-sm leading-relaxed line-clamp-5 whitespace-pre-wrap opacity-90">
                      {snippet}
                    </p>
                    <div
                      className="pt-3 border-t text-xs flex items-center justify-between tabular-nums"
                      style={{ borderColor: theme.border, color: theme.mutedText }}
                    >
                      <span>
                        {primaryType === 'todo'
                          ? 'To-Do'
                          : primaryType === 'table'
                            ? 'Table'
                            : primaryType === 'list'
                              ? 'List'
                              : 'Note'}{' '}
                        · {note.pages.length} {note.pages.length === 1 ? 'page' : 'pages'}
                      </span>
                      <span>
                        {new Date(note.updatedAtMs).toLocaleDateString([], {
                          month: 'short',
                          day: 'numeric',
                        })}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
