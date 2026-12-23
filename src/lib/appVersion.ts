/**
 * Canonical NeXus release versioning.
 *
 * Format: "NeXus [Version.build]" (currently "NeXus 2.2")
 * - Fix / maintenance update (no new feature): build increases by 1 (e.g., 2.2 -> 2.3)
 * - New feature update: version increases by 1 and build resets to 0 (e.g., 2.2 -> 3.0)
 */
export interface NeXusVersionParts {
  version: number;
  build: number;
}

export type NeXusUpdateKind = 'fix' | 'feature';

export const APP_VERSION_MAJOR = 3;
export const APP_VERSION_BUILD = 0;
export const APP_VERSION = `${APP_VERSION_MAJOR}.${APP_VERSION_BUILD}`;
export const APP_VERSION_LABEL = `NeXus ${APP_VERSION}`;

export function formatNeXusVersion(parts: NeXusVersionParts): string {
  return `NeXus ${parts.version}.${parts.build}`;
}

export function formatNeXusUpdateFilename(
  parts: NeXusVersionParts,
  target: 'windows-installer' | 'windows-portable' | 'ios-unsigned' | 'ios-signed'
): string {
  const base = formatNeXusVersion(parts);
  switch (target) {
    case 'windows-installer':
      return `${base} Update.exe`;
    case 'windows-portable':
      return `${base} Portable Update.exe`;
    case 'ios-unsigned':
      return `${base} Update-unsigned.ipa`;
    case 'ios-signed':
      return `${base} Update.ipa`;
  }
}

export function computeNextNeXusVersion(
  current: NeXusVersionParts,
  kind: NeXusUpdateKind
): NeXusVersionParts {
  if (kind === 'feature') {
    return {
      version: current.version + 1,
      build: 0,
    };
  }
  return {
    version: current.version,
    build: current.build + 1,
  };
}

export function toSemVer(parts: NeXusVersionParts): string {
  return `${parts.version}.${parts.build}.0`;
}
