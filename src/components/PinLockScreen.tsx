import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Delete, Fingerprint, Lock, ScanFace, ShieldCheck, StickyNote } from 'lucide-react';
import {
  authenticateWithBiometricPasskey,
  hasBiometricPasskey,
  hasPinConfigured,
  isBiometricPlatformAvailable,
  registerBiometricPasskey,
  setupFiveDigitPin,
  verifyFiveDigitPin,
} from '../lib/security';

interface PinLockScreenProps {
  onUnlocked: () => void;
}

type SetupStage = 'create' | 'confirm' | 'biometric-offer';

export const PinLockScreen: React.FC<PinLockScreenProps> = ({ onUnlocked }) => {
  const [isInitialSetup] = useState<boolean>(() => !hasPinConfigured());
  const [setupStage, setSetupStage] = useState<SetupStage>('create');
  const [firstPin, setFirstPin] = useState('');
  const [pin, setPin] = useState('');
  const pinRef = useRef('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricEnrolled, setBiometricEnrolled] = useState<boolean>(() => hasBiometricPasskey());
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutUntil, setLockoutUntil] = useState<number>(0);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  useEffect(() => {
    let active = true;
    void isBiometricPlatformAvailable().then((avail) => {
      if (active) setBiometricAvailable(avail);
    });
    return () => {
      active = false;
    };
  }, []);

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

  const setPinSync = useCallback((next: string) => {
    pinRef.current = next;
    setPin(next);
  }, []);

  const handleBiometricUnlock = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await authenticateWithBiometricPasskey();
    setBusy(false);
    if (res.ok) {
      onUnlocked();
    } else if (res.error) {
      setError(res.error);
    }
  }, [busy, onUnlocked]);

  const handleCompleteFiveDigits = useCallback(
    async (entered: string) => {
      if (busy) return;
      if (cooldownSeconds > 0) return;

      if (isInitialSetup) {
        if (setupStage === 'create') {
          setFirstPin(entered);
          setPinSync('');
          setError(null);
          setSetupStage('confirm');
          return;
        }
        if (setupStage === 'confirm') {
          if (entered !== firstPin) {
            setError('PINs did not match. Please enter your 5-digit PIN again.');
            setPinSync('');
            setFirstPin('');
            setSetupStage('create');
            return;
          }
          setBusy(true);
          try {
            await setupFiveDigitPin(entered);
            setPinSync('');
            setError(null);
            setSetupStage('biometric-offer');
          } catch {
            setError('Could not save PIN. Please try again.');
            setPinSync('');
          } finally {
            setBusy(false);
          }
        }
        return;
      }

      // Returning user unlock verification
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
          setError('Too many incorrect attempts. Try again in 15 seconds or use Face ID / Fingerprint.');
        } else {
          setError('Incorrect 5-digit PIN. Please try again.');
        }
      }
    },
    [busy, cooldownSeconds, isInitialSetup, setupStage, firstPin, failedAttempts, onUnlocked, setPinSync]
  );

  const appendDigit = useCallback(
    (digit: string) => {
      if (busy || cooldownSeconds > 0) return;
      if (isInitialSetup && setupStage === 'biometric-offer') return;
      if (pinRef.current.length >= 5) return;
      setError(null);
      const next = pinRef.current + digit;
      setPinSync(next);
      if (next.length === 5) {
        void handleCompleteFiveDigits(next);
      }
    },
    [busy, cooldownSeconds, isInitialSetup, setupStage, handleCompleteFiveDigits, setPinSync]
  );

  const deleteDigit = useCallback(() => {
    if (busy) return;
    setError(null);
    setPinSync(pinRef.current.slice(0, -1));
  }, [busy, setPinSync]);

  // Keyboard support (0-9 & Backspace)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        appendDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        deleteDigit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [appendDigit, deleteDigit]);

  const handleEnrollBiometric = async () => {
    setBusy(true);
    setError(null);
    const res = await registerBiometricPasskey();
    setBusy(false);
    if (res.ok) {
      setBiometricEnrolled(true);
      onUnlocked();
    } else {
      setError(res.error || 'Could not enable biometric passkey on this device.');
    }
  };

  return (
    <div className="min-h-dvh w-screen bg-[#F6F6F4] pt-safe pb-safe flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-sm bg-white border border-neutral-200/90 rounded-3xl shadow-sm p-7 sm:p-8 flex flex-col items-center">
        {/* Brand Icon */}
        <div className="w-12 h-12 rounded-2xl bg-amber-400 text-neutral-900 flex items-center justify-center shadow-xs">
          <StickyNote className="w-6 h-6 stroke-[2.2]" />
        </div>

        <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-neutral-900">
          INotes
        </h1>

        {isInitialSetup && setupStage === 'biometric-offer' ? (
          <div className="w-full mt-4 text-center">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200/80 text-amber-700 flex items-center justify-center mb-4">
              <ScanFace className="w-7 h-7" />
            </div>
            <h2 className="text-base font-semibold text-neutral-900">
              Enable Face ID or Fingerprint?
            </h2>
            <p className="mt-1.5 text-sm text-neutral-600 leading-relaxed">
              Your 5-digit PIN is saved. Add a biometric passkey so you can unlock your saved notes with Face ID, Touch ID, or Fingerprint instead of typing your PIN.
            </p>

            {error && (
              <p className="mt-3 text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2 text-left">
                {error}
              </p>
            )}

            <div className="mt-6 space-y-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={handleEnrollBiometric}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium transition-colors min-h-[48px] disabled:opacity-50"
              >
                <Fingerprint className="w-4 h-4" />
                <span>
                  {busy ? 'Waiting for biometric scan...' : 'Enable Face ID / Fingerprint'}
                </span>
              </button>
              <button
                type="button"
                onClick={onUnlocked}
                className="w-full py-3 px-4 rounded-xl border border-neutral-200 hover:bg-neutral-50 text-sm font-medium text-neutral-700 transition-colors min-h-[46px]"
              >
                Continue with 5-Digit PIN
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="mt-1.5 text-sm text-neutral-500 text-center">
              {isInitialSetup
                ? setupStage === 'create'
                  ? 'Set a 5-digit PIN to protect your saved notes'
                  : 'Re-enter your 5-digit PIN to confirm'
                : 'Enter your 5-digit PIN to unlock saved notes'}
            </p>

            {/* 5-Digit PIN Dots */}
            <div
              className="mt-6 mb-3 flex items-center justify-center gap-3.5"
              aria-label={`${pin.length} of 5 digits entered`}
            >
              {[0, 1, 2, 3, 4].map((idx) => {
                const filled = idx < pin.length;
                return (
                  <div
                    key={idx}
                    className={`w-4 h-4 rounded-full border-2 transition-all duration-150 ${
                      filled
                        ? 'bg-neutral-900 border-neutral-900 scale-110'
                        : 'bg-transparent border-neutral-300'
                    }`}
                  />
                );
              })}
            </div>

            {/* Status / Error Message */}
            <div className="min-h-[28px] flex items-center justify-center text-center px-2">
              {cooldownSeconds > 0 ? (
                <span className="text-xs font-medium text-red-600 tabular-nums">
                  Locked for {cooldownSeconds}s
                </span>
              ) : error ? (
                <span className="text-xs font-medium text-red-600">{error}</span>
              ) : (
                <span className="text-xs text-neutral-400 inline-flex items-center gap-1">
                  {isInitialSetup ? (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>No account login required</span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5" />
                      <span>5-digit local PIN</span>
                    </>
                  )}
                </span>
              )}
            </div>

            {/* Tactile Numeric Keypad */}
            <div className="mt-4 w-full grid grid-cols-3 gap-3">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  disabled={busy || cooldownSeconds > 0}
                  onClick={() => appendDigit(digit)}
                  className="h-14 rounded-2xl bg-neutral-100 hover:bg-neutral-200/80 active:scale-95 text-xl font-semibold text-neutral-900 font-mono tabular-nums transition-all disabled:opacity-40"
                >
                  {digit}
                </button>
              ))}

              {/* Bottom-left slot: Biometric Passkey trigger when enrolled */}
              {!isInitialSetup && biometricEnrolled ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleBiometricUnlock}
                  title="Unlock with Face ID or Fingerprint"
                  aria-label="Unlock with Face ID or Fingerprint"
                  className="h-14 rounded-2xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-700 active:scale-95 flex items-center justify-center transition-all"
                >
                  <Fingerprint className="w-6 h-6" />
                </button>
              ) : (
                <div aria-hidden="true" />
              )}

              <button
                type="button"
                disabled={busy || cooldownSeconds > 0}
                onClick={() => appendDigit('0')}
                className="h-14 rounded-2xl bg-neutral-100 hover:bg-neutral-200/80 active:scale-95 text-xl font-semibold text-neutral-900 font-mono tabular-nums transition-all disabled:opacity-40"
              >
                0
              </button>

              <button
                type="button"
                disabled={busy || pin.length === 0}
                onClick={deleteDigit}
                aria-label="Delete digit"
                className="h-14 rounded-2xl bg-neutral-50 hover:bg-neutral-100 active:scale-95 text-neutral-700 flex items-center justify-center transition-all disabled:opacity-35"
              >
                <Delete className="w-5 h-5" />
              </button>
            </div>

            {/* Dedicated Biometric Passkey CTA below keypad on returning unlock */}
            {!isInitialSetup && (biometricEnrolled || biometricAvailable) && (
              <div className="mt-5 w-full">
                {biometricEnrolled ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleBiometricUnlock}
                    className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium transition-colors min-h-[46px]"
                  >
                    <ScanFace className="w-4 h-4" />
                    <span>Unlock with Face ID / Fingerprint</span>
                  </button>
                ) : (
                  <p className="text-center text-xs text-neutral-400">
                    Tip: Enable Face ID / Fingerprint passkey inside Settings after unlocking.
                  </p>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
