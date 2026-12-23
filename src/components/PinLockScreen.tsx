import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Delete, Fingerprint, Lock, ScanFace, ShieldCheck } from 'lucide-react';
import { NeXusLogo } from './NeXusLogo';
import {
  authenticateLocalBiometric,
  getLocalBiometricCapability,
  hasPinConfigured,
  verifyFiveDigitPin,
  type LocalBiometricCapability,
} from '../lib/security';

interface PinLockScreenProps {
  biometricEnabled: boolean;
  pinEnabled: boolean;
  onUnlocked: () => void;
}

export const PinLockScreen: React.FC<PinLockScreenProps> = ({
  biometricEnabled,
  pinEnabled,
  onUnlocked,
}) => {
  const canUsePin = Boolean(pinEnabled && hasPinConfigured());

  const [pin, setPin] = useState('');
  const pinRef = useRef('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [capability, setCapability] = useState<LocalBiometricCapability | null>(null);
  const [checkingCapability, setCheckingCapability] = useState<boolean>(biometricEnabled);
  const autoPromptedRef = useRef(false);

  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutUntil, setLockoutUntil] = useState<number>(0);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  const setPinSync = useCallback((next: string) => {
    pinRef.current = next;
    setPin(next);
  }, []);

  const handleBiometricUnlock = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await authenticateLocalBiometric('Unlock NeXus');
    setBusy(false);
    if (res.ok) {
      onUnlocked();
    } else if (res.error) {
      setError(res.error);
    } else {
      setError('Biometric verification did not succeed. NeXus remains locked.');
    }
  }, [busy, onUnlocked]);

  // Inspect actual OS biometric availability on mount
  useEffect(() => {
    let active = true;
    if (!biometricEnabled) {
      setCheckingCapability(false);
      return;
    }
    setCheckingCapability(true);
    void getLocalBiometricCapability().then((cap) => {
      if (!active) return;
      setCapability(cap);
      setCheckingCapability(false);
      // Prompt once automatically on launch/lock when native OS biometrics are ready
      if (cap.available && !autoPromptedRef.current) {
        autoPromptedRef.current = true;
        void handleBiometricUnlock();
      }
    });
    return () => {
      active = false;
    };
  }, [biometricEnabled, handleBiometricUnlock]);

  useEffect(() => {
    if (lockoutUntil <= Date.now()) {
      setCooldownSeconds(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((lockoutUntil - Date.now()) / 1000));
      setCooldownSeconds(rem);
      if (rem === 0) {
        setFailedAttempts(0);
      }
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [lockoutUntil]);

  const handleCompleteFiveDigits = useCallback(
    async (entered: string) => {
      if (busy || cooldownSeconds > 0 || !canUsePin) return;

      setBusy(true);
      const valid = await verifyFiveDigitPin(entered);
      setBusy(false);
      if (valid) {
        setFailedAttempts(0);
        setPinSync('');
        onUnlocked();
      } else {
        const nextFails = failedAttempts + 1;
        setFailedAttempts(nextFails);
        setPinSync('');
        if (nextFails >= 5) {
          const until = Date.now() + 15_000;
          setLockoutUntil(until);
          setError(
            biometricEnabled && capability?.available
              ? `Too many incorrect attempts. Try again in 15 seconds or use ${capability.label}.`
              : 'Too many incorrect attempts. Please wait 15 seconds before trying again.'
          );
        } else {
          setError('Incorrect 5-digit PIN. NeXus remains locked.');
        }
      }
    },
    [busy, cooldownSeconds, canUsePin, failedAttempts, biometricEnabled, capability, onUnlocked, setPinSync]
  );

  const appendDigit = useCallback(
    (digit: string) => {
      if (!canUsePin || busy || cooldownSeconds > 0) return;
      if (pinRef.current.length >= 5) return;
      setError(null);
      const next = pinRef.current + digit;
      setPinSync(next);
      if (next.length === 5) {
        void handleCompleteFiveDigits(next);
      }
    },
    [canUsePin, busy, cooldownSeconds, handleCompleteFiveDigits, setPinSync]
  );

  const deleteDigit = useCallback(() => {
    if (!canUsePin || busy) return;
    setError(null);
    setPinSync(pinRef.current.slice(0, -1));
  }, [canUsePin, busy, setPinSync]);

  // Keyboard support (0-9, Backspace, Enter to retry biometric unlock)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (canUsePin && e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        appendDigit(e.key);
      } else if (canUsePin && e.key === 'Backspace') {
        e.preventDefault();
        deleteDigit();
      } else if (
        e.key === 'Enter' &&
        biometricEnabled &&
        capability?.available &&
        !busy &&
        pinRef.current.length === 0
      ) {
        e.preventDefault();
        void handleBiometricUnlock();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canUsePin, appendDigit, deleteDigit, biometricEnabled, capability, busy, handleBiometricUnlock]);

  const providerLabel = capability?.label || 'Biometrics';
  const showBiometricButton = Boolean(biometricEnabled && capability?.available);
  const showBiometricUnavailableNotice = Boolean(
    biometricEnabled && !checkingCapability && capability && !capability.available
  );

  return (
    <div className="min-h-dvh w-screen bg-[var(--nx-bg)] text-[var(--nx-text)] pt-safe pb-safe flex items-center justify-center p-4 sm:p-6 transition-colors">
      <div className="w-full max-w-sm bg-[var(--nx-surface)] border border-[var(--nx-border)] rounded-3xl shadow-xl p-7 sm:p-8 flex flex-col items-center">
        {/* Official NeXus Brand Icon */}
        <NeXusLogo size="lg" />

        <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-[var(--nx-text)]">
          NeXus Locked
        </h1>

        <p className="mt-1.5 text-sm text-[var(--nx-text-inactive)] text-center leading-relaxed">
          {showBiometricButton && canUsePin
            ? `Verify with ${providerLabel} or enter your 5-digit recovery PIN to unlock.`
            : showBiometricButton
              ? `Verify with ${providerLabel} to unlock your notes.`
              : canUsePin
                ? 'Enter your 5-digit PIN to unlock your notes.'
                : 'Authentication is required to access your notes.'}
        </p>

        {/* Native OS Biometric Unlock Primary Control */}
        {showBiometricButton && (
          <div className="mt-5 w-full">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleBiometricUnlock()}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[var(--nx-accent)] hover:bg-[var(--nx-accent-hover)] text-[var(--nx-accent-fg)] text-sm font-semibold transition-colors min-h-[48px] disabled:opacity-50 cursor-pointer"
            >
              {capability?.provider === 'ios-face-id' ? (
                <ScanFace className="w-4 h-4" />
              ) : (
                <Fingerprint className="w-4 h-4" />
              )}
              <span>
                {busy ? `Waiting for ${providerLabel}...` : `Unlock with ${providerLabel}`}
              </span>
            </button>
            {capability?.provider === 'windows-hello' && (
              <p className="mt-2 text-[11px] text-[var(--nx-text-muted)] text-center">
                Supports Fingerprint, Facial Recognition, and Windows Hello PIN fallback.
              </p>
            )}
          </div>
        )}

        {/* Clear notice if biometrics are enabled in preferences but currently unavailable on this OS/sensor */}
        {showBiometricUnavailableNotice && capability && (
          <div className="mt-4 w-full rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-left flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
            <div className="text-xs text-[var(--nx-text)] leading-relaxed">
              <div className="font-semibold">{capability.label}</div>
              <p className="mt-0.5 text-[var(--nx-text-inactive)]">{capability.message}</p>
            </div>
          </div>
        )}

        {/* Status / Error Message */}
        <div className="mt-4 min-h-[28px] flex items-center justify-center text-center px-2">
          {cooldownSeconds > 0 ? (
            <span className="text-xs font-medium text-red-500 tabular-nums">
              Too many attempts — wait {cooldownSeconds}s
            </span>
          ) : error ? (
            <span className="text-xs font-medium text-red-500 leading-relaxed">{error}</span>
          ) : (
            <span className="text-xs text-[var(--nx-text-muted)] inline-flex items-center gap-1.5">
              {biometricEnabled && !canUsePin ? (
                <>
                  <ShieldCheck className="w-3.5 h-3.5 text-[var(--nx-text-active)]" />
                  <span>Local device authentication · Works offline</span>
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5 text-[var(--nx-text-active)]" />
                  <span>Local device lock · No account required</span>
                </>
              )}
            </span>
          )}
        </div>

        {/* Optional 5-Digit Local PIN Keypad (standalone or recovery fallback) */}
        {canUsePin && (
          <>
            <div
              className="mt-3 mb-2 flex items-center justify-center gap-3.5"
              aria-label={`${pin.length} of 5 digits entered`}
            >
              {[0, 1, 2, 3, 4].map((idx) => {
                const filled = idx < pin.length;
                return (
                  <div
                    key={idx}
                    className={`w-4 h-4 rounded-full border-2 transition-all duration-150 ${
                      filled
                        ? 'bg-[var(--nx-accent)] border-[var(--nx-border-active)] scale-110'
                        : 'bg-transparent border-[var(--nx-border)]'
                    }`}
                  />
                );
              })}
            </div>

            <div className="mt-3 w-full grid grid-cols-3 gap-2.5">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  disabled={busy || cooldownSeconds > 0}
                  onClick={() => appendDigit(digit)}
                  className="h-13 rounded-2xl bg-[var(--nx-inactive)] hover:bg-[var(--nx-hover)] border border-[var(--nx-border)] active:scale-95 text-lg font-semibold text-[var(--nx-text)] font-mono tabular-nums transition-all disabled:opacity-40 cursor-pointer"
                >
                  {digit}
                </button>
              ))}

              {showBiometricButton ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleBiometricUnlock()}
                  title={`Unlock with ${providerLabel}`}
                  aria-label={`Unlock with ${providerLabel}`}
                  className="h-13 rounded-2xl bg-[var(--nx-active-soft)] hover:opacity-90 border border-[var(--nx-border-active)] text-[var(--nx-text-active)] active:scale-95 flex items-center justify-center transition-all cursor-pointer"
                >
                  <Fingerprint className="w-5 h-5" />
                </button>
              ) : (
                <div aria-hidden="true" />
              )}

              <button
                type="button"
                disabled={busy || cooldownSeconds > 0}
                onClick={() => appendDigit('0')}
                className="h-13 rounded-2xl bg-[var(--nx-inactive)] hover:bg-[var(--nx-hover)] border border-[var(--nx-border)] active:scale-95 text-lg font-semibold text-[var(--nx-text)] font-mono tabular-nums transition-all disabled:opacity-40 cursor-pointer"
              >
                0
              </button>

              <button
                type="button"
                disabled={busy || pin.length === 0}
                onClick={deleteDigit}
                aria-label="Delete digit"
                className="h-13 rounded-2xl bg-[var(--nx-inactive)] hover:bg-[var(--nx-hover)] border border-[var(--nx-border)] active:scale-95 text-[var(--nx-text-inactive)] flex items-center justify-center transition-all disabled:opacity-35 cursor-pointer"
              >
                <Delete className="w-5 h-5" />
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
