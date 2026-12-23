import type { StickyWindowAppearance, UserSettings } from '../types/notes';

export const STICKY_WINDOWS_STATE_KEY = 'nexus_sticky_windows_state_v1';

export interface DisplayWorkArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface StickyWindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PersistedStickyWindowState {
  noteId: string;
  pageIndex: number;
  x?: number;
  y?: number;
  width: number;
  height: number;
  /** Opacity percentage 45..100 */
  transparency: number;
  alwaysOnTop: boolean;
  minimized: boolean;
  /** True while the sticky window is actively open (set false on intentional close) */
  isOpen: boolean;
  updatedAtMs: number;
}

export type StickyWindowsStateMap = Record<string, PersistedStickyWindowState>;

export const MIN_STICKY_WIDTH = 240;
export const MIN_STICKY_HEIGHT = 180;
export const DEFAULT_STICKY_WIDTH = 380;
export const DEFAULT_STICKY_HEIGHT = 420;

export function clampTransparency(pct: number): number {
  if (!Number.isFinite(pct)) return 100;
  return Math.max(45, Math.min(100, Math.round(pct)));
}

export function transparencyToOpacity(pct: number): number {
  return clampTransparency(pct) / 100;
}

export function getStickyAppearanceClasses(appearance: StickyWindowAppearance): string {
  switch (appearance) {
    case 'sharp':
      return 'rounded-none shadow-lg';
    case 'elevated':
      return 'rounded-2xl shadow-2xl';
    case 'rounded':
    default:
      return 'rounded-xl shadow-xl';
  }
}

export function loadStickyWindowsState(): StickyWindowsStateMap {
  try {
    const raw = localStorage.getItem(STICKY_WINDOWS_STATE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out: StickyWindowsStateMap = {};
    for (const [noteId, entry] of Object.entries(parsed as Record<string, unknown>)) {
      if (!entry || typeof entry !== 'object') continue;
      const e = entry as Partial<PersistedStickyWindowState>;
      out[noteId] = {
        noteId,
        pageIndex: typeof e.pageIndex === 'number' && e.pageIndex >= 0 ? Math.floor(e.pageIndex) : 0,
        x: typeof e.x === 'number' && Number.isFinite(e.x) ? Math.round(e.x) : undefined,
        y: typeof e.y === 'number' && Number.isFinite(e.y) ? Math.round(e.y) : undefined,
        width:
          typeof e.width === 'number' && Number.isFinite(e.width)
            ? Math.max(MIN_STICKY_WIDTH, Math.round(e.width))
            : DEFAULT_STICKY_WIDTH,
        height:
          typeof e.height === 'number' && Number.isFinite(e.height)
            ? Math.max(MIN_STICKY_HEIGHT, Math.round(e.height))
            : DEFAULT_STICKY_HEIGHT,
        transparency: clampTransparency(typeof e.transparency === 'number' ? e.transparency : 100),
        alwaysOnTop: typeof e.alwaysOnTop === 'boolean' ? e.alwaysOnTop : true,
        minimized: Boolean(e.minimized),
        isOpen: Boolean(e.isOpen),
        updatedAtMs: typeof e.updatedAtMs === 'number' ? e.updatedAtMs : Date.now(),
      };
    }
    return out;
  } catch {
    return {};
  }
}

export function saveStickyWindowsState(map: StickyWindowsStateMap): void {
  try {
    localStorage.setItem(STICKY_WINDOWS_STATE_KEY, JSON.stringify(map));
  } catch {
    // Ignore quota errors cleanly
  }
}

export function upsertStickyWindowState(
  noteId: string,
  patch: Partial<PersistedStickyWindowState>,
  settings?: Pick<UserSettings, 'stickyDefaultAlwaysOnTop' | 'stickyDefaultTransparency'>
): PersistedStickyWindowState {
  const all = loadStickyWindowsState();
  const prev = all[noteId];
  const next: PersistedStickyWindowState = {
    noteId,
    pageIndex: patch.pageIndex ?? prev?.pageIndex ?? 0,
    x: patch.x !== undefined ? patch.x : prev?.x,
    y: patch.y !== undefined ? patch.y : prev?.y,
    width: Math.max(MIN_STICKY_WIDTH, Math.round(patch.width ?? prev?.width ?? DEFAULT_STICKY_WIDTH)),
    height: Math.max(MIN_STICKY_HEIGHT, Math.round(patch.height ?? prev?.height ?? DEFAULT_STICKY_HEIGHT)),
    transparency: clampTransparency(
      patch.transparency ?? prev?.transparency ?? settings?.stickyDefaultTransparency ?? 100
    ),
    alwaysOnTop:
      patch.alwaysOnTop ?? prev?.alwaysOnTop ?? settings?.stickyDefaultAlwaysOnTop ?? true,
    minimized: patch.minimized ?? prev?.minimized ?? false,
    isOpen: patch.isOpen ?? prev?.isOpen ?? true,
    updatedAtMs: Date.now(),
  };
  all[noteId] = next;
  saveStickyWindowsState(all);
  return next;
}

export function markStickyWindowClosed(noteId: string): void {
  const all = loadStickyWindowsState();
  if (!all[noteId]) return;
  all[noteId] = {
    ...all[noteId],
    isOpen: false,
    minimized: false,
    updatedAtMs: Date.now(),
  };
  saveStickyWindowsState(all);
}

export function removeStickyWindowState(noteId: string): void {
  const all = loadStickyWindowsState();
  if (!all[noteId]) return;
  delete all[noteId];
  saveStickyWindowsState(all);
}

/**
 * Ensures saved sticky window bounds sit visibly within at least one connected display.
 * Supports multi-monitor setups (including negative coordinates on left/top monitors) and
 * Windows display scaling (DIP coordinates).
 */
export function clampBoundsToDisplays(
  bounds: Partial<StickyWindowBounds>,
  displays: DisplayWorkArea[],
  fallbackOffsetIndex = 0
): StickyWindowBounds {
  const primary: DisplayWorkArea = displays[0] || { x: 0, y: 0, width: 1280, height: 800 };
  const targetWidth = Math.max(
    MIN_STICKY_WIDTH,
    Math.min(
      Math.round(bounds.width ?? DEFAULT_STICKY_WIDTH),
      Math.max(MIN_STICKY_WIDTH, primary.width - 32)
    )
  );
  const targetHeight = Math.max(
    MIN_STICKY_HEIGHT,
    Math.min(
      Math.round(bounds.height ?? DEFAULT_STICKY_HEIGHT),
      Math.max(MIN_STICKY_HEIGHT, primary.height - 32)
    )
  );

  if (typeof bounds.x !== 'number' || typeof bounds.y !== 'number') {
    const stagger = (fallbackOffsetIndex % 6) * 32;
    return {
      x: primary.x + Math.max(24, Math.min(primary.width - targetWidth - 24, 64 + stagger)),
      y: primary.y + Math.max(24, Math.min(primary.height - targetHeight - 24, 64 + stagger)),
      width: targetWidth,
      height: targetHeight,
    };
  }

  const bx = Math.round(bounds.x);
  const by = Math.round(bounds.y);

  // Check if at least 80x60 DIP of the window intersects any active display
  const matchingDisplay = displays.find((d) => {
    const overlapW = Math.min(bx + targetWidth, d.x + d.width) - Math.max(bx, d.x);
    const overlapH = Math.min(by + targetHeight, d.y + d.height) - Math.max(by, d.y);
    return overlapW >= 80 && overlapH >= 60;
  });

  if (matchingDisplay) {
    const clampedW = Math.min(targetWidth, Math.max(MIN_STICKY_WIDTH, matchingDisplay.width - 16));
    const clampedH = Math.min(targetHeight, Math.max(MIN_STICKY_HEIGHT, matchingDisplay.height - 16));
    const clampedX = Math.max(
      matchingDisplay.x,
      Math.min(bx, matchingDisplay.x + matchingDisplay.width - clampedW)
    );
    const clampedY = Math.max(
      matchingDisplay.y,
      Math.min(by, matchingDisplay.y + matchingDisplay.height - clampedH)
    );
    return { x: clampedX, y: clampedY, width: clampedW, height: clampedH };
  }

  // Saved position is off-screen (e.g. monitor unplugged): move safely onto primary display
  const safeX = primary.x + Math.round((primary.width - targetWidth) / 2);
  const safeY = primary.y + Math.round((primary.height - targetHeight) / 2);
  return {
    x: Math.max(primary.x + 16, safeX),
    y: Math.max(primary.y + 16, safeY),
    width: targetWidth,
    height: targetHeight,
  };
}
