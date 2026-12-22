import { Capacitor, registerPlugin } from '@capacitor/core';

const PIN_STORAGE_KEY = 'inotes_pin_record_v1';
const BIOMETRIC_CRED_KEY = 'inotes_biometric_cred_v1';
const PBKDF2_ITERATIONS = 100_000;

interface BiometricAuthNativePlugin {
  isAvailable(): Promise<{ available: boolean; biometryType: string; errorMessage?: string }>;
  authenticate(options: { reason: string }): Promise<{ authenticated: boolean; biometryType: string }>;
}

const BiometricAuthNative = registerPlugin<BiometricAuthNativePlugin>('BiometricAuth');

interface StoredPinRecord {
  saltHex: string;
  hashHex: string;
  createdAt: number;
}

interface StoredBiometricRecord {
  credentialIdBase64Url: string;
  mode?: 'native' | 'webauthn';
  biometryType?: string;
  createdAt: number;
}

function isNativeCapacitorApp(): boolean {
  try {
    return typeof window !== 'undefined' && Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function isEmbeddedIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

function isValidWebAuthnRpId(hostname: string): boolean {
  if (!hostname) return false;
  // IPv4 or IPv6 literals are rejected as WebAuthn rp.id per spec
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) || hostname.includes(':')) {
    return false;
  }
  return true;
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

function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBuffer(base64url: string): ArrayBuffer {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4);
  const base64 = (base64url + pad).replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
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

export async function verifyFiveDigitPin(pin: string): Promise<boolean> {
  if (!isValidFiveDigitPin(pin)) return false;
  try {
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

export async function isBiometricPlatformAvailable(): Promise<boolean> {
  try {
    if (isNativeCapacitorApp()) {
      const res = await BiometricAuthNative.isAvailable();
      return Boolean(res?.available);
    }
    if (
      typeof window === 'undefined' ||
      typeof window.PublicKeyCredential === 'undefined' ||
      !navigator.credentials
    ) {
      return false;
    }
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export function hasBiometricPasskey(): boolean {
  try {
    const raw = localStorage.getItem(BIOMETRIC_CRED_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<StoredBiometricRecord>;
    return typeof parsed.credentialIdBase64Url === 'string' && parsed.credentialIdBase64Url.length > 0;
  } catch {
    return false;
  }
}

export function removeBiometricPasskey(): void {
  try {
    localStorage.removeItem(BIOMETRIC_CRED_KEY);
  } catch {
    // ignore
  }
}

function formatNativeBiometricError(err: unknown, fallback: string): string {
  const errorObj = err as { code?: string; message?: string } | null;
  const code = (errorObj?.code || '').toUpperCase();
  const msg = (errorObj?.message || '').toLowerCase();

  if (code === 'CANCELLED' || msg.includes('cancel') || msg.includes('fallback')) {
    return 'Biometric verification was cancelled.';
  }
  if (code === 'LOCKOUT') {
    return 'Face ID / Touch ID is temporarily locked. Unlock your device with your passcode or use your 5-digit PIN.';
  }
  if (code === 'NOT_AVAILABLE') {
    return 'Face ID / Touch ID is not enabled for INotes. Check iOS Settings > Face ID & Passcode.';
  }
  return errorObj?.message || fallback;
}

export async function registerBiometricPasskey(): Promise<{ ok: boolean; error?: string }> {
  // 1. Native iOS / Capacitor path (uses Apple LocalAuthentication Face ID / Touch ID directly)
  if (isNativeCapacitorApp()) {
    try {
      const res = await BiometricAuthNative.authenticate({
        reason: 'Enable Face ID / Touch ID to unlock your protected INotes.',
      });
      if (!res?.authenticated) {
        return { ok: false, error: 'Biometric verification was not completed.' };
      }
      const record: StoredBiometricRecord = {
        credentialIdBase64Url: 'native-local-auth',
        mode: 'native',
        biometryType: res.biometryType || 'biometric',
        createdAt: Date.now(),
      };
      localStorage.setItem(BIOMETRIC_CRED_KEY, JSON.stringify(record));
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: formatNativeBiometricError(
          err,
          'Could not enable Face ID / Touch ID on this device.'
        ),
      };
    }
  }

  // 2. WebAuthn path for Safari / Chrome web browsers
  try {
    if (
      typeof window === 'undefined' ||
      typeof window.PublicKeyCredential === 'undefined' ||
      !navigator.credentials?.create
    ) {
      return { ok: false, error: 'Biometric passkeys are not supported in this browser.' };
    }

    const challenge = new Uint8Array(32);
    const userId = new Uint8Array(16);
    crypto.getRandomValues(challenge);
    crypto.getRandomValues(userId);

    const rp: PublicKeyCredentialRpEntity = isValidWebAuthnRpId(window.location.hostname)
      ? { name: 'INotes', id: window.location.hostname }
      : { name: 'INotes' };

    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp,
        user: {
          id: userId,
          name: 'inotes-device-owner',
          displayName: 'INotes Device Owner',
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 }, // ES256
          { type: 'public-key', alg: -257 }, // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 60000,
        attestation: 'none',
      },
    })) as PublicKeyCredential | null;

    if (!credential) {
      return { ok: false, error: 'Passkey setup was cancelled.' };
    }

    const record: StoredBiometricRecord = {
      credentialIdBase64Url: bufferToBase64Url(credential.rawId),
      mode: 'webauthn',
      createdAt: Date.now(),
    };
    localStorage.setItem(BIOMETRIC_CRED_KEY, JSON.stringify(record));
    return { ok: true };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    const msg = err instanceof Error ? err.message : '';
    const lower = msg.toLowerCase();

    if (
      (name === 'NotAllowedError' || lower.includes('cancel')) &&
      !lower.includes('publickey-credentials-create') &&
      !lower.includes('permissions policy') &&
      !isEmbeddedIframe()
    ) {
      return { ok: false, error: 'Biometric verification was cancelled.' };
    }

    if (isEmbeddedIframe() || lower.includes('permissions policy') || lower.includes('publickey-credentials-create')) {
      return {
        ok: false,
        error:
          'Biometric passkeys are blocked inside embedded preview frames. Open INotes directly in Safari/Chrome or install the iOS app to use Face ID / Touch ID.',
      };
    }

    return {
      ok: false,
      error:
        msg ||
        'Biometric passkey could not be registered on this device. You can continue using your 5-digit PIN.',
    };
  }
}

export async function authenticateWithBiometricPasskey(): Promise<{ ok: boolean; error?: string }> {
  try {
    const raw = localStorage.getItem(BIOMETRIC_CRED_KEY);
    if (!raw) {
      return { ok: false, error: 'No biometric passkey enrolled yet.' };
    }
    const record = JSON.parse(raw) as StoredBiometricRecord;

    // 1. Native iOS / Capacitor path
    if (isNativeCapacitorApp() || record.mode === 'native') {
      if (!isNativeCapacitorApp()) {
        return {
          ok: false,
          error: 'Biometric unlock was enrolled in the native app — enter your 5-digit PIN.',
        };
      }
      const res = await BiometricAuthNative.authenticate({
        reason: 'Unlock your protected INotes.',
      });
      if (!res?.authenticated) {
        return { ok: false, error: 'Biometric verification failed — enter your 5-digit PIN.' };
      }
      return { ok: true };
    }

    // 2. WebAuthn path
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);

    const publicKeyOptions: PublicKeyCredentialRequestOptions = {
      challenge,
      allowCredentials: [
        {
          id: base64UrlToBuffer(record.credentialIdBase64Url),
          type: 'public-key',
          transports: ['internal'],
        },
      ],
      userVerification: 'required',
      timeout: 60000,
    };

    if (isValidWebAuthnRpId(window.location.hostname)) {
      publicKeyOptions.rpId = window.location.hostname;
    }

    const assertion = await navigator.credentials.get({
      publicKey: publicKeyOptions,
    });

    if (!assertion) {
      return { ok: false, error: 'Biometric verification failed.' };
    }
    return { ok: true };
  } catch (err) {
    if (isNativeCapacitorApp()) {
      return {
        ok: false,
        error: formatNativeBiometricError(
          err,
          'Biometric scan failed — enter your 5-digit PIN.'
        ),
      };
    }
    const msg = err instanceof Error ? err.message : '';
    if (msg.toLowerCase().includes('notallowed') || msg.toLowerCase().includes('cancel')) {
      return { ok: false, error: 'Biometric scan cancelled — enter your 5-digit PIN.' };
    }
    return {
      ok: false,
      error: 'Biometric scan unavailable here — enter your 5-digit PIN.',
    };
  }
}
