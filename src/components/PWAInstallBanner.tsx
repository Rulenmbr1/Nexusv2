import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-inactive)] hover:bg-[var(--nx-hover)] text-xs font-medium text-[var(--nx-text)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5 text-[var(--nx-text-active)]" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-inactive)] hover:bg-[var(--nx-hover)] text-xs font-medium text-[var(--nx-text)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Smartphone className="w-3.5 h-3.5 text-[var(--nx-text-active)]" />
          <span>Install</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-[120] bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm bg-[var(--nx-surface)] text-[var(--nx-text)] rounded-2xl p-6 shadow-2xl border border-[var(--nx-border)]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-[var(--nx-text)]">
                  Add NeXus to Home Screen
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1.5 rounded-lg text-[var(--nx-text-inactive)] hover:bg-[var(--nx-hover)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="mt-3 text-sm text-[var(--nx-text-inactive)] leading-relaxed">
                1. Tap the <strong className="text-[var(--nx-text)]">Share</strong> button in Safari&apos;s bottom toolbar.
                <br />
                2. Scroll down and tap <strong className="text-[var(--nx-text)]">Add to Home Screen</strong>.
                <br />
                3. Tap <strong className="text-[var(--nx-text)]">Add</strong> to launch NeXus like a native iOS app.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full py-2.5 text-sm font-medium rounded-xl bg-[var(--nx-accent)] text-[var(--nx-accent-fg)] hover:bg-[var(--nx-accent-hover)] transition-colors"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-18 md:bottom-4 left-4 z-[90] flex items-center gap-2 rounded-xl bg-[var(--nx-accent)] px-3.5 py-2 text-xs font-medium text-[var(--nx-accent-fg)] border border-[var(--nx-border-active)] shadow-lg">
      <WifiOff className="w-3.5 h-3.5" />
      <span>Offline — notes saved locally</span>
    </div>
  );
};
