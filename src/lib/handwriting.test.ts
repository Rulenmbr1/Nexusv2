import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HANDWRITING_DEFAULT_HEIGHT,
  HANDWRITING_HEIGHT_STEP,
  HANDWRITING_LOGICAL_WIDTH,
  HANDWRITING_MAX_HEIGHT,
  appendFilteredPoint,
  clientToLogicalPoint,
  computeStrokeWidth,
  doesPointHitStroke,
  eraseStrokesAlongSegment,
  expandHandwritingHeight,
  resolveInkColorHex,
  shouldAcceptPointerForDrawing,
} from './handwriting';
import {
  DEFAULT_USER_SETTINGS,
  createBlankContentPage,
  createBlankDraftNote,
  getNotePreviewSnippet,
  isContentPageBlank,
  isNoteBlank,
  type InkStroke,
} from '../types/notes';

test('palm rejection accepts finger and stylus by default, rejects touch in stylus-only mode', () => {
  assert.equal(shouldAcceptPointerForDrawing('touch', false, true), true);
  assert.equal(shouldAcceptPointerForDrawing('pen', false, true), true);
  assert.equal(shouldAcceptPointerForDrawing('mouse', false, true), true);

  assert.equal(shouldAcceptPointerForDrawing('touch', true, true), false);
  assert.equal(shouldAcceptPointerForDrawing('pen', true, true), true);
  assert.equal(shouldAcceptPointerForDrawing('mouse', true, true), true);
  assert.equal(shouldAcceptPointerForDrawing('pen', false, false), false);
});

test('clientToLogicalPoint normalizes coordinates accurately and clamps to bounds', () => {
  const rect = { left: 100, top: 50, width: 500, height: 280 };
  const center = clientToLogicalPoint(350, 190, rect, 560, 0.75);
  assert.equal(center.x, HANDWRITING_LOGICAL_WIDTH / 2);
  assert.equal(center.y, 280);
  assert.equal(center.p, 0.75);

  const clamped = clientToLogicalPoint(-50, 9999, rect, 560, 0);
  assert.equal(clamped.x, 0);
  assert.equal(clamped.y, 560);
  assert.equal(clamped.p, 0.5);
});

test('appendFilteredPoint filters jitter points closer than minDistance', () => {
  const p1 = { x: 10, y: 10, p: 0.5 };
  const jitter = { x: 11, y: 10.5, p: 0.5 };
  const moved = { x: 20, y: 14, p: 0.6 };

  let pts = appendFilteredPoint([], p1);
  assert.equal(pts.length, 1);

  pts = appendFilteredPoint(pts, jitter);
  assert.equal(pts.length, 1);

  pts = appendFilteredPoint(pts, moved);
  assert.equal(pts.length, 2);
});

test('computeStrokeWidth varies with stylus pressure and tool', () => {
  const lightPen = computeStrokeWidth(4.5, 'pen', 0.2);
  const heavyPen = computeStrokeWidth(4.5, 'pen', 0.9);
  assert.ok(heavyPen > lightPen);

  const highlighter = computeStrokeWidth(4.5, 'highlighter', 0.5);
  assert.ok(highlighter > heavyPen);
});

test('stroke eraser removes intersected strokes and keeps untouched strokes', () => {
  const strokeA: InkStroke = {
    id: 's1',
    tool: 'pen',
    color: 'ink',
    size: 4.5,
    points: [
      { x: 100, y: 100, p: 0.5 },
      { x: 200, y: 100, p: 0.5 },
    ],
  };
  const strokeB: InkStroke = {
    id: 's2',
    tool: 'pen',
    color: 'cobalt',
    size: 4.5,
    points: [
      { x: 100, y: 300, p: 0.5 },
      { x: 200, y: 300, p: 0.5 },
    ],
  };

  assert.equal(doesPointHitStroke(strokeA, 150, 108, 18), true);
  assert.equal(doesPointHitStroke(strokeB, 150, 108, 18), false);

  const res = eraseStrokesAlongSegment([strokeA, strokeB], { x: 150, y: 80 }, { x: 150, y: 120 }, 16);
  assert.equal(res.removedCount, 1);
  assert.equal(res.remaining.length, 1);
  assert.equal(res.remaining[0].id, 's2');
});

test('expandHandwritingHeight steps upward and caps at max height', () => {
  assert.equal(
    expandHandwritingHeight(HANDWRITING_DEFAULT_HEIGHT),
    HANDWRITING_DEFAULT_HEIGHT + HANDWRITING_HEIGHT_STEP
  );
  assert.equal(expandHandwritingHeight(HANDWRITING_MAX_HEIGHT), HANDWRITING_MAX_HEIGHT);
});

test('ink color resolves adaptively for light and dark sticky paper', () => {
  assert.equal(resolveInkColorHex('ink', false), '#18181B');
  assert.equal(resolveInkColorHex('ink', true), '#F4F4F5');
  assert.equal(resolveInkColorHex('#123456', false), '#123456');
});

test('handwriting strokes mark a note as non-blank and generate preview snippet', () => {
  const note = createBlankDraftNote(
    { ...DEFAULT_USER_SETTINGS, defaultInputMode: 'handwriting' },
    'local'
  );
  assert.equal(note.pages[0].kind, 'content');
  assert.equal(note.pages[0].noteType, 'handwriting');
  assert.equal(isNoteBlank(note), true);

  const page = createBlankContentPage('handwriting');
  page.handwritingStrokes.push({
    id: 'st_1',
    tool: 'fountain',
    color: 'ink',
    size: 4.5,
    points: [
      { x: 50, y: 50, p: 0.6 },
      { x: 90, y: 80, p: 0.7 },
    ],
  });
  note.pages[0] = page;

  assert.equal(isContentPageBlank(page), false);
  assert.equal(isNoteBlank(note), false);
  assert.equal(getNotePreviewSnippet(note), 'Handwritten note · 1 stroke');
});
