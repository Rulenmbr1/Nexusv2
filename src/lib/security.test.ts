import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  AUTO_LOCK_OPTIONS,
  authenticateLocalBiometric,
  detectBiometricRuntimeEnvironment,
  getAutoLockDurationMs,
  getLocalBiometricCapability,
  isAnyAppLockEnabled,
  isBiometricUnlockEffective,
  isInactivityExpired,
  markAppLocked,
  markAppUnlocked,
  setupFiveDigitPin,
  shouldStartLockedOnLaunch,
  verifyFiveDigitPin,
} from './security';
import { DEFAULT_USER_SETTINGS, type UserSettings } from '../types/notes';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function setupMockGlobals(desktopBridge?: Record<string, unknown>) {
  const local = createMemoryStorage();
  const session = createMemoryStorage();
  Object.defineProperty(globalThis, 'localStorage', {
    value: local,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'sessionStorage', {
    value: session,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'window', {
    value: desktopBridge ? { nexusDesktop: desktopBridge } : {},
    configurable: true,
    writable: true,
  });
  return { local, session };
}

test('WebAuthn passkey registration and PublicKeyCredential APIs are completely removed from src and electron', () => {
  const filesToCheck = [
    path.join(process.cwd(), 'src/lib/security.ts'),
    path.join(process.cwd(), 'src/components/PinLockScreen.tsx'),
    path.join(process.cwd(), 'src/components/SettingsModal.tsx'),
    path.join(process.cwd(), 'electron/main.cjs'),
    path.join(process.cwd(), 'electron/preload.cjs'),
  ];

  for (const file of filesToCheck) {
    const content = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(content, /PublicKeyCredential/, `${file} must not reference PublicKeyCredential`);
    assert.doesNotMatch(content, /navigator\.credentials/, `${file} must not call navigator.credentials`);
  }
});

test('browser environment reports native biometric unlock unavailable and never simulates success', async () => {
  setupMockGlobals(undefined);

  assert.equal(detectBiometricRuntimeEnvironment(), 'browser');
  const cap = await getLocalBiometricCapability();
  assert.equal(cap.environment, 'browser');
  assert.equal(cap.supported, false);
  assert.equal(cap.available, false);
  assert.equal(cap.provider, 'none');
  assert.match(cap.message, /Windows Hello|desktop|mobile/i);

  const auth = await authenticateLocalBiometric('Unlock NeXus');
  assert.equal(auth.ok, false);
  assert.ok(auth.error && auth.error.length > 0);

  const settings: UserSettings = { ...DEFAULT_USER_SETTINGS, biometricUnlockEnabled: true };
  assert.equal(isBiometricUnlockEffective(settings), false);
});

test('Electron Windows uses Windows Hello IPC and handles success, failure, and cancel without data loss', async () => {
  let nextAuthResponse: Record<string, unknown> = { ok: true, status: 'verified' };
  const { local } = setupMockGlobals({
    isElectron: true,
    platform: 'win32',
    getBiometricStatus: async () => ({
      supported: true,
      available: true,
      status: 'available',
      provider: 'windows-hello',
      label: 'Windows Hello',
      message: 'Windows Hello is ready.',
    }),
    authenticateBiometric: async () => nextAuthResponse,
  });

  // Seed existing user notes to prove failed auth never deletes notes
  local.setItem('inotes_saved_notes_v1', JSON.stringify([{ id: 'n1', title: 'Keep Me' }]));

  assert.equal(detectBiometricRuntimeEnvironment(), 'electron-windows');
  const cap = await getLocalBiometricCapability();
  assert.equal(cap.supported, true);
  assert.equal(cap.available, true);
  assert.equal(cap.provider, 'windows-hello');

  // 1. Successful Windows Hello verification unlocks NeXus
  nextAuthResponse = { ok: true, status: 'verified' };
  const okRes = await authenticateLocalBiometric('Unlock NeXus');
  assert.equal(okRes.ok, true);

  // 2. Cancelled prompt keeps NeXus locked
  nextAuthResponse = {
    ok: false,
    cancelled: true,
    status: 'cancelled',
    error: 'Windows Hello authentication was cancelled.',
  };
  const cancelRes = await authenticateLocalBiometric('Unlock NeXus');
  assert.equal(cancelRes.ok, false);
  assert.equal(cancelRes.cancelled, true);

  // 3. Failed prompt keeps NeXus locked and leaves user notes untouched
  nextAuthResponse = {
    ok: false,
    status: 'failed',
    error: 'Windows Hello verification did not succeed. NeXus remains locked.',
  };
  const failRes = await authenticateLocalBiometric('Unlock NeXus');
  assert.equal(failRes.ok, false);
  assert.equal(
    JSON.parse(local.getItem('inotes_saved_notes_v1') || '[]')[0]?.title,
    'Keep Me'
  );
});

test('launch lock, lock-on-close, manual lock, and all 6 auto-lock intervals behave accurately', async () => {
  const { session } = setupMockGlobals({
    isElectron: true,
    platform: 'win32',
    getBiometricStatus: async () => ({
      supported: true,
      available: true,
      status: 'available',
      provider: 'windows-hello',
      label: 'Windows Hello',
      message: 'Ready',
    }),
    authenticateBiometric: async () => ({ ok: true, status: 'verified' }),
  });

  // Verify exact 6 auto-lock options from specification
  assert.deepEqual(
    AUTO_LOCK_OPTIONS.map((o) => o.label),
    ['Immediately', 'After 1 minute', 'After 5 minutes', 'After 15 minutes', 'After 30 minutes', 'Never']
  );
  assert.equal(getAutoLockDurationMs('immediately'), 0);
  assert.equal(getAutoLockDurationMs('1'), 60_000);
  assert.equal(getAutoLockDurationMs('5'), 300_000);
  assert.equal(getAutoLockDurationMs('15'), 900_000);
  assert.equal(getAutoLockDurationMs('30'), 1_800_000);
  assert.equal(getAutoLockDurationMs('never'), null);

  // Disabled by default -> never locks on launch
  assert.equal(isAnyAppLockEnabled(DEFAULT_USER_SETTINGS), false);
  assert.equal(shouldStartLockedOnLaunch(DEFAULT_USER_SETTINGS), false);

  // Biometric Unlock enabled -> requires auth on launch
  const bioSettings: UserSettings = {
    ...DEFAULT_USER_SETTINGS,
    biometricUnlockEnabled: true,
    autoLockDelay: '5',
    lockOnClose: true,
  };
  assert.equal(isAnyAppLockEnabled(bioSettings), true);
  assert.equal(shouldStartLockedOnLaunch(bioSettings, 1_000_000), true);

  // After unlocking in current session -> unlocked until inactivity or manual lock or app close
  markAppUnlocked(1_000_000);
  assert.equal(shouldStartLockedOnLaunch(bioSettings, 1_100_000), false);
  assert.equal(isInactivityExpired('5', 1_000_000, 1_299_999), false);
  assert.equal(isInactivityExpired('5', 1_000_000, 1_300_000), true);
  assert.equal(isInactivityExpired('never', 1_000_000, 9_999_999), false);

  // Closing the app clears sessionStorage -> relaunching with lockOnClose=true locks NeXus
  session.clear();
  assert.equal(shouldStartLockedOnLaunch(bioSettings, 1_050_000), true);

  // Manual lock persists locked state even if lockOnClose is false
  const noCloseLock: UserSettings = { ...bioSettings, lockOnClose: false, autoLockDelay: 'never' };
  markAppUnlocked(1_000_000);
  assert.equal(shouldStartLockedOnLaunch(noCloseLock, 1_050_000), false);
  markAppLocked();
  assert.equal(shouldStartLockedOnLaunch(noCloseLock, 1_050_000), true);

  // Local 5-digit recovery PIN works completely offline
  await setupFiveDigitPin('24680');
  assert.equal(await verifyFiveDigitPin('24680'), true);
  assert.equal(await verifyFiveDigitPin('11111'), false);
});
