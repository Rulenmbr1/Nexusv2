import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ClipboardPaste,
  FilePlus2,
  FolderInput,
  Image as ImageIcon,
  Trash2,
  X,
} from 'lucide-react';
import type { ContentNotePage, StickyNote, UserSettings } from '../types/notes';
import {
  loadLocalNotes,
  loadLocalSettings,
  saveLocalNotes,
  saveLocalSettings,
} from '../lib/localStore';
import { deleteImageDataUrl, processImageBlob, readClipboardImage } from '../lib/imageStore';
import { getDesktopBridge } from '../lib/desktopBridge';
import { applyUIThemeToDocument, resolveUITheme } from '../lib/uiThemes';
import {
  applyQuickCaptureSubmission,
  hasQuickCaptureContent,
  sanitizeCapturedText,
  type QuickCaptureImageAttachment,
} from '../lib/quickCapture';
import { NeXusLogo } from './NeXusLogo';

interface QuickCaptureWindowProps {
  /** True when rendered inside the dedicated frameless Electron Quick Capture window */
  standalone?: boolean;
  /** Optional active note ID from main window (used when default destination is 'lastActive') */
  activeNoteId?: string | null;
  onSaved?: (savedNoteId: string, savedPageIndex: number) => void;
  onClose?: () => void;
}

export const QuickCaptureWindow: React.FC<QuickCaptureWindowProps> = ({
  standalone = false,
  activeNoteId = null,
  onSaved,
  onClose,
}) => {
  const desktopBridge = useMemo(() => getDesktopBridge(), []);
  const [notes, setNotes] = useState<StickyNote[]>(() => loadLocalNotes());
  const [settings, setSettings] = useState<UserSettings>(() => loadLocalSettings());

  const resolveInitialModeAndTarget = useCallback(
    (currentNotes: StickyNote[], currentSettings: UserSettings) => {
      if (currentNotes.length === 0 || currentSettings.quickCaptureDefaultDestination === 'new') {
        return { mode: 'new' as const, targetNoteId: currentNotes[0]?.id || '' };
      }
      if (
        currentSettings.quickCaptureDefaultDestination === 'specific' &&
        currentSettings.quickCaptureTargetNoteId &&
        currentNotes.some((n) => n.id === currentSettings.quickCaptureTargetNoteId)
      ) {
        return { mode: 'append' as const, targetNoteId: currentSettings.quickCaptureTargetNoteId };
      }
      const preferred =
        (activeNoteId && currentNotes.some((n) => n.id === activeNoteId) && activeNoteId) ||
        currentNotes[0]?.id ||
        '';
      return { mode: preferred ? ('append' as const) : ('new' as const), targetNoteId: preferred };
    },
    [activeNoteId]
  );

  const initialDest = useMemo(
    () => resolveInitialModeAndTarget(notes, settings),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [mode, setMode] = useState<'new' | 'append'>(initialDest.mode);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [images, setImages] = useState<QuickCaptureImageAttachment[]>([]);
  const [targetNoteId, setTargetNoteId] = useState<string>(initialDest.targetNoteId);
  const [targetPageId, setTargetPageId] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Sync theme when standalone
  useEffect(() => {
    if (standalone) {
      applyUIThemeToDocument(resolveUITheme(settings.uiTheme, settings.uiMode));
    }
  }, [standalone, settings.uiTheme, settings.uiMode]);

  const resetCaptureForm = useCallback(
    (freshNotes: StickyNote[], freshSettings: UserSettings) => {
      const nextDest = resolveInitialModeAndTarget(freshNotes, freshSettings);
      setMode(nextDest.mode);
      setTargetNoteId(nextDest.targetNoteId);
      setTitle('');
      setText('');
      setImages([]);
      setError(null);
      setConfirmDiscard(false);
      requestAnimationFrame(() => {
        textareaRef.current?.focus();
      });
    },
    [resolveInitialModeAndTarget]
  );

  // Refresh notes & focus textarea each time Quick Capture is summoned
  useEffect(() => {
    requestAnimationFrame(() => textareaRef.current?.focus());

    const refresh = () => {
      const freshNotes = loadLocalNotes();
      const freshSettings = loadLocalSettings();
      setNotes(freshNotes);
      setSettings(freshSettings);
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === 'inotes_saved_notes_v1' || e.key === 'inotes_user_settings_v1') {
        refresh();
      }
    };
    window.addEventListener('storage', onStorage);

    const unsubOpened = desktopBridge?.onQuickCaptureOpened?.(() => {
      const freshNotes = loadLocalNotes();
      const freshSettings = loadLocalSettings();
      setNotes(freshNotes);
      setSettings(freshSettings);
      setConfirmDiscard(false);
      setError(null);
      if (!hasQuickCaptureContent(title, text, images)) {
        const dest = resolveInitialModeAndTarget(freshNotes, freshSettings);
        setMode(dest.mode);
        setTargetNoteId(dest.targetNoteId);
      }
      requestAnimationFrame(() => textareaRef.current?.focus());
    });

    const unsubNotes = desktopBridge?.onNotesUpdated?.(() => refresh());

    return () => {
      window.removeEventListener('storage', onStorage);
      unsubOpened?.();
      unsubNotes?.();
    };
  }, [desktopBridge, resolveInitialModeAndTarget, title, text, images]);

  const selectedNote = useMemo(
    () => notes.find((n) => n.id === targetNoteId) || null,
    [notes, targetNoteId]
  );

  const selectedNoteContentPages = useMemo<Array<{ page: ContentNotePage; index: number }>>(() => {
    if (!selectedNote) return [];
    const list: Array<{ page: ContentNotePage; index: number }> = [];
    selectedNote.pages.forEach((p, idx) => {
      if (p.kind === 'content') list.push({ page: p, index: idx });
    });
    return list;
  }, [selectedNote]);

  // Keep targetPageId valid whenever selected note changes
  useEffect(() => {
    if (mode !== 'append') return;
    if (!selectedNote) {
      setTargetPageId('');
      return;
    }
    const stillValid =
      targetPageId === '__new_page__' ||
      selectedNoteContentPages.some((entry) => entry.page.id === targetPageId);
    if (!stillValid) {
      setTargetPageId(selectedNoteContentPages[0]?.page.id || '__new_page__');
    }
  }, [mode, selectedNote, selectedNoteContentPages, targetPageId]);

  const finishClose = useCallback(() => {
    setConfirmDiscard(false);
    setError(null);
    if (standalone && desktopBridge) {
      void desktopBridge.closeQuickCapture();
    } else if (onClose) {
      onClose();
    } else if (standalone) {
      window.close();
    }
  }, [standalone, desktopBridge, onClose]);

  const discardAndClose = useCallback(() => {
    // Clean up any uncommitted temporary images stored in IndexedDB
    images.forEach((img) => {
      void deleteImageDataUrl(img.imageId);
    });
    resetCaptureForm(notes, settings);
    finishClose();
  }, [images, notes, settings, resetCaptureForm, finishClose]);

  const requestClose = useCallback(() => {
    if (hasQuickCaptureContent(title, text, images)) {
      setConfirmDiscard(true);
      return;
    }
    finishClose();
  }, [title, text, images, finishClose]);

  const attachBlob = useCallback(async (blob: Blob, fallbackName = 'Clipboard Image') => {
    try {
      setError(null);
      const { meta, dataUrl } = await processImageBlob(blob, fallbackName);
      setImages((prev) => [
        ...prev,
        {
          imageId: meta.id,
          name: meta.name,
          width: meta.width,
          height: meta.height,
          dataUrl,
          createdAt: meta.createdAt,
        },
      ]);
    } catch {
      setError('Could not read that image format. Try PNG, JPEG, WebP, or GIF.');
    }
  }, []);

  const handlePaste = useCallback(
    (e: React.ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            void attachBlob(blob, blob.name || 'Clipboard Image');
            return;
          }
        }
      }
      // Sanitize pasted plain text so scripts are never inserted or executed
      const plain = e.clipboardData?.getData('text/plain');
      if (plain && (/<script/i.test(plain) || /javascript\s*:/i.test(plain))) {
        e.preventDefault();
        const safe = sanitizeCapturedText(plain);
        const target = e.target as HTMLTextAreaElement | HTMLInputElement;
        if (target && typeof target.selectionStart === 'number') {
          const start = target.selectionStart;
          const end = target.selectionEnd ?? start;
          if (target === textareaRef.current) {
            setText((prev) => prev.slice(0, start) + safe + prev.slice(end));
          } else {
            setTitle((prev) => (prev.slice(0, start) + safe + prev.slice(end)).slice(0, 140));
          }
        }
      }
    },
    [attachBlob]
  );

  const handlePasteImageButton = async () => {
    try {
      const clip = await readClipboardImage();
      if (clip) {
        setImages((prev) => [
          ...prev,
          {
            imageId: clip.meta.id,
            name: clip.meta.name,
            width: clip.meta.width,
            height: clip.meta.height,
            dataUrl: clip.dataUrl,
            createdAt: clip.meta.createdAt,
          },
        ]);
        setError(null);
        return;
      }
      fileInputRef.current?.click();
    } catch {
      fileInputRef.current?.click();
    }
  };

  const handleRemoveImage = (imageId: string) => {
    setImages((prev) => prev.filter((img) => img.imageId !== imageId));
    void deleteImageDataUrl(imageId);
  };

  const handleSave = useCallback(() => {
    if (saving) return;
    setError(null);
    setSaving(true);
    try {
      const latestNotes = loadLocalNotes();
      const latestSettings = loadLocalSettings();

      const result = applyQuickCaptureSubmission(latestNotes, latestSettings, {
        mode,
        title,
        text,
        images,
        targetNoteId: mode === 'append' ? targetNoteId : undefined,
        targetPageId: mode === 'append' ? targetPageId : undefined,
      });

      if (!result.ok || !result.nextNotes || !result.nextSettings || !result.savedNoteId) {
        setError(result.error || 'Could not save captured content. Your content was kept intact.');
        setSaving(false);
        return;
      }

      // Persist synchronously and verify storage write didn't throw
      const serialized = JSON.stringify(result.nextNotes.filter((n) => !n.isDraft));
      localStorage.setItem('inotes_saved_notes_v1', serialized);
      saveLocalNotes(result.nextNotes);
      saveLocalSettings(result.nextSettings);

      setNotes(result.nextNotes);
      setSettings(result.nextSettings);
      void desktopBridge?.broadcastNotesUpdated?.({
        noteId: result.savedNoteId,
        source: 'quick-capture',
      });

      const savedId = result.savedNoteId;
      const savedPage = result.savedPageIndex ?? 0;

      // Reset form cleanly (images are now owned by the saved note — do NOT delete them!)
      const nextDest = resolveInitialModeAndTarget(result.nextNotes, result.nextSettings);
      setMode(nextDest.mode);
      setTargetNoteId(nextDest.targetNoteId);
      setTitle('');
      setText('');
      setImages([]);
      setConfirmDiscard(false);
      setSaving(false);

      onSaved?.(savedId, savedPage);
      finishClose();
    } catch {
      setError('Failed to save to local storage. Your captured content has been preserved — try again.');
      setSaving(false);
    }
  }, [
    saving,
    mode,
    title,
    text,
    images,
    targetNoteId,
    targetPageId,
    desktopBridge,
    resolveInitialModeAndTarget,
    onSaved,
    finishClose,
  ]);

  // Keyboard-first shortcuts inside Quick Capture: Ctrl+Enter saves, Esc prompts/closes
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (confirmDiscard) {
          setConfirmDiscard(false);
        } else {
          requestClose();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        handleSave();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmDiscard, requestClose, handleSave]);

  const canSave = hasQuickCaptureContent(title, text, images) && !saving;

  const content = (
    <div
      onPaste={handlePaste}
      className={`w-full flex flex-col bg-[var(--nx-surface)] text-[var(--nx-text)] overflow-hidden ${
        standalone
          ? 'h-dvh rounded-xl border border-[var(--nx-border)] shadow-2xl'
          : 'max-w-xl rounded-2xl border border-[var(--nx-border)] shadow-2xl max-h-[85vh]'
      }`}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f && f.type.startsWith('image/')) void attachBlob(f, f.name);
          e.target.value = '';
        }}
      />

      {/* Compact Draggable Header */}
      <div className="electron-drag flex items-center justify-between gap-3 px-4 py-2.5 border-b border-[var(--nx-border)] bg-[var(--nx-inactive)] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <NeXusLogo size="sm" />
          <span className="text-sm font-semibold text-[var(--nx-text)] truncate">
            Quick Capture
          </span>
        </div>

        {/* Mode Switcher: New Note vs Append to Existing */}
        <div className="electron-no-drag flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center p-0.5 bg-[var(--nx-bg)] border border-[var(--nx-border)] rounded-lg text-xs">
            <button
              type="button"
              onClick={() => setMode('new')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors ${
                mode === 'new'
                  ? 'bg-[var(--nx-accent)] text-[var(--nx-accent-fg)]'
                  : 'text-[var(--nx-text-inactive)] hover:text-[var(--nx-text)]'
              }`}
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>New Note</span>
            </button>
            <button
              type="button"
              disabled={notes.length === 0}
              onClick={() => {
                setMode('append');
                if (!targetNoteId && notes[0]) setTargetNoteId(notes[0].id);
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors disabled:opacity-40 ${
                mode === 'append'
                  ? 'bg-[var(--nx-accent)] text-[var(--nx-accent-fg)]'
                  : 'text-[var(--nx-text-inactive)] hover:text-[var(--nx-text)]'
              }`}
            >
              <FolderInput className="w-3.5 h-3.5" />
              <span>Append</span>
            </button>
          </div>

          <button
            type="button"
            onClick={requestClose}
            aria-label="Close Quick Capture"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--nx-text-inactive)] hover:bg-[var(--nx-hover)] hover:text-[var(--nx-text)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Unsaved Changes Protection Banner */}
      {confirmDiscard && (
        <div
          role="alertdialog"
          aria-label="Unsaved Quick Capture confirmation"
          className="px-4 py-2.5 bg-amber-500/15 border-b border-amber-500/35 flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <span className="inline-flex items-center gap-1.5 font-medium text-[var(--nx-text)]">
            <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
            <span>You have unsaved captured content.</span>
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleSave}
              className="px-2.5 py-1 rounded-lg bg-[var(--nx-accent)] text-[var(--nx-accent-fg)] font-semibold"
            >
              Save &amp; Close
            </button>
            <button
              type="button"
              onClick={discardAndClose}
              className="px-2.5 py-1 rounded-lg bg-red-600 text-white font-semibold"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={() => setConfirmDiscard(false)}
              className="px-2.5 py-1 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-surface)] text-[var(--nx-text)]"
            >
              Keep Editing
            </button>
          </div>
        </div>
      )}

      {/* Destination Row */}
      <div className="px-4 pt-3 pb-2 space-y-2 shrink-0">
        {mode === 'new' ? (
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value.slice(0, 140))}
            placeholder={`Optional title (blank saves as NeXus ${Math.min(1000, settings.nextUntitledNumber)})`}
            aria-label="New note title"
            className="w-full px-3 py-2 text-sm bg-[var(--nx-inactive)] text-[var(--nx-text)] placeholder:text-[var(--nx-text-muted)] border border-[var(--nx-border)] focus:border-[var(--nx-border-active)] rounded-xl focus:outline-none"
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-medium text-[var(--nx-text-muted)] mb-1">
                Destination Note
              </label>
              <select
                value={targetNoteId}
                onChange={(e) => setTargetNoteId(e.target.value)}
                aria-label="Destination note"
                className="w-full px-2.5 py-2 text-xs bg-[var(--nx-inactive)] text-[var(--nx-text)] border border-[var(--nx-border)] focus:border-[var(--nx-border-active)] rounded-xl focus:outline-none"
              >
                {notes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.title.trim() || `NeXus ${n.autoTitleNumber || 1}`}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[var(--nx-text-muted)] mb-1">
                Destination Page
              </label>
              <select
                value={targetPageId}
                onChange={(e) => setTargetPageId(e.target.value)}
                aria-label="Destination page"
                className="w-full px-2.5 py-2 text-xs bg-[var(--nx-inactive)] text-[var(--nx-text)] border border-[var(--nx-border)] focus:border-[var(--nx-border-active)] rounded-xl focus:outline-none"
              >
                {selectedNoteContentPages.map(({ page, index }) => (
                  <option key={page.id} value={page.id}>
                    Page {index + 1} ({page.noteType === 'todo' ? 'To-Do' : page.noteType === 'list' ? 'List' : 'Text'})
                  </option>
                ))}
                <option value="__new_page__">+ Add as New Page</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Main Capture Input & Attached Images */}
      <div className="flex-1 min-h-0 px-4 pb-2 flex flex-col gap-2 overflow-y-auto">
        <textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (error) setError(null);
          }}
          placeholder="Type or paste notes, links, or Ctrl+V an image..."
          aria-label="Quick capture content"
          className="flex-1 min-h-[120px] w-full p-3 text-sm leading-relaxed bg-[var(--nx-bg)] text-[var(--nx-text)] placeholder:text-[var(--nx-text-muted)] border border-[var(--nx-border)] focus:border-[var(--nx-border-active)] rounded-xl resize-none focus:outline-none"
        />

        {images.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto py-1">
            {images.map((img) => (
              <div
                key={img.imageId}
                className="relative shrink-0 w-20 h-16 rounded-lg overflow-hidden border border-[var(--nx-border)] bg-black/10 group"
              >
                <img
                  src={img.dataUrl}
                  alt={img.name}
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => handleRemoveImage(img.imageId)}
                  aria-label={`Remove ${img.name}`}
                  className="absolute top-1 right-1 p-1 rounded-md bg-black/70 text-white opacity-85 hover:opacity-100"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="px-3 py-2 rounded-lg bg-red-500/12 border border-red-500/30 text-xs text-red-600 dark:text-red-400"
          >
            {error}
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="px-4 py-2.5 border-t border-[var(--nx-border)] bg-[var(--nx-inactive)] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handlePasteImageButton()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-[var(--nx-border)] bg-[var(--nx-surface)] hover:bg-[var(--nx-hover)] text-[var(--nx-text)]"
          >
            <ClipboardPaste className="w-3.5 h-3.5 text-[var(--nx-text-active)]" />
            <span>Paste Image</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-[var(--nx-border)] bg-[var(--nx-surface)] hover:bg-[var(--nx-hover)] text-[var(--nx-text)]"
          >
            <ImageIcon className="w-3.5 h-3.5 text-[var(--nx-text-active)]" />
            <span>Add File</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden sm:inline text-[11px] text-[var(--nx-text-muted)] font-mono">
            Ctrl+Enter
          </span>
          <button
            type="button"
            onClick={requestClose}
            className="px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--nx-border)] bg-[var(--nx-surface)] hover:bg-[var(--nx-hover)] text-[var(--nx-text)]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canSave}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold bg-[var(--nx-accent)] hover:bg-[var(--nx-accent-hover)] text-[var(--nx-accent-fg)] disabled:opacity-45 transition-colors"
          >
            <Check className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : mode === 'new' ? 'Save Note' : 'Append'}</span>
          </button>
        </div>
      </div>
    </div>
  );

  if (standalone) {
    return content;
  }

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      {content}
    </div>
  );
};
