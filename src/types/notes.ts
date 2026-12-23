export type PaperColorId =
  | 'butter'
  | 'ivory'
  | 'mint'
  | 'sky'
  | 'blush'
  | 'lavender'
  | 'charcoal';

export type FontFamilyId =
  | 'jakarta'
  | 'dmsans'
  | 'lora'
  | 'fraunces'
  | 'caveat'
  | 'mono';

export type FontSizeId = 'sm' | 'md' | 'lg' | 'xl';

export type NoteType = 'note' | 'handwriting' | 'list' | 'todo' | 'table';

export type InputMode = 'keyboard' | 'handwriting';

export type InkTool = 'pen' | 'fountain' | 'highlighter';

export type PaperGuideStyle = 'lined' | 'dot' | 'grid' | 'blank';

export interface InkPoint {
  x: number;
  y: number;
  /** Normalized stylus/touch pressure (0.1..1.0) */
  p: number;
}

export interface InkStroke {
  id: string;
  tool: InkTool;
  /** Semantic ink color ID (e.g. 'ink', 'cobalt', 'crimson') or direct hex */
  color: string;
  size: number;
  points: InkPoint[];
}

export type ListStyle = 'bullet' | 'numbered';

export type SortBy = 'dateDesc' | 'titleAsc';

export type AutoLockDelay = 'immediately' | '1' | '5' | '15' | '30' | 'never';

export type StickyWindowAppearance = 'rounded' | 'sharp' | 'elevated';

export type QuickCaptureDestination = 'new' | 'lastActive' | 'specific';

export interface ShortcutOverride {
  combo?: string;
  enabled?: boolean;
}

export interface KeywordRule {
  id: string;
  keyword: string;
  color: string;
  caseSensitive: boolean;
}

export interface ListItem {
  id: string;
  text: string;
}

export interface TodoItem {
  id: string;
  text: string;
  done: boolean;
}

export interface TableRowData {
  id: string;
  cells: string[];
}

export interface ContentNotePage {
  id: string;
  kind: 'content';
  noteType: NoteType;
  body: string;
  listStyle: ListStyle;
  listItems: ListItem[];
  todoItems: TodoItem[];
  hasTable: boolean;
  tableHeaders: string[];
  tableRows: TableRowData[];
  handwritingStrokes: InkStroke[];
  handwritingGuide: PaperGuideStyle;
  handwritingCanvasHeight: number;
}

export interface ImageNotePage {
  id: string;
  kind: 'image';
  imageId: string;
  /** Optional title for the image; auto-defaults to "Image 1", "Image 2", ... when blank */
  title: string;
  isAutoTitle: boolean;
  imageNumber: number;
  width: number;
  height: number;
  createdAt: number;
}

export type NotePage = ContentNotePage | ImageNotePage;

export interface ImageMeta {
  id: string;
  name: string;
  width: number;
  height: number;
  createdAt: number;
}

export interface StickyNote {
  id: string;
  ownerId: string;
  title: string;
  /** True when the note currently bears an automatic sequential INOTE N label */
  isAutoTitle: boolean;
  /** The assigned sequential number (1..1000), or 0 if never auto-numbered */
  autoTitleNumber: number;
  /** Multi-page structure: images and text are strictly on separate pages */
  pages: NotePage[];
  /** Ascending counter per note for untitled image pages ("Image 1", "Image 2", ...) */
  nextImageNumber: number;
  paperColor: PaperColorId;
  fontFamily: FontFamilyId;
  fontSize: FontSizeId;
  useCustomKeywords: boolean;
  keywordRules: KeywordRule[];
  pinned: boolean;
  createdAtMs: number;
  updatedAtMs: number;
  /** Client-only flag: true until the first non-blank content is entered */
  isDraft?: boolean;
}

export interface UserSettings {
  defaultFont: FontFamilyId;
  defaultFontSize: FontSizeId;
  defaultPaperColor: PaperColorId;
  /** Preferred input mode for new notes: keyboard typing or finger/stylus handwriting */
  defaultInputMode: InputMode;
  /** When enabled, ignores finger touch on the handwriting canvas so palms can rest while using a stylus */
  handwritingStylusOnly: boolean;
  /** Monotonic ascending counter 1..1001 (>1000 triggers rotation reset flow) */
  nextUntitledNumber: number;
  sortBy: SortBy;
  globalKeywords: KeywordRule[];
  stickyAlwaysOnTop: boolean;
  /** Off by default; when enabled in Settings, notes require a 5-digit PIN on launch or when locked */
  pinLockEnabled: boolean;
  /** Off by default; enables local OS biometric unlock (Windows Hello, Face ID, Touch ID, BiometricPrompt) */
  biometricUnlockEnabled: boolean;
  /** Inactivity timeout before NeXus locks automatically when app lock is active */
  autoLockDelay: AutoLockDelay;
  /** When enabled, closing/reopening NeXus requires authentication on next launch */
  lockOnClose: boolean;
  /** Selected UI color theme family (Cobalt Forge, Emerald Steel, Amber Slate) */
  uiTheme: 'cobalt' | 'emerald' | 'amber';
  /** Light or Dark appearance mode for the selected theme family */
  uiMode: 'light' | 'dark';
  /** Sticky Mode 2.0: reopen previously open sticky notes on startup */
  restoreStickyNotesAtStartup: boolean;
  /** Sticky Mode 2.0: default Always on Top state for new sticky windows */
  stickyDefaultAlwaysOnTop: boolean;
  /** Sticky Mode 2.0: default window opacity percentage (45..100) */
  stickyDefaultTransparency: number;
  /** Sticky Mode 2.0: remember per-note sticky window positions & sizes */
  stickyRememberPositions: boolean;
  /** Sticky Mode 2.0: visual edge/shadow style */
  stickyWindowAppearance: StickyWindowAppearance;
  /** Dedicated Keyboard Shortcut System: enable in-app shortcuts */
  appShortcutsEnabled: boolean;
  /** Dedicated Keyboard Shortcut System: enable OS-level global shortcuts */
  globalShortcutsEnabled: boolean;
  /** Per-shortcut key combo and enabled overrides keyed by ShortcutId */
  shortcutOverrides: Record<string, ShortcutOverride>;
  /** Global Quick Capture: enable global quick capture hotkey & window */
  quickCaptureEnabled: boolean;
  /** Global Quick Capture: default save destination */
  quickCaptureDefaultDestination: QuickCaptureDestination;
  /** Global Quick Capture: specific target note ID when destination is 'specific' */
  quickCaptureTargetNoteId: string;
}

export interface FloatingWindowRect {
  noteId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
  pinnedOnTop: boolean;
  minimized: boolean;
}

export const MAX_TABLE_COLS = 3;
export const MAX_TABLE_ROWS = 10;
export const MAX_ROTATION_NUMBER = 1000;
export const MAX_KEYWORD_RULES = 30;
export const MAX_LIST_ITEMS = 150;
export const MAX_PAGES_PER_NOTE = 40;

export interface PaperTheme {
  id: PaperColorId;
  label: string;
  bg: string;
  headerBg: string;
  border: string;
  text: string;
  mutedText: string;
  tableHeaderBg: string;
  tableBorder: string;
  swatch: string;
  isDark: boolean;
  pdfRgb: [number, number, number];
  pdfTextRgb: [number, number, number];
}

export const PAPER_THEMES: Record<PaperColorId, PaperTheme> = {
  butter: {
    id: 'butter',
    label: 'Butter Yellow',
    bg: '#FFF8D6',
    headerBg: '#FDEFA8',
    border: '#E9D68A',
    text: '#1C1917',
    mutedText: '#6B5E34',
    tableHeaderBg: '#F9E694',
    tableBorder: '#DEC872',
    swatch: '#FDE047',
    isDark: false,
    pdfRgb: [255, 248, 214],
    pdfTextRgb: [28, 25, 23],
  },
  ivory: {
    id: 'ivory',
    label: 'Warm Ivory',
    bg: '#FFFDF8',
    headerBg: '#F5F2EA',
    border: '#E5E0D5',
    text: '#171717',
    mutedText: '#6B665C',
    tableHeaderBg: '#F0ECE2',
    tableBorder: '#DDD6C8',
    swatch: '#FAF7F0',
    isDark: false,
    pdfRgb: [255, 253, 248],
    pdfTextRgb: [23, 23, 23],
  },
  mint: {
    id: 'mint',
    label: 'Sage Mint',
    bg: '#E8F7EE',
    headerBg: '#D2EEDD',
    border: '#B5DFC7',
    text: '#14291E',
    mutedText: '#3E6550',
    tableHeaderBg: '#CBEAD8',
    tableBorder: '#A3D3B7',
    swatch: '#86EFAC',
    isDark: false,
    pdfRgb: [232, 247, 238],
    pdfTextRgb: [20, 41, 30],
  },
  sky: {
    id: 'sky',
    label: 'Sky Mist',
    bg: '#EAF3FF',
    headerBg: '#D4E6FF',
    border: '#B4D0F7',
    text: '#132238',
    mutedText: '#445F84',
    tableHeaderBg: '#CCE0FD',
    tableBorder: '#A2C2F0',
    swatch: '#93C5FD',
    isDark: false,
    pdfRgb: [234, 243, 255],
    pdfTextRgb: [19, 34, 56],
  },
  blush: {
    id: 'blush',
    label: 'Rose Blush',
    bg: '#FCEEF2',
    headerBg: '#F8DAE3',
    border: '#EBBCCB',
    text: '#2E141E',
    mutedText: '#7A4557',
    tableHeaderBg: '#F5D0DC',
    tableBorder: '#E3AEC0',
    swatch: '#FDA4AF',
    isDark: false,
    pdfRgb: [252, 238, 242],
    pdfTextRgb: [46, 20, 30],
  },
  lavender: {
    id: 'lavender',
    label: 'Iris Fog',
    bg: '#F3EEFC',
    headerBg: '#E4D9F9',
    border: '#CFC0EE',
    text: '#211636',
    mutedText: '#5C4882',
    tableHeaderBg: '#DDD0F6',
    tableBorder: '#C1AFE7',
    swatch: '#C4B5FD',
    isDark: false,
    pdfRgb: [243, 238, 252],
    pdfTextRgb: [33, 22, 54],
  },
  charcoal: {
    id: 'charcoal',
    label: 'Graphite Dark',
    bg: '#23262B',
    headerBg: '#1B1E23',
    border: '#383C44',
    text: '#F3F4F6',
    mutedText: '#9CA3AF',
    tableHeaderBg: '#2D3138',
    tableBorder: '#434852',
    swatch: '#23262B',
    isDark: true,
    pdfRgb: [35, 38, 43],
    pdfTextRgb: [243, 244, 246],
  },
};

export interface FontOption {
  id: FontFamilyId;
  label: string;
  className: string;
  cssFamily: string;
  pdfFont: 'helvetica' | 'times' | 'courier';
}

export const FONT_OPTIONS: FontOption[] = [
  {
    id: 'jakarta',
    label: 'Jakarta Sans',
    className: 'font-note-jakarta',
    cssFamily: "'Plus Jakarta Sans', -apple-system, sans-serif",
    pdfFont: 'helvetica',
  },
  {
    id: 'dmsans',
    label: 'DM Sans',
    className: 'font-note-dmsans',
    cssFamily: "'DM Sans', -apple-system, sans-serif",
    pdfFont: 'helvetica',
  },
  {
    id: 'lora',
    label: 'Lora Serif',
    className: 'font-note-lora',
    cssFamily: "'Lora', Georgia, serif",
    pdfFont: 'times',
  },
  {
    id: 'fraunces',
    label: 'Fraunces',
    className: 'font-note-fraunces',
    cssFamily: "'Fraunces', Georgia, serif",
    pdfFont: 'times',
  },
  {
    id: 'caveat',
    label: 'Caveat Script',
    className: 'font-note-caveat',
    cssFamily: "'Caveat', cursive",
    pdfFont: 'times',
  },
  {
    id: 'mono',
    label: 'JetBrains Mono',
    className: 'font-note-mono',
    cssFamily: "'JetBrains Mono', monospace",
    pdfFont: 'courier',
  },
];

export const FONT_SIZE_MAP: Record<FontSizeId, { label: string; px: number; leading: number }> = {
  sm: { label: 'Small', px: 14, leading: 22 },
  md: { label: 'Regular', px: 16, leading: 26 },
  lg: { label: 'Large', px: 19, leading: 30 },
  xl: { label: 'Extra Large', px: 23, leading: 35 },
};

export const KEYWORD_COLOR_SWATCHES = [
  { label: 'Crimson', hex: '#DC2626' },
  { label: 'Amber', hex: '#B45309' },
  { label: 'Emerald', hex: '#047857' },
  { label: 'Cobalt', hex: '#1D4ED8' },
  { label: 'Violet', hex: '#6D28D9' },
  { label: 'Magenta', hex: '#BE185D' },
  { label: 'Teal', hex: '#0F766E' },
  { label: 'Orange', hex: '#C2410C' },
];

export const DEFAULT_USER_SETTINGS: UserSettings = {
  defaultFont: 'jakarta',
  defaultFontSize: 'md',
  defaultPaperColor: 'butter',
  defaultInputMode: 'keyboard',
  handwritingStylusOnly: false,
  nextUntitledNumber: 1,
  sortBy: 'dateDesc',
  globalKeywords: [
    { id: 'kw-urgent', keyword: 'URGENT', color: '#DC2626', caseSensitive: false },
    { id: 'kw-important', keyword: 'IMPORTANT', color: '#B45309', caseSensitive: false },
    { id: 'kw-done', keyword: 'DONE', color: '#047857', caseSensitive: false },
  ],
  stickyAlwaysOnTop: false,
  pinLockEnabled: false,
  biometricUnlockEnabled: false,
  autoLockDelay: '5',
  lockOnClose: true,
  uiTheme: 'cobalt',
  uiMode: 'light',
  restoreStickyNotesAtStartup: true,
  stickyDefaultAlwaysOnTop: true,
  stickyDefaultTransparency: 100,
  stickyRememberPositions: true,
  stickyWindowAppearance: 'rounded',
  appShortcutsEnabled: true,
  globalShortcutsEnabled: true,
  shortcutOverrides: {},
  quickCaptureEnabled: true,
  quickCaptureDefaultDestination: 'new',
  quickCaptureTargetNoteId: '',
};

export function createId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function createBlankContentPage(noteType: NoteType = 'note'): ContentNotePage {
  return {
    id: createId('pg'),
    kind: 'content',
    noteType,
    body: '',
    listStyle: 'bullet',
    listItems: noteType === 'list' ? [{ id: createId('li'), text: '' }] : [],
    todoItems: noteType === 'todo' ? [{ id: createId('td'), text: '', done: false }] : [],
    hasTable: noteType === 'table',
    tableHeaders: ['Column 1', 'Column 2', 'Column 3'].slice(0, noteType === 'table' ? 3 : 2),
    tableRows:
      noteType === 'table'
        ? [
            { id: createId('row'), cells: ['', '', ''] },
            { id: createId('row'), cells: ['', '', ''] },
          ]
        : [],
    handwritingStrokes: [],
    handwritingGuide: 'lined',
    handwritingCanvasHeight: 560,
  };
}

export function createBlankDraftNote(
  settings: UserSettings,
  ownerId: string,
  noteType?: NoteType
): StickyNote {
  const now = Date.now();
  const resolvedType: NoteType =
    noteType || (settings.defaultInputMode === 'handwriting' ? 'handwriting' : 'note');
  return {
    id: createId('note'),
    ownerId,
    title: '',
    isAutoTitle: true,
    autoTitleNumber: 0,
    pages: [createBlankContentPage(resolvedType)],
    nextImageNumber: 1,
    paperColor: settings.defaultPaperColor,
    fontFamily: settings.defaultFont,
    fontSize: settings.defaultFontSize,
    useCustomKeywords: false,
    keywordRules: [],
    pinned: false,
    createdAtMs: now,
    updatedAtMs: now,
    isDraft: true,
  };
}

export function isContentPageBlank(page: ContentNotePage): boolean {
  const hasBody = page.body.trim().length > 0;
  const hasListText = page.listItems.some((item) => item.text.trim().length > 0);
  const hasTodoText = page.todoItems.some((item) => item.text.trim().length > 0 || item.done);
  const hasTableContent =
    page.hasTable && page.tableRows.some((row) => row.cells.some((c) => c.trim().length > 0));
  const hasHandwriting =
    Array.isArray(page.handwritingStrokes) && page.handwritingStrokes.length > 0;
  return !(hasBody || hasListText || hasTodoText || hasTableContent || hasHandwriting);
}

/**
 * Determines whether a multi-page note has any meaningful content entered by the user.
 * Blank drafts must NEVER be auto-saved.
 */
export function isNoteBlank(note: StickyNote): boolean {
  const hasCustomTitle = !note.isAutoTitle && note.title.trim().length > 0;
  if (hasCustomTitle) return false;

  for (const page of note.pages) {
    if (page.kind === 'image') return false;
    if (!isContentPageBlank(page)) return false;
  }
  return true;
}

export function getNotePreviewSnippet(note: StickyNote): string {
  for (const page of note.pages) {
    if (page.kind === 'content') {
      if (page.body.trim()) return page.body.trim();
      if (Array.isArray(page.handwritingStrokes) && page.handwritingStrokes.length > 0) {
        const count = page.handwritingStrokes.length;
        return `Handwritten note · ${count} ${count === 1 ? 'stroke' : 'strokes'}`;
      }
      const firstTodo = page.todoItems.find((t) => t.text.trim());
      if (firstTodo) return firstTodo.text.trim();
      const firstList = page.listItems.find((l) => l.text.trim());
      if (firstList) return firstList.text.trim();
      if (page.hasTable) return `Table · ${page.tableHeaders.length}×${page.tableRows.length}`;
    } else if (page.kind === 'image') {
      return page.title || `Image ${page.imageNumber}`;
    }
  }
  return '';
}

export function getNoteImageCount(note: StickyNote): number {
  return note.pages.filter((p) => p.kind === 'image').length;
}

export function getNotePrimaryType(note: StickyNote): NoteType {
  const firstContent = note.pages.find((p): p is ContentNotePage => p.kind === 'content');
  return firstContent ? firstContent.noteType : 'note';
}
