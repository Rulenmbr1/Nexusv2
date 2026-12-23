import {
  MAX_PAGES_PER_NOTE,
  MAX_ROTATION_NUMBER,
  createBlankContentPage,
  createBlankDraftNote,
  createId,
  type ImageNotePage,
  type NotePage,
  type StickyNote,
  type UserSettings,
} from '../types/notes';

export interface QuickCaptureImageAttachment {
  imageId: string;
  name: string;
  width: number;
  height: number;
  dataUrl: string;
  createdAt: number;
}

export interface QuickCaptureSubmission {
  mode: 'new' | 'append';
  title: string;
  text: string;
  images: QuickCaptureImageAttachment[];
  targetNoteId?: string;
  /** Target content page ID to append text into, or '__new_page__' to create a new page */
  targetPageId?: string;
}

export interface QuickCaptureResult {
  ok: boolean;
  error?: string;
  savedNoteId?: string;
  savedPageIndex?: number;
  nextNotes?: StickyNote[];
  nextSettings?: UserSettings;
}

/**
 * Sanitizes captured plain text without executing scripts or opening links.
 * Strips dangerous script tags and null/control characters while preserving user newlines and URLs as inert text.
 */
export function sanitizeCapturedText(raw: string): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/\u0000/g, '')
    .replace(/\r\n/g, '\n');
}

export function hasQuickCaptureContent(
  title: string,
  text: string,
  images: QuickCaptureImageAttachment[]
): boolean {
  return title.trim().length > 0 || text.trim().length > 0 || images.length > 0;
}

/**
 * Pure persistence transformer for Quick Capture submissions.
 * Creates a new note or appends safely to an existing note/page without duplicating notes or losing existing data.
 */
export function applyQuickCaptureSubmission(
  notes: StickyNote[],
  settings: UserSettings,
  submission: QuickCaptureSubmission
): QuickCaptureResult {
  const cleanTitle = sanitizeCapturedText(submission.title).trim().slice(0, 140);
  const cleanText = sanitizeCapturedText(submission.text).trim();
  const images = Array.isArray(submission.images) ? submission.images : [];

  if (!cleanTitle && !cleanText && images.length === 0) {
    return { ok: false, error: 'Type some text or paste an image before saving.' };
  }

  const now = Date.now();

  if (submission.mode === 'new') {
    const draft = createBlankDraftNote(settings, 'local', 'note');
    let finalTitle = cleanTitle;
    let isAutoTitle = false;
    let autoTitleNumber = 0;
    let nextSettings = settings;

    if (!finalTitle) {
      if (settings.nextUntitledNumber > MAX_ROTATION_NUMBER) {
        return {
          ok: false,
          error:
            'Untitled note counter reached 1000. Enter a custom title or reset numbering in NeXus Settings.',
        };
      }
      autoTitleNumber = settings.nextUntitledNumber;
      finalTitle = `NeXus ${autoTitleNumber}`;
      isAutoTitle = true;
      nextSettings = {
        ...settings,
        nextUntitledNumber: autoTitleNumber + 1,
      };
    }

    const pages: NotePage[] = [];
    if (cleanText || images.length === 0) {
      const contentPage = createBlankContentPage('note');
      contentPage.body = cleanText;
      pages.push(contentPage);
    }

    let imgNum = 1;
    for (const img of images) {
      if (pages.length >= MAX_PAGES_PER_NOTE) break;
      const imgPage: ImageNotePage = {
        id: createId('pg'),
        kind: 'image',
        imageId: img.imageId,
        title: img.name && img.name !== 'Clipboard Image' ? img.name.slice(0, 120) : `Image ${imgNum}`,
        isAutoTitle: !img.name || img.name === 'Clipboard Image',
        imageNumber: imgNum,
        width: img.width || 600,
        height: img.height || 400,
        createdAt: img.createdAt || now,
      };
      pages.push(imgPage);
      imgNum += 1;
    }

    const newNote: StickyNote = {
      ...draft,
      title: finalTitle,
      isAutoTitle,
      autoTitleNumber,
      pages,
      nextImageNumber: imgNum,
      createdAtMs: now,
      updatedAtMs: now,
      isDraft: false,
    };

    return {
      ok: true,
      savedNoteId: newNote.id,
      savedPageIndex: 0,
      nextNotes: [newNote, ...notes],
      nextSettings,
    };
  }

  // Append to existing note
  const targetNote = notes.find((n) => n.id === submission.targetNoteId);
  if (!targetNote) {
    return {
      ok: false,
      error: 'The selected destination note could not be found. Choose another note or create a new note.',
    };
  }

  const nextPages: NotePage[] = [...targetNote.pages];
  let savedPageIndex = 0;

  if (cleanText) {
    if (submission.targetPageId === '__new_page__') {
      if (nextPages.length >= MAX_PAGES_PER_NOTE) {
        return {
          ok: false,
          error: `This note already has the maximum ${MAX_PAGES_PER_NOTE} pages.`,
        };
      }
      const newPage = createBlankContentPage('note');
      newPage.body = cleanText;
      nextPages.push(newPage);
      savedPageIndex = nextPages.length - 1;
    } else {
      let targetIdx = submission.targetPageId
        ? nextPages.findIndex((p) => p.id === submission.targetPageId && p.kind === 'content')
        : nextPages.findIndex((p) => p.kind === 'content');

      if (targetIdx === -1) {
        if (nextPages.length >= MAX_PAGES_PER_NOTE) {
          return {
            ok: false,
            error: `This note already has the maximum ${MAX_PAGES_PER_NOTE} pages.`,
          };
        }
        const newPage = createBlankContentPage('note');
        newPage.body = cleanText;
        nextPages.push(newPage);
        savedPageIndex = nextPages.length - 1;
      } else {
        const existingPage = nextPages[targetIdx];
        if (existingPage.kind === 'content') {
          if (existingPage.noteType === 'todo') {
            const lines = cleanText
              .split('\n')
              .map((l) => l.trim())
              .filter(Boolean);
            nextPages[targetIdx] = {
              ...existingPage,
              todoItems: [
                ...existingPage.todoItems.filter((t) => t.text.trim().length > 0),
                ...lines.map((line) => ({ id: createId('td'), text: line, done: false })),
              ],
            };
          } else if (existingPage.noteType === 'list') {
            const lines = cleanText
              .split('\n')
              .map((l) => l.trim())
              .filter(Boolean);
            nextPages[targetIdx] = {
              ...existingPage,
              listItems: [
                ...existingPage.listItems.filter((l) => l.text.trim().length > 0),
                ...lines.map((line) => ({ id: createId('li'), text: line })),
              ],
            };
          } else {
            const sep = existingPage.body.trim().length > 0 ? '\n\n' : '';
            nextPages[targetIdx] = {
              ...existingPage,
              body: `${existingPage.body}${sep}${cleanText}`,
            };
          }
          savedPageIndex = targetIdx;
        }
      }
    }
  }

  let nextImgNum = Math.max(1, targetNote.nextImageNumber || 1);
  for (const img of images) {
    if (nextPages.length >= MAX_PAGES_PER_NOTE) {
      return {
        ok: false,
        error: `Could not attach all images because the note reached the ${MAX_PAGES_PER_NOTE}-page limit.`,
      };
    }
    const imgPage: ImageNotePage = {
      id: createId('pg'),
      kind: 'image',
      imageId: img.imageId,
      title: `Image ${nextImgNum}`,
      isAutoTitle: true,
      imageNumber: nextImgNum,
      width: img.width || 600,
      height: img.height || 400,
      createdAt: img.createdAt || now,
    };
    nextPages.push(imgPage);
    savedPageIndex = nextPages.length - 1;
    nextImgNum += 1;
  }

  const updatedNote: StickyNote = {
    ...targetNote,
    pages: nextPages,
    nextImageNumber: nextImgNum,
    updatedAtMs: now,
    isDraft: false,
  };

  return {
    ok: true,
    savedNoteId: updatedNote.id,
    savedPageIndex,
    nextNotes: notes.map((n) => (n.id === updatedNote.id ? updatedNote : n)),
    nextSettings: settings,
  };
}
