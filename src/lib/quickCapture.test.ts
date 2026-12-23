import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_USER_SETTINGS,
  createBlankDraftNote,
  type ContentNotePage,
  type StickyNote,
} from '../types/notes';
import {
  applyQuickCaptureSubmission,
  hasQuickCaptureContent,
  sanitizeCapturedText,
} from './quickCapture';

test('sanitizeCapturedText removes script tags and javascript: URIs while keeping normal URLs inert', () => {
  const dirty = 'Check https://example.com <script>alert(1)</script> and javascript:evil()\r\nLine 2';
  const clean = sanitizeCapturedText(dirty);
  assert.ok(clean.includes('https://example.com'));
  assert.ok(clean.includes('\nLine 2'));
  assert.doesNotMatch(clean, /<script/i);
  assert.doesNotMatch(clean, /javascript:/i);
});

test('hasQuickCaptureContent accurately detects unsaved content', () => {
  assert.equal(hasQuickCaptureContent('', '   ', []), false);
  assert.equal(hasQuickCaptureContent('Title', '', []), true);
  assert.equal(hasQuickCaptureContent('', 'Body text', []), true);
  assert.equal(
    hasQuickCaptureContent('', '', [
      { imageId: 'img1', name: 'shot.png', width: 200, height: 100, dataUrl: 'data:image/png;base64,AA', createdAt: 1 },
    ]),
    true
  );
});

test('Quick Capture creates a new note with auto-numbering and image pages without mutating existing notes', () => {
  const settings = { ...DEFAULT_USER_SETTINGS, nextUntitledNumber: 4 };
  const result = applyQuickCaptureSubmission([], settings, {
    mode: 'new',
    title: '',
    text: 'Captured thought',
    images: [
      {
        imageId: 'img_cap_1',
        name: 'Clipboard Image',
        width: 800,
        height: 600,
        dataUrl: 'data:image/png;base64,AA',
        createdAt: 100,
      },
    ],
  });

  assert.equal(result.ok, true);
  assert.equal(result.nextNotes?.length, 1);
  assert.equal(result.nextSettings?.nextUntitledNumber, 5);

  const created = result.nextNotes![0];
  assert.equal(created.title, 'NeXus 4');
  assert.equal(created.isAutoTitle, true);
  assert.equal(created.pages.length, 2);
  assert.equal(created.pages[0].kind, 'content');
  assert.equal((created.pages[0] as ContentNotePage).body, 'Captured thought');
  assert.equal(created.pages[1].kind, 'image');
  assert.equal(created.pages[1].imageId, 'img_cap_1');
});

test('Quick Capture appends to existing note text page, todo page, or new page without duplicating notes', () => {
  const existing: StickyNote = {
    ...createBlankDraftNote(DEFAULT_USER_SETTINGS, 'local', 'note'),
    id: 'note_existing',
    title: 'Project Log',
    isDraft: false,
  };
  (existing.pages[0] as ContentNotePage).body = 'Initial line';

  const appendSame = applyQuickCaptureSubmission([existing], DEFAULT_USER_SETTINGS, {
    mode: 'append',
    title: '',
    text: 'Appended line',
    images: [],
    targetNoteId: 'note_existing',
    targetPageId: existing.pages[0].id,
  });

  assert.equal(appendSame.ok, true);
  assert.equal(appendSame.nextNotes?.length, 1);
  assert.equal((appendSame.nextNotes![0].pages[0] as ContentNotePage).body, 'Initial line\n\nAppended line');

  const appendNewPage = applyQuickCaptureSubmission(appendSame.nextNotes!, DEFAULT_USER_SETTINGS, {
    mode: 'append',
    title: '',
    text: 'Page 2 content',
    images: [],
    targetNoteId: 'note_existing',
    targetPageId: '__new_page__',
  });

  assert.equal(appendNewPage.ok, true);
  assert.equal(appendNewPage.nextNotes![0].pages.length, 2);
  assert.equal(appendNewPage.savedPageIndex, 1);
  assert.equal((appendNewPage.nextNotes![0].pages[1] as ContentNotePage).body, 'Page 2 content');
});

test('Quick Capture rejects empty submissions and missing destination notes with clear errors', () => {
  const emptyRes = applyQuickCaptureSubmission([], DEFAULT_USER_SETTINGS, {
    mode: 'new',
    title: '   ',
    text: '',
    images: [],
  });
  assert.equal(emptyRes.ok, false);
  assert.ok(emptyRes.error);

  const missingDest = applyQuickCaptureSubmission([], DEFAULT_USER_SETTINGS, {
    mode: 'append',
    title: '',
    text: 'Hello',
    images: [],
    targetNoteId: 'does_not_exist',
  });
  assert.equal(missingDest.ok, false);
  assert.ok(missingDest.error);
});
