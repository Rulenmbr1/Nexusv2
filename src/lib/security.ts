import { Capacitor, registerPlugin } from '@capacitor/core';
import { getDesktopBridge } from './desktopBridge';
import type { AutoLockDelay, UserSettings } from '../types/notes';

const PIN_STORAGE_KEY = 'inotes_pin_record_v1';
const LEGACY_BIOMETRIC_CRED_KEY = 'inotes_biometric_cred_v1';
const LOCK_STATE_STORAGE_KEY = 'nexus_lock_state_v1';
const LAST_ACTIVITY_STORAGE_KEY = 'nexus_last_activity_ms_v1';
const SESSION_UNLOCKED_KEY = 'nexus_session_unlocked_v1';
const PBKDF2_ITERATIONS = 100_000;

export type BiometricRuntimeEnvironment =
  | 'electron-windows'
  | 'electron-macos'
  | 'electron-other'
  | 'capacitor-ios'
  | 'capacitor-android'
  | 'browser';

export type LocalBiometricProvider =
  | 'windows-hello'
  | 'macos-touch-id'
  | 'ios-face-id'
  | 'ios-touch-id'
  | 'android-biometric'
  | 'none';

export interface LocalBiometricCapability {
  environment: BiometricRuntimeEnvironment;
  /** True when the runtime environment has a native OS biometric integration */
  supported: boolean;
  /** True when biometric hardware/enrollment is currently available and ready to authenticate */
  available: boolean;
  provider: LocalBiometricProvider;
  label: string;
  message: string;
}

export interface LocalBiometricAuthResult {
  ok: boolean;
  cancelled?: boolean;
  lockedOut?: boolean;
  error?: string;
}

interface BiometricAuthNativePlugin {
  isAvailable(): Promise<{ available: boolean; biometryType: string; errorMessage?: string }>;
  authenticate(options: {
    reason: string;
    allowDevicePasscodeFallback?: boolean;
  }): Promise<{ authenticated: boolean; biometryType: string }>;
}

const BiometricAuthNative = registerPlugin<BiometricAuthNativePlugin>('BiometricAuth');

interface StoredPinRecord {
  saltHex: string;
  hashHex: string;
  createdAt: number;
}

export const AUTO_LOCK_OPTIONS: Array<{ value: AutoLockDelay; label: string }> = [
  { value: 'immediately', label: 'Immediately' },
  { value: '1', label: 'After 1 minute' },
  { value: '5', label: 'After 5 minutes' },
  { value: '15', label: 'After 15 minutes' },
  { value: '30', label: 'After 30 minutes' },
  { value: 'never', label: 'Never' },
];

export function getAutoLockDurationMs(delay: AutoLockDelay): number | null {
  switch (delay) {
    case 'immediately':
      return 0;
    case '1':
      return 60_000;
    case '5':
      return 5 * 60_000;
    case '15':
      return 15 * 60_000;
    case '30':
      return 30 * 60_000;
    case 'never':
    default:
      return null;
  }
}

export function detectBiometricRuntimeEnvironment(): BiometricRuntimeEnvironment {
  const desktop = getDesktopBridge();
  if (desktop) {
    if (desktop.platform === 'win32') return 'electron-windows';
    if (desktop.platform === 'darwin') return 'electron-macos';
    return 'electron-other';
  }

  try {
    if (typeof window !== 'undefined' && Capacitor.isNativePlatform()) {
      const platform = Capacitor.getPlatform();
      if (platform === 'ios') return 'capacitor-ios';
      if (platform === 'android') return 'capacitor-android';
    }
  } catch {
    // Non-Capacitor runtime
  }

  return 'browser';
}

export function isNativeBiometricRuntime(): boolean {
  const env = detectBiometricRuntimeEnvironment();
  return (
    env === 'electron-windows' ||
    env === 'electron-macos' ||
    env === 'capacitor-ios' ||
    env === 'capacitor-android'
  );
}

/**
 * Removes any legacy WebAuthn passkey metadata without touching notes, settings, or local PIN.
 */
export function purgeLegacyWebAuthnPasskeyData(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const raw = localStorage.getItem(LEGACY_BIOMETRIC_CRED_KEY);
    if (!raw) return;
    localStorage.removeItem(LEGACY_BIOMETRIC_CRED_KEY);
  } catch {
    // ignore storage errors
  }
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function derivePinHash(pin: string, saltBytes: Uint8Array): Promise<string> {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const saltCopy = new Uint8Array(saltBytes.length);
  saltCopy.set(saltBytes);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltCopy,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

export function isValidFiveDigitPin(pin: string): boolean {
  return /^\d{5}$/.test(pin);
}

export function hasPinConfigured(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const raw = localStorage.getItem(PIN_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<StoredPinRecord>;
    return typeof parsed.saltHex === 'string' && typeof parsed.hashHex === 'string';
  } catch {
    return false;
  }
}

export async function setupFiveDigitPin(pin: string): Promise<void> {
  if (!isValidFiveDigitPin(pin)) {
    throw new Error('PIN must be exactly 5 digits.');
  }
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const hashHex = await derivePinHash(pin, salt);
  const record: StoredPinRecord = {
    saltHex: bytesToHex(salt),
    hashHex,
    createdAt: Date.now(),
  };
  localStorage.setItem(PIN_STORAGE_KEY, JSON.stringify(record));
}

export function clearPinConfiguration(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(PIN_STORAGE_KEY);
    localStorage.removeItem(LEGACY_BIOMETRIC_CRED_KEY);
  } catch {
    // ignore
  }
}

export async function verifyFiveDigitPin(pin: string): Promise<boolean> {
  if (!isValidFiveDigitPin(pin)) return false;
  try {
    if (typeof localStorage === 'undefined') return false;
    const raw = localStorage.getItem(PIN_STORAGE_KEY);
    if (!raw) return false;
    const record = JSON.parse(raw) as StoredPinRecord;
    const salt = hexToBytes(record.saltHex);
    const derived = await derivePinHash(pin, salt);
    return constantTimeEquals(derived, record.hashHex);
  } catch {
    return false;
  }
}

function formatCapacitorBiometricError(err: unknown, fallback: string): LocalBiometricAuthResult {
  const errorObj = err as { code?: string; message?: string } | null;
  const code = (errorObj?.code || '').toUpperCase();
  const msg = (errorObj?.message || '').toLowerCase();

  if (code === 'CANCELLED' || msg.includes('cancel') || msg.includes('fallback')) {
    return {
      ok: false,
      cancelled: true,
      error: 'Biometric authentication was cancelled. NeXus remains locked.',
    };
  }
  if (code === 'LOCKOUT') {
    return {
      ok: false,
      lockedOut: true,
      error:
        'Biometric unlock is temporarily locked by the operating system. Unlock your device or use your 5-digit recovery PIN.',
    };
  }
  if (code === 'NOT_AVAILABLE') {
    return {
      ok: false,
      error:
        'Biometrics are not enabled or enrolled on this device. Check your device security settings.',
    };
  }
  return {
    ok: false,
    error: errorObj?.message || fallback,
  };
}

/**
 * Checks native OS local biometric capability strictly for the actual runtime environment.
 * NEVER uses WebAuthn passkeys and NEVER simulates biometric support in browsers.
 */
export async function getLocalBiometricCapability(): Promise<LocalBiometricCapability> {
  purgeLegacyWebAuthnPasskeyData();
  const environment = detectBiometricRuntimeEnvironment();

  // 1. Electron Desktop (Windows Hello / macOS Touch ID)
  if (environment === 'electron-windows' || environment === 'electron-macos') {
    const desktop = getDesktopBridge();
    if (!desktop || typeof desktop.getBiometricStatus !== 'function') {
      return {
        environment,
        supported: false,
        available: false,
        provider: 'none',
        label: 'Desktop Biometrics Unavailable',
        message:
          'This desktop build does not expose native biometric verification. Update NeXus Desktop to use Windows Hello or Touch ID.',
      };
    }

    try {
      const status = await desktop.getBiometricStatus();
      return {
        environment,
        supported: Boolean(status.supported),
        available: Boolean(status.available),
        provider: status.provider,
        label: status.label || (environment === 'electron-windows' ? 'Windows Hello' : 'Touch ID'),
        message: status.message,
      };
    } catch {
      return {
        environment,
        supported: true,
        available: false,
        provider: environment === 'electron-windows' ? 'windows-hello' : 'macos-touch-id',
        label: environment === 'electron-windows' ? 'Windows Hello' : 'Touch ID',
        message:
          'Could not check native biometric status on this device. Verify your OS sign-in settings.',
      };
    }
  }

  if (environment === 'electron-other') {
    return {
      environment,
      supported: false,
      available: false,
      provider: 'none',
      label: 'Unavailable',
      message:
        'Native OS biometric unlock is available on Windows (Windows Hello) and macOS (Touch ID). Use a 5-digit local PIN on this system.',
    };
  }

  // 2. Capacitor Native iOS (Apple LocalAuthentication: Face ID / Touch ID)
  if (environment === 'capacitor-ios') {
    try {
      const res = await BiometricAuthNative.isAvailable();
      const biometryType = (res?.biometryType || '').toLowerCase();
      const isFaceId = biometryType === 'faceid';
      const isTouchId = biometryType === 'touchid';
      const provider: LocalBiometricProvider = isFaceId
        ? 'ios-face-id'
        : isTouchId
          ? 'ios-touch-id'
          : 'none';
      const label = isFaceId ? 'Face ID' : isTouchId ? 'Touch ID' : 'Face ID / Touch ID';

      if (res?.available) {
        return {
          environment,
          supported: true,
          available: true,
          provider,
          label,
          message: `${label} is ready via Apple LocalAuthentication (works completely offline).`,
        };
      }
      return {
        environment,
        supported: true,
        available: false,
        provider,
        label,
        message:
          res?.errorMessage ||
          'Face ID or Touch ID is not set up on this device. Enable it in iOS Settings > Face ID & Passcode.',
      };
    } catch {
      return {
        environment,
        supported: true,
        available: false,
        provider: 'none',
        label: 'Face ID / Touch ID',
        message: 'Could not access Apple LocalAuthentication on this device.',
      };
    }
  }

  // 3. Capacitor Native Android (Android BiometricPrompt)
  if (environment === 'capacitor-android') {
    try {
      const res = await BiometricAuthNative.isAvailable();
      if (res?.available) {
        return {
          environment,
          supported: true,
          available: true,
          provider: 'android-biometric',
          label: 'Android Biometrics',
          message: 'Android BiometricPrompt is ready on this device (works completely offline).',
        };
      }
      return {
        environment,
        supported: true,
        available: false,
        provider: 'android-biometric',
        label: 'Android Biometrics',
        message:
          res?.errorMessage ||
          'Biometric unlock is not configured on this Android device. Set up Fingerprint or Face unlock in Android Settings.',
      };
    } catch {
      return {
        environment,
        supported: false,
        available: false,
        provider: 'none',
        label: 'Android Biometrics Unavailable',
        message:
          'Native Android BiometricPrompt plugin is not available in this build. You can still protect NeXus with a 5-digit local PIN.',
      };
    }
  }

  // 4. Web Browser Environment — Do NOT force WebAuthn passkeys or simulate biometrics
  return {
    environment: 'browser',
    supported: false,
    available: false,
    provider: 'none',
    label: 'Unavailable in Web Browser',
    message:
      'Native local biometric unlock requires the NeXus Windows Desktop app (Windows Hello) or native mobile app (Face ID, Touch ID, or Android BiometricPrompt). Standard web browsers do not provide local OS biometric authentication without online passkeys. You can use a local 5-digit PIN here.',
  };
}

/**
 * Triggers genuine operating-system local biometric verification.
 * Never bypasses authentication, never stores biometric data, and never fakes success.
 */
export async function authenticateLocalBiometric(
  reason = 'Unlock NeXus'
): Promise<LocalBiometricAuthResult> {
  const environment = detectBiometricRuntimeEnvironment();

  // 1. Electron Desktop (Windows Hello / macOS Touch ID)
  if (environment === 'electron-windows' || environment === 'electron-macos') {
    const desktop = getDesktopBridge();
    if (!desktop || typeof desktop.authenticateBiometric !== 'function') {
      return {
        ok: false,
        error: 'Native desktop biometric authentication is unavailable in this build.',
      };
    }
    try {
      const result = await desktop.authenticateBiometric(reason);
      if (result && result.ok === true) {
        return { ok: true };
      }
      return {
        ok: false,
        cancelled: Boolean(result?.cancelled),
        lockedOut: Boolean(result?.lockedOut),
        error: result?.error || 'Biometric verification did not succeed. NeXus remains locked.',
      };
    } catch {
      return {
        ok: false,
        error: 'Could not communicate with the operating system authentication prompt.',
      };
    }
  }

  // 2. Capacitor Native Mobile (iOS LocalAuthentication / Android BiometricPrompt)
  if (environment === 'capacitor-ios' || environment === 'capacitor-android') {
    try {
      const res = await BiometricAuthNative.authenticate({
        reason,
        // Allow OS device passcode fallback when no 5-digit app recovery PIN is configured
        allowDevicePasscodeFallback: !hasPinConfigured(),
      });
      if (res && res.authenticated === true) {
        return { ok: true };
      }
      return {
        ok: false,
        error: 'Biometric verification failed. NeXus remains locked.',
      };
    } catch (err) {
      return formatCapacitorBiometricError(
        err,
        'Biometric verification failed. NeXus remains locked.'
      );
    }
  }

  // 3. Unsupported environment (web browser / unsupported desktop OS)
  return {
    ok: false,
    error:
      'Native local biometric unlock is unavailable in this environment. Open NeXus in the desktop or native mobile app, or unlock with your 5-digit PIN.',
  };
}

// === App Lock State & Auto-Lock Helpers ===

export function isBiometricUnlockEffective(settings: UserSettings): boolean {
  return Boolean(settings.biometricUnlockEnabled && isNativeBiometricRuntime());
}

export function isPinLockEffective(settings: UserSettings): boolean {
  return Boolean(settings.pinLockEnabled && hasPinConfigured());
}

export function isAnyAppLockEnabled(settings: UserSettings): boolean {
  return isBiometricUnlockEffective(settings) || isPinLockEffective(settings);
}

export function markAppLocked(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LOCK_STATE_STORAGE_KEY, 'locked');
    }
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(SESSION_UNLOCKED_KEY);
    }
  } catch {
    // ignore
  }
}

export function markAppUnlocked(nowMs = Date.now()): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LOCK_STATE_STORAGE_KEY, 'unlocked');
      localStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, String(nowMs));
    }
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(SESSION_UNLOCKED_KEY, '1');
    }
  } catch {
    // ignore
  }
}

export function recordUserActivity(nowMs = Date.now()): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, String(nowMs));
    }
  } catch {
    // ignore
  }
}

export function getLastActivityMs(): number {
  try {
    if (typeof localStorage === 'undefined') return 0;
    const raw = localStorage.getItem(LAST_ACTIVITY_STORAGE_KEY);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) ? parsed : 0;
  } catch {
    return 0;
  }
}

export function isInactivityExpired(
  delay: AutoLockDelay,
  lastActivityMs: number,
  nowMs = Date.now()
): boolean {
  const threshold = getAutoLockDurationMs(delay);
  if (threshold === null) return false;
  if (threshold === 0) return true;
  if (!lastActivityMs || lastActivityMs <= 0) return true;
  return nowMs - lastActivityMs >= threshold;
}

/**
 * Evaluates whether NeXus must present the lock screen at startup.
 */
export function shouldStartLockedOnLaunch(
  settings: UserSettings,
  nowMs = Date.now()
): boolean {
  if (!isAnyAppLockEnabled(settings)) return false;

  // Biometric unlock always requires authentication when NeXus launches if lockOnClose is enabled (default true),
  // or if explicitly locked, or if the inactivity period elapsed.
  try {
    const persistedState =
      typeof localStorage !== 'undefined' ? localStorage.getItem(LOCK_STATE_STORAGE_KEY) : null;
    if (persistedState === 'locked') return true;

    const hasOpenSession =
      typeof sessionStorage !== 'undefined' &&
      sessionStorage.getItem(SESSION_UNLOCKED_KEY) === '1';

    if (settings.lockOnClose && !hasOpenSession) {
      return true;
    }

    if (isInactivityExpired(settings.autoLockDelay, getLastActivityMs(), nowMs)) {
      return true;
    }

    // If neither explicitly unlocked in this session nor previously marked unlocked, require auth on launch
    if (persistedState !== 'unlocked') {
      return true;
    }
  } catch {
    return true;
  }

  return false;
}
