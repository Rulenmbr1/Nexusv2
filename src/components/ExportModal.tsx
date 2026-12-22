import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  FileDown,
  Mail,
  MessageSquare,
  Share2,
  X,
} from 'lucide-react';
import type { StickyNote, UserSettings } from '../types/notes';
import { getImageDataUrl } from '../lib/imageStore';
import {
  buildEmailHref,
  buildSmsHref,
  copyTextSafely,
  downloadNoteAsPDF,
  formatNoteAsPlainText,
  shareNoteViaSystemSheet,
} from '../lib/exportUtils';

interface ExportModalProps {
  note: StickyNote;
  settings: UserSettings;
  onClose: () => void;
  onToast: (message: string) => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  note,
  settings,
  onClose,
  onToast,
}) => {
  const [imageMap, setImageMap] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState(false);
  const [busyPdf, setBusyPdf] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    const hydrate = async () => {
      const map: Record<string, string> = {};
      for (const page of note.pages) {
        if (page.kind === 'image') {
          const url = await getImageDataUrl(page.imageId);
          if (url) map[page.imageId] = url;
        }
      }
      if (mounted) setImageMap(map);
    };
    void hydrate();
    return () => {
      mounted = false;
    };
  }, [note.pages]);

  const noteTitle =
    note.title.trim() || (note.autoTitleNumber > 0 ? `INOTE ${note.autoTitleNumber}` : 'INote');

  const handleDownloadPdf = () => {
    setBusyPdf(true);
    try {
      const filename = downloadNoteAsPDF(note, settings, imageMap);
      onToast(`Exported ${filename}`);
    } catch {
      onToast('Could not generate PDF for this note.');
    } finally {
      setBusyPdf(false);
    }
  };

  const handleShareAirDropText = async () => {
    const res = await shareNoteViaSystemSheet(note, settings, imageMap, 'text');
    if (res === 'shared') onToast('Shared via system sheet.');
    else if (res === 'fallback-copied') onToast('Copied note text for sharing.');
    else if (res === 'failed') onToast('Could not share or copy note text.');
  };

  const handleShareAirDropPdf = async () => {
    setBusyPdf(true);
    try {
      const res = await shareNoteViaSystemSheet(note, settings, imageMap, 'pdf');
      if (res === 'shared') onToast('PDF shared via AirDrop / system sheet.');
      else if (res === 'fallback-downloaded') onToast('PDF downloaded (system file sharing unavailable on this browser).');
    } catch {
      onToast('Could not export PDF for sharing.');
    } finally {
      setBusyPdf(false);
    }
  };

  const handleCopyText = async () => {
    const ok = await copyTextSafely(formatNoteAsPlainText(note));
    if (!ok) {
      onToast('Could not copy text to clipboard.');
      return;
    }
    setCopied(true);
    onToast('Note text copied to clipboard.');
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl shadow-xl border border-neutral-200 overflow-hidden"
      >
        <div className="sm:hidden w-10 h-1.5 bg-neutral-300 rounded-full mx-auto mt-3" />

        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-200/80">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-neutral-900 truncate">
              Share &amp; Export
            </h2>
            <p className="text-xs text-neutral-500 truncate mt-0.5">{noteTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export sheet"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-neutral-500 hover:bg-neutral-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-2.5">
          {/* Primary PDF Export */}
          <button
            type="button"
            disabled={busyPdf}
            onClick={handleDownloadPdf}
            className="w-full flex items-center justify-between px-4 py-3.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white transition-colors min-h-[52px]"
          >
            <span className="flex items-center gap-3 text-sm font-medium">
              <FileDown className="w-4 h-4" />
              <span>Export to PDF</span>
            </span>
            <span className="text-xs text-amber-100">Paper, colors &amp; images</span>
          </button>

          {/* AirDrop / Native Share Sheet */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleShareAirDropText}
              className="flex flex-col items-start gap-1.5 p-3.5 rounded-xl border border-neutral-200 hover:bg-neutral-50 transition-colors text-left"
            >
              <Share2 className="w-4 h-4 text-neutral-800" />
              <span className="text-sm font-medium text-neutral-900">AirDrop / Share</span>
              <span className="text-xs text-neutral-500">System share sheet</span>
            </button>

            <button
              type="button"
              disabled={busyPdf}
              onClick={handleShareAirDropPdf}
              className="flex flex-col items-start gap-1.5 p-3.5 rounded-xl border border-neutral-200 hover:bg-neutral-50 transition-colors text-left"
            >
              <Share2 className="w-4 h-4 text-amber-700" />
              <span className="text-sm font-medium text-neutral-900">AirDrop PDF</span>
              <span className="text-xs text-neutral-500">Share PDF file</span>
            </button>
          </div>

          {/* Direct Text Message & Email */}
          <div className="grid grid-cols-2 gap-2.5">
            <a
              href={buildSmsHref(note)}
              onClick={() => onToast('Opening Messages...')}
              className="flex items-center gap-2.5 px-4 py-3 rounded-xl border border-neutral-200 hover:bg-neutral-50 transition-colors min-h-[48px]"
            >
              <MessageSquare className="w-4 h-4 text-emerald-700 shrink-0" />
              <span className="text-sm font-medium text-neutral-900">Text Message</span>
            </a>

            <a
              href={buildEmailHref(note)}
              onClick={() => onToast('Opening Mail...')}
              className="flex items-center gap-2.5 px-4 py-3 rounded-xl border border-neutral-200 hover:bg-neutral-50 transition-colors min-h-[48px]"
            >
              <Mail className="w-4 h-4 text-sky-700 shrink-0" />
              <span className="text-sm font-medium text-neutral-900">Email</span>
            </a>
          </div>

          {/* Copy Plain Text */}
          <button
            type="button"
            onClick={handleCopyText}
            className="w-full flex items-center justify-between px-4 py-3 rounded-xl border border-neutral-200 hover:bg-neutral-50 transition-colors min-h-[48px]"
          >
            <span className="flex items-center gap-2.5 text-sm font-medium text-neutral-800">
              {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4 text-neutral-500" />}
              <span>{copied ? 'Copied to Clipboard' : 'Copy Formatted Text'}</span>
            </span>
            <span className="text-xs text-neutral-500">Plain text</span>
          </button>
        </div>
      </div>
    </div>
  );
};
