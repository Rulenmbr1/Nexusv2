import React, { useState } from 'react';
import { AlertTriangle, Check, RotateCcw, Trash2, X } from 'lucide-react';
import {
  PAPER_THEMES,
  getNotePreviewSnippet,
  getNotePrimaryType,
  type StickyNote,
} from '../types/notes';

interface RotationLimitModalProps {
  numberedNotes: StickyNote[];
  pendingDraftNoteId: string | null;
  onRenameToKeep: (noteId: string, newTitle: string) => void;
  onResetAndDeleteNumbered: () => void;
  onTitleCurrentDraft?: (customTitle: string) => void;
  onClose: () => void;
}

export const RotationLimitModal: React.FC<RotationLimitModalProps> = ({
  numberedNotes,
  pendingDraftNoteId,
  onRenameToKeep,
  onResetAndDeleteNumbered,
  onTitleCurrentDraft,
  onClose,
}) => {
  const [draftTitles, setDraftTitles] = useState<Record<string, string>>({});
  const [newNoteTitle, setNewNoteTitle] = useState('');

  const handleKeepNote = (noteId: string) => {
    const val = (draftTitles[noteId] || '').trim();
    if (!val) return;
    onRenameToKeep(noteId, val);
    setDraftTitles((prev) => {
      const next = { ...prev };
      delete next[noteId];
      return next;
    });
  };

  return (
    <div
      className="fixed inset-0 z-[110] bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-xl bg-[var(--nx-surface)] text-[var(--nx-text)] rounded-t-3xl sm:rounded-2xl shadow-2xl border border-[var(--nx-border)] overflow-hidden flex flex-col max-h-[88vh]">
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-[var(--nx-border)]">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--nx-active-soft)] text-[var(--nx-text-active)] flex items-center justify-center shrink-0 mt-0.5">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-[var(--nx-text)]">
                NeXus 1000 Rotation Reached
              </h2>
              <p className="text-sm text-[var(--nx-text-inactive)] mt-1 leading-relaxed">
                Untitled numbering has reached <span className="font-mono font-medium">NeXus 1000</span>. Edit the title of any numbered note below to keep it, or reset labeling back to <span className="font-mono font-medium">NeXus 1</span> and delete the remaining numbered notes.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[var(--nx-text-inactive)] hover:bg-[var(--nx-hover)] hover:text-[var(--nx-text)] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
          {pendingDraftNoteId && onTitleCurrentDraft && (
            <div className="p-4 rounded-xl bg-[var(--nx-inactive)] border border-[var(--nx-border)]">
              <h3 className="text-sm font-semibold text-[var(--nx-text)]">
                Keep your current note without resetting yet
              </h3>
              <p className="text-xs text-[var(--nx-text-muted)] mt-0.5">
                Enter a custom title for the note you are currently writing so it auto-saves immediately.
              </p>
              <div className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={newNoteTitle}
                  onChange={(e) => setNewNoteTitle(e.target.value)}
                  placeholder="Enter custom title for new note..."
                  className="flex-1 px-3 py-2 text-sm bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-border)] rounded-lg focus:outline-none focus:border-[var(--nx-border-active)]"
                />
                <button
                  type="button"
                  disabled={!newNoteTitle.trim()}
                  onClick={() => {
                    onTitleCurrentDraft(newNoteTitle.trim());
                    setNewNoteTitle('');
                  }}
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-[var(--nx-accent)] text-[var(--nx-accent-fg)] hover:bg-[var(--nx-accent-hover)] disabled:opacity-40 whitespace-nowrap"
                >
                  Save with Title
                </button>
              </div>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-sm font-semibold text-[var(--nx-text)]">
                Numbered notes from this rotation ({numberedNotes.length})
              </h3>
              <span className="text-xs text-[var(--nx-text-muted)]">
                Rename any note to keep it safe
              </span>
            </div>

            {numberedNotes.length === 0 ? (
              <p className="text-sm text-[var(--nx-text-muted)] py-6 text-center border border-dashed border-[var(--nx-border)] rounded-xl">
                No numbered NeXus notes remain. You can safely reset labeling back to NeXus 1.
              </p>
            ) : (
              <div className="divide-y divide-[var(--nx-border)] border border-[var(--nx-border)] rounded-xl overflow-hidden">
                {numberedNotes.map((n) => {
                  const p = PAPER_THEMES[n.paperColor] || PAPER_THEMES.butter;
                  const edited = draftTitles[n.id] ?? '';
                  return (
                    <div
                      key={n.id}
                      className="p-3 bg-[var(--nx-surface)] flex flex-col sm:flex-row sm:items-center gap-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 sm:w-44 shrink-0">
                        <span
                          className="w-3.5 h-3.5 rounded-xs border shrink-0"
                          style={{ backgroundColor: p.swatch, borderColor: p.border }}
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-mono font-semibold text-[var(--nx-text)] truncate">
                            {n.title}
                          </div>
                          <div className="text-xs text-[var(--nx-text-muted)] truncate">
                            {getNotePreviewSnippet(n).slice(0, 36) || `${getNotePrimaryType(n)} note`}
                          </div>
                        </div>
                      </div>

                      <div className="flex-1 flex items-center gap-2">
                        <input
                          type="text"
                          value={edited}
                          onChange={(e) =>
                            setDraftTitles((prev) => ({ ...prev, [n.id]: e.target.value }))
                          }
                          placeholder="New title to keep..."
                          className="flex-1 px-3 py-1.5 text-sm bg-[var(--nx-inactive)] text-[var(--nx-text)] border border-[var(--nx-border)] rounded-lg focus:outline-none focus:border-[var(--nx-border-active)]"
                        />
                        <button
                          type="button"
                          disabled={!edited.trim()}
                          onClick={() => handleKeepNote(n.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-[var(--nx-accent)] text-[var(--nx-accent-fg)] hover:bg-[var(--nx-accent-hover)] disabled:opacity-35 whitespace-nowrap min-h-[34px]"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Keep</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="px-6 py-4 bg-[var(--nx-inactive)] border-t border-[var(--nx-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 text-sm font-medium text-[var(--nx-text-inactive)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-hover)] rounded-xl transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onResetAndDeleteNumbered}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-red-600 hover:bg-red-700 rounded-xl transition-colors"
          >
            {numberedNotes.length > 0 ? (
              <>
                <Trash2 className="w-4 h-4" />
                <span>
                  Delete {numberedNotes.length} Numbered &amp; Reset to NeXus 1
                </span>
              </>
            ) : (
              <>
                <RotateCcw className="w-4 h-4" />
                <span>Reset Labeling to NeXus 1</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
