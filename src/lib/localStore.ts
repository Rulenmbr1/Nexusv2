import {
  DEFAULT_USER_SETTINGS,
  createBlankContentPage,
  createId,
  type ContentNotePage,
  type ImageNotePage,
  type NotePage,
  type StickyNote,
  type UserSettings,
} from '../types/notes';

const NOTES_KEY = 'inotes_saved_notes_v1';
const SETTINGS_KEY = 'inotes_user_settings_v1';
const OPEN_WINDOWS_KEY = 'inotes_open_windows_v1';

/**
 * Safely migrates any legacy single-page notes into the multi-page format
 * where text content and pasted images always live on separate pages.
 */
function normalizeContentPage(raw: ContentNotePage): ContentNotePage {
  return {
    ...raw,
    handwritingStrokes: Array.isArray(raw.handwritingStrokes) ? raw.handwritingStrokes : [],
    handwritingGuide:
      raw.handwritingGuide === 'lined' ||
      raw.handwritingGuide === 'dot' ||
      raw.handwritingGuide === 'grid' ||
      raw.handwritingGuide === 'blank'
        ? raw.handwritingGuide
        : 'lined',
    handwritingCanvasHeight:
      typeof raw.handwritingCanvasHeight === 'number' && raw.handwritingCanvasHeight >= 320
        ? raw.handwritingCanvasHeight
        : 560,
  };
}

function normalizeNote(raw: Record<string, unknown>): StickyNote {
  if (Array.isArray(raw.pages) && raw.pages.length > 0) {
    const pages = (raw.pages as NotePage[]).map((p) =>
      p.kind === 'content' ? normalizeContentPage(p) : p
    );
    const maxImgNum = pages.reduce(
      (max, p) => (p.kind === 'image' ? Math.max(max, p.imageNumber || 0) : max),
      0
    );
    return {
      ...(raw as unknown as StickyNote),
      pages,
      nextImageNumber:
        typeof raw.nextImageNumber === 'number'
          ? Math.max(raw.nextImageNumber, maxImgNum + 1)
          : maxImgNum + 1,
    };
  }

  // Legacy single-page note migration
  const firstPage: ContentNotePage = {
    id: createId('pg'),
    kind: 'content',
    noteType: (raw.noteType as ContentNotePage['noteType']) || 'note',
    body: typeof raw.body === 'string' ? raw.body : '',
    listStyle: (raw.listStyle as ContentNotePage['listStyle']) || 'bullet',
    listItems: Array.isArray(raw.listItems) ? raw.listItems : [],
    todoItems: Array.isArray(raw.todoItems) ? raw.todoItems : [],
    hasTable: Boolean(raw.hasTable),
    tableHeaders: Array.isArray(raw.tableHeaders) ? raw.tableHeaders : ['Column 1', 'Column 2'],
    tableRows: Array.isArray(raw.tableRows) ? raw.tableRows : [],
    handwritingStrokes: [],
    handwritingGuide: 'lined',
    handwritingCanvasHeight: 560,
  };

  const pages: NotePage[] = [firstPage];
  let nextImgNum = 1;

  if (Array.isArray(raw.imageMeta)) {
    for (const meta of raw.imageMeta as Array<{
      id: string;
      name?: string;
      width?: number;
      height?: number;
      createdAt?: number;
    }>) {
      const imgPage: ImageNotePage = {
        id: createId('pg'),
        kind: 'image',
        imageId: meta.id,
        title: `Image ${nextImgNum}`,
        isAutoTitle: true,
        imageNumber: nextImgNum,
        width: meta.width || 600,
        height: meta.height || 400,
        createdAt: meta.createdAt || Date.now(),
      };
      pages.push(imgPage);
      nextImgNum += 1;
    }
  }

  return {
    id: String(raw.id || createId('note')),
    ownerId: String(raw.ownerId || 'local'),
    title: String(raw.title || 'NeXus 1'),
    isAutoTitle: Boolean(raw.isAutoTitle),
    autoTitleNumber: typeof raw.autoTitleNumber === 'number' ? raw.autoTitleNumber : 0,
    pages: pages.length > 0 ? pages : [createBlankContentPage('note')],
    nextImageNumber: nextImgNum,
    paperColor: (raw.paperColor as StickyNote['paperColor']) || 'butter',
    fontFamily: (raw.fontFamily as StickyNote['fontFamily']) || 'jakarta',
    fontSize: (raw.fontSize as StickyNote['fontSize']) || 'md',
    useCustomKeywords: Boolean(raw.useCustomKeywords),
    keywordRules: Array.isArray(raw.keywordRules) ? raw.keywordRules : [],
    pinned: Boolean(raw.pinned),
    createdAtMs: typeof raw.createdAtMs === 'number' ? raw.createdAtMs : Date.now(),
    updatedAtMs: typeof raw.updatedAtMs === 'number' ? raw.updatedAtMs : Date.now(),
    isDraft: false,
  };
}

export function loadLocalNotes(): StickyNote[] {
  try {
    const raw = localStorage.getItem(NOTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => normalizeNote(item as Record<string, unknown>));
  } catch {
    return [];
  }
}

export function saveLocalNotes(notes: StickyNote[]): void {
  try {
    const persisted = notes.filter((n) => !n.isDraft);
    localStorage.setItem(NOTES_KEY, JSON.stringify(persisted));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadLocalSettings(): UserSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_USER_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_USER_SETTINGS,
      ...parsed,
      globalKeywords: Array.isArray(parsed.globalKeywords)
        ? parsed.globalKeywords
        : DEFAULT_USER_SETTINGS.globalKeywords,
      shortcutOverrides:
        parsed.shortcutOverrides && typeof parsed.shortcutOverrides === 'object'
          ? parsed.shortcutOverrides
          : DEFAULT_USER_SETTINGS.shortcutOverrides,
    };
  } catch {
    return DEFAULT_USER_SETTINGS;
  }
}

export function saveLocalSettings(settings: UserSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadOpenWindowIds(): string[] {
  try {
    const raw = localStorage.getItem(OPEN_WINDOWS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function saveOpenWindowIds(ids: string[]): void {
  try {
    localStorage.setItem(OPEN_WINDOWS_KEY, JSON.stringify(ids));
  } catch {
    // ignore
  }
}
