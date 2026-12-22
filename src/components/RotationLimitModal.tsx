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
      className="fixed inset-0 z-[110] bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full sm:max-w-xl bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-neutral-200 overflow-hidden flex flex-col max-h-[88vh]"
      >
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-neutral-200">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0 mt-0.5">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-neutral-900">
                INOTE 1000 Rotation Reached
              </h2>
              <p className="text-sm text-neutral-600 mt-1 leading-relaxed">
                Untitled numbering has reached <span className="font-mono font-medium">INOTE 1000</span>. Edit the title of any numbered note below to keep it, or reset labeling back to <span className="font-mono font-medium">INOTE 1</span> and delete the remaining numbered notes.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-neutral-500 hover:bg-neutral-100 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
          {/* Option A: Give the current unsaved note a custom title right now */}
          {pendingDraftNoteId && onTitleCurrentDraft && (
            <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200">
              <h3 className="text-sm font-semibold text-neutral-900">
                Keep your current note without resetting yet
              </h3>
              <p className="text-xs text-neutral-500 mt-0.5">
                Enter a custom title for the note you are currently writing so it auto-saves immediately.
              </p>
              <div className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={newNoteTitle}
                  onChange={(e) => setNewNoteTitle(e.target.value)}
                  placeholder="Enter custom title for new note..."
                  className="flex-1 px-3 py-2 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
                <button
                  type="button"
                  disabled={!newNoteTitle.trim()}
                  onClick={() => {
                    onTitleCurrentDraft(newNoteTitle.trim());
                    setNewNoteTitle('');
                  }}
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-neutral-900 text-white hover:bg-neutral-800 disabled:opacity-40 whitespace-nowrap"
                >
                  Save with Title
                </button>
              </div>
            </div>
          )}

          {/* Option B: Review still-saved numbered notes from this rotation */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-sm font-semibold text-neutral-900">
                Numbered notes from this rotation ({numberedNotes.length})
              </h3>
              <span className="text-xs text-neutral-500">
                Rename any note to keep it safe
              </span>
            </div>

            {numberedNotes.length === 0 ? (
              <p className="text-sm text-neutral-500 py-6 text-center border border-dashed border-neutral-200 rounded-xl">
                No numbered INOTE notes remain. You can safely reset labeling back to INOTE 1.
              </p>
            ) : (
              <div className="divide-y divide-neutral-200/80 border border-neutral-200 rounded-xl overflow-hidden">
                {numberedNotes.map((n) => {
                  const p = PAPER_THEMES[n.paperColor] || PAPER_THEMES.butter;
                  const edited = draftTitles[n.id] ?? '';
                  return (
                    <div
                      key={n.id}
                      className="p-3 bg-white flex flex-col sm:flex-row sm:items-center gap-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 sm:w-44 shrink-0">
                        <span
                          className="w-3.5 h-3.5 rounded-xs border shrink-0"
                          style={{ backgroundColor: p.swatch, borderColor: p.border }}
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-mono font-semibold text-neutral-900 truncate">
                            {n.title}
                          </div>
                          <div className="text-xs text-neutral-500 truncate">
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
                          className="flex-1 px-3 py-1.5 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                        <button
                          type="button"
                          disabled={!edited.trim()}
                          onClick={() => handleKeepNote(n.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-35 whitespace-nowrap min-h-[34px]"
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

        {/* Footer Actions */}
        <div className="px-6 py-4 bg-neutral-50 border-t border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 text-sm font-medium text-neutral-700 hover:bg-neutral-200/70 rounded-xl transition-colors"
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
                  Delete {numberedNotes.length} Numbered &amp; Reset to INOTE 1
                </span>
              </>
            ) : (
              <>
                <RotateCcw className="w-4 h-4" />
                <span>Reset Labeling to INOTE 1</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
