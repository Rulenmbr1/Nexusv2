import React, { useEffect, useState } from 'react';
import {
  FileDown,
  HelpCircle,
  Info,
  Keyboard,
  Layers,
  Lock,
  PencilLine,
  PictureInPicture2,
  Sparkles,
  X,
} from 'lucide-react';
import { NeXusLogo } from './NeXusLogo';
import { isElectronDesktop } from '../lib/desktopBridge';
import { APP_VERSION_LABEL } from '../lib/appVersion';

export type HelpAboutTab = 'help' | 'about';

interface HelpAboutModalProps {
  initialTab?: HelpAboutTab;
  onClose: () => void;
  onOpenSettings: () => void;
}

export const HelpAboutModal: React.FC<HelpAboutModalProps> = ({
  initialTab = 'help',
  onClose,
  onOpenSettings,
}) => {
  const [tab, setTab] = useState<HelpAboutTab>(initialTab);
  const isDesktop = isElectronDesktop();

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[110] bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-xl bg-[var(--nx-surface)] text-[var(--nx-text)] rounded-t-3xl sm:rounded-2xl shadow-2xl border border-[var(--nx-border)] overflow-hidden flex flex-col max-h-[88vh]">
        <div className="sm:hidden w-10 h-1.5 bg-[var(--nx-border)] rounded-full mx-auto mt-3" />

        {/* Header with Official NeXus Logo */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--nx-border)]">
          <div className="flex items-center gap-3">
            <NeXusLogo size="sm" />
            <div>
              <h2 className="text-base font-semibold text-[var(--nx-text)]">
                {tab === 'help' ? 'NeXus Help Center' : 'About NeXus'}
              </h2>
              <p className="text-xs text-[var(--nx-text-muted)]">
                Quick guide, shortcuts, and application details
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close help"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[var(--nx-text-inactive)] hover:bg-[var(--nx-hover)] hover:text-[var(--nx-text)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Bar with Contrasting Active vs Inactive States */}
        <div className="px-6 pt-3 pb-2 border-b border-[var(--nx-border)] bg-[var(--nx-inactive)]">
          <div className="inline-flex items-center p-1 bg-[var(--nx-bg)] border border-[var(--nx-border)] rounded-xl gap-1">
            <button
              type="button"
              onClick={() => setTab('help')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap ${
                tab === 'help'
                  ? 'bg-[var(--nx-accent)] text-[var(--nx-accent-fg)] shadow-xs'
                  : 'text-[var(--nx-text-inactive)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-hover)]'
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>Help Center</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('about')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap ${
                tab === 'about'
                  ? 'bg-[var(--nx-accent)] text-[var(--nx-accent-fg)] shadow-xs'
                  : 'text-[var(--nx-text-inactive)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-hover)]'
              }`}
            >
              <Info className="w-3.5 h-3.5" />
              <span>About NeXus</span>
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {tab === 'help' ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-inactive)] space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--nx-text)]">
                    <PictureInPicture2 className="w-4 h-4 text-[var(--nx-text-active)]" />
                    <span>Always-on-Top Sticky Notes</span>
                  </div>
                  <p className="text-xs text-[var(--nx-text-inactive)] leading-relaxed">
                    Toggle <strong>Sticky Mode</strong> in the header to work with floating note windows, or click the pop-out icon on any note to keep it above all desktop apps.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-inactive)] space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--nx-text)]">
                    <Sparkles className="w-4 h-4 text-[var(--nx-text-active)]" />
                    <span>Keyword &amp; Theme Coloring</span>
                  </div>
                  <p className="text-xs text-[var(--nx-text-inactive)] leading-relaxed">
                    Switch between 3 Light and 3 Dark themes or configure global and per-note keyword rules inside <strong>Settings</strong>. Hyperlinks always appear in Royal Purple.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-inactive)] space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--nx-text)]">
                    <Layers className="w-4 h-4 text-[var(--nx-text-active)]" />
                    <span>Multi-Page Notes &amp; Images</span>
                  </div>
                  <p className="text-xs text-[var(--nx-text-inactive)] leading-relaxed">
                    Paste clipboard screenshots or add extra pages to keep text, lists, to-dos, 3×10 tables, and annotated images neatly organized inside one note.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-inactive)] space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--nx-text)]">
                    <PencilLine className="w-4 h-4 text-[var(--nx-text-active)]" />
                    <span>Handwriting &amp; Stylus</span>
                  </div>
                  <p className="text-xs text-[var(--nx-text-inactive)] leading-relaxed">
                    Switch any page to Handwriting mode for pen, fountain, and highlighter ink with optional Stylus-Only palm rejection.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-inactive)] space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--nx-text)]">
                    <Lock className="w-4 h-4 text-[var(--nx-text-active)]" />
                    <span>App Lock &amp; Local Biometrics</span>
                  </div>
                  <p className="text-xs text-[var(--nx-text-inactive)] leading-relaxed">
                    App lock is off by default. Enable <strong>Biometric Unlock</strong> (Windows Hello, Face ID, or Touch ID) or a 5-digit local PIN anytime in Settings—no account required.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-inactive)] space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--nx-text)]">
                    <FileDown className="w-4 h-4 text-[var(--nx-text-active)]" />
                    <span>Export &amp; Auto-Save</span>
                  </div>
                  <p className="text-xs text-[var(--nx-text-inactive)] leading-relaxed">
                    All edits save automatically to local storage. Export multi-page notes as formatted PDF documents or plain text from the note menu.
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-inactive)] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--nx-text)]">
                    <Keyboard className="w-4 h-4 text-[var(--nx-text-active)]" />
                    <span>Key NeXus Shortcuts (Customizable in Settings)</span>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[var(--nx-text-inactive)]">
                  <div className="flex items-center justify-between gap-2 bg-[var(--nx-surface)] px-3 py-1.5 rounded-lg border border-[var(--nx-border)]">
                    <span>Global Quick Capture</span>
                    <kbd className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[var(--nx-inactive)] border border-[var(--nx-border)] text-[var(--nx-text)]">
                      Ctrl+Alt+Space
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between gap-2 bg-[var(--nx-surface)] px-3 py-1.5 rounded-lg border border-[var(--nx-border)]">
                    <span>Toggle Sticky Mode 2.0</span>
                    <kbd className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[var(--nx-inactive)] border border-[var(--nx-border)] text-[var(--nx-text)]">
                      Ctrl+Alt+S
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between gap-2 bg-[var(--nx-surface)] px-3 py-1.5 rounded-lg border border-[var(--nx-border)]">
                    <span>Move frameless sticky note</span>
                    <kbd className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[var(--nx-inactive)] border border-[var(--nx-border)] text-[var(--nx-text)]">
                      Alt+Drag
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between gap-2 bg-[var(--nx-surface)] px-3 py-1.5 rounded-lg border border-[var(--nx-border)]">
                    <span>Navigate pages in note</span>
                    <kbd className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[var(--nx-inactive)] border border-[var(--nx-border)] text-[var(--nx-text)]">
                      Ctrl+Alt+Arrows
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between gap-2 bg-[var(--nx-surface)] px-3 py-1.5 rounded-lg border border-[var(--nx-border)]">
                    <span>Toggle Focus Mode</span>
                    <kbd className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[var(--nx-inactive)] border border-[var(--nx-border)] text-[var(--nx-text)]">
                      Ctrl+Alt+F
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between gap-2 bg-[var(--nx-surface)] px-3 py-1.5 rounded-lg border border-[var(--nx-border)]">
                    <span>Paste image onto new page</span>
                    <kbd className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[var(--nx-inactive)] border border-[var(--nx-border)] text-[var(--nx-text)]">
                      Ctrl+V
                    </kbd>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center text-center py-4 space-y-4">
              <NeXusLogo size="xl" />
              <div>
                <h3 className="font-display text-2xl font-bold tracking-tight text-[var(--nx-text)]">
                  NeXus
                </h3>
                <p className="text-xs text-[var(--nx-text-muted)] mt-1 font-mono">
                  {APP_VERSION_LABEL} · {isDesktop ? 'Windows Desktop Edition' : 'Web & Desktop Workspace'}
                </p>
              </div>
              <p className="text-sm text-[var(--nx-text-inactive)] max-w-md leading-relaxed">
                NeXus is a local-first, multi-page sticky note workspace featuring always-on-top floating windows, 3 Light and 3 Dark UI color schemes, global and per-note keyword coloring, clipboard image pages with built-in markup, handwriting, lists, to-dos, 3×10 tables, and PDF export.
              </p>
              <div className="w-full max-w-md p-3.5 rounded-xl bg-[var(--nx-inactive)] border border-[var(--nx-border)] text-xs text-[var(--nx-text-inactive)] leading-relaxed">
                All notes, images, and preferences are stored locally on your device—no account sign-in required.
              </div>
              <div className="pt-1 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSettings();
                  }}
                  className="px-4 py-2 text-xs font-medium rounded-xl bg-[var(--nx-accent)] hover:bg-[var(--nx-accent-hover)] text-[var(--nx-accent-fg)] transition-colors"
                >
                  Open Settings
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium rounded-xl border border-[var(--nx-border)] hover:bg-[var(--nx-hover)] text-[var(--nx-text)] transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
