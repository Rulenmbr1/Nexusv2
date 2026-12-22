import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Eraser,
  Feather,
  Grid3X3,
  Hand,
  Highlighter,
  Keyboard,
  Pen,
  Plus,
  Redo2,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  createId,
  type InkStroke,
  type InkTool,
  type PaperGuideStyle,
  type PaperTheme,
} from '../types/notes';
import {
  HANDWRITING_DEFAULT_HEIGHT,
  HANDWRITING_LOGICAL_WIDTH,
  HANDWRITING_MAX_HEIGHT,
  INK_COLOR_OPTIONS,
  INK_SIZE_OPTIONS,
  MAX_STROKES_PER_PAGE,
  PAPER_GUIDE_OPTIONS,
  appendFilteredPoint,
  clientToLogicalPoint,
  eraseStrokesAlongSegment,
  expandHandwritingHeight,
  renderInkStroke,
  renderPaperGuide,
  shouldAcceptPointerForDrawing,
} from '../lib/handwriting';

type PadTool = InkTool | 'eraser';

interface HandwritingPadProps {
  pageId: string;
  strokes: InkStroke[];
  guide: PaperGuideStyle;
  canvasHeight: number;
  theme: PaperTheme;
  stylusOnly: boolean;
  compact?: boolean;
  onStrokesChange: (nextStrokes: InkStroke[]) => void;
  onGuideChange: (nextGuide: PaperGuideStyle) => void;
  onCanvasHeightChange: (nextHeight: number) => void;
  onToggleStylusOnly: (next: boolean) => void;
  onSwitchToKeyboard: () => void;
}

const MAX_UNDO_HISTORY = 35;

export const HandwritingPad: React.FC<HandwritingPadProps> = ({
  pageId,
  strokes,
  guide,
  canvasHeight,
  theme,
  stylusOnly,
  compact = false,
  onStrokesChange,
  onGuideChange,
  onCanvasHeightChange,
  onToggleStylusOnly,
  onSwitchToKeyboard,
}) => {
  const [tool, setTool] = useState<PadTool>('pen');
  const [inkColorId, setInkColorId] = useState<string>('ink');
  const [inkSize, setInkSize] = useState<number>(4.5);
  const [activePointerKind, setActivePointerKind] = useState<string | null>(null);
  const [eraserCursor, setEraserCursor] = useState<{ x: number; y: number } | null>(null);

  // Per-page undo / redo history stack
  const [undoStack, setUndoStack] = useState<InkStroke[][]>([]);
  const [redoStack, setRedoStack] = useState<InkStroke[][]>([]);
  const prevPageIdRef = useRef<string>(pageId);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [canvasCssWidth, setCanvasCssWidth] = useState<number>(680);

  // Live drawing refs (avoid 60Hz React state updates while actively drawing)
  const strokesRef = useRef<InkStroke[]>(strokes);
  strokesRef.current = strokes;

  const activeStrokeRef = useRef<InkStroke | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const isErasingRef = useRef<boolean>(false);
  const eraserStartSnapshotRef = useRef<InkStroke[] | null>(null);
  const erasedWorkingStrokesRef = useRef<InkStroke[] | null>(null);
  const eraserChangedRef = useRef<boolean>(false);
  const lastErasePtRef = useRef<{ x: number; y: number } | null>(null);

  const logicalHeight = Math.max(HANDWRITING_DEFAULT_HEIGHT, canvasHeight || HANDWRITING_DEFAULT_HEIGHT);
  const displayHeightPx = Math.max(
    compact ? 240 : 340,
    Math.round((canvasCssWidth / HANDWRITING_LOGICAL_WIDTH) * logicalHeight)
  );

  // Reset undo/redo stacks when switching to a different page
  useEffect(() => {
    if (prevPageIdRef.current !== pageId) {
      prevPageIdRef.current = pageId;
      setUndoStack([]);
      setRedoStack([]);
      activeStrokeRef.current = null;
      activePointerIdRef.current = null;
      isErasingRef.current = false;
      erasedWorkingStrokesRef.current = null;
    }
  }, [pageId]);

  // Measure container width smoothly so retina canvas stays crisp on resize
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateWidth = () => {
      const w = Math.floor(el.getBoundingClientRect().width);
      if (w > 40) setCanvasCssWidth(w);
    };
    updateWidth();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Full canvas redraw helper
  const redrawCanvas = useCallback(
    (committed: InkStroke[], inProgress: InkStroke | null) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(2.5, window.devicePixelRatio || 1);
      const physW = Math.max(1, Math.round(canvasCssWidth * dpr));
      const physH = Math.max(1, Math.round(displayHeightPx * dpr));

      if (canvas.width !== physW || canvas.height !== physH) {
        canvas.width = physW;
        canvas.height = physH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, physW, physH);
      renderPaperGuide(ctx, guide, physW, physH, logicalHeight, theme.isDark);

      for (const s of committed) {
        renderInkStroke(ctx, s, physW, physH, logicalHeight, theme.isDark);
      }
      if (inProgress) {
        renderInkStroke(ctx, inProgress, physW, physH, logicalHeight, theme.isDark);
      }
    },
    [canvasCssWidth, displayHeightPx, guide, logicalHeight, theme.isDark]
  );

  useEffect(() => {
    redrawCanvas(erasedWorkingStrokesRef.current ?? strokes, activeStrokeRef.current);
  }, [strokes, redrawCanvas]);

  const commitWithUndo = useCallback(
    (before: InkStroke[], after: InkStroke[]) => {
      setUndoStack((prev) => [...prev.slice(-(MAX_UNDO_HISTORY - 1)), before]);
      setRedoStack([]);
      onStrokesChange(after);
    },
    [onStrokesChange]
  );

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev.slice(-(MAX_UNDO_HISTORY - 1)), strokesRef.current]);
    onStrokesChange(previous);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev.slice(-(MAX_UNDO_HISTORY - 1)), strokesRef.current]);
    onStrokesChange(next);
  };

  const handleClearAll = () => {
    if (strokesRef.current.length === 0) return;
    commitWithUndo(strokesRef.current, []);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    // Allow right-click context menu on mouse
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    if (!shouldAcceptPointerForDrawing(e.pointerType, stylusOnly, e.isPrimary)) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    e.preventDefault();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events where pointerId cannot be captured
    }

    activePointerIdRef.current = e.pointerId;
    setActivePointerKind(e.pointerType || 'pen');

    const rect = canvas.getBoundingClientRect();
    const pt = clientToLogicalPoint(e.clientX, e.clientY, rect, logicalHeight, e.pressure);

    if (tool === 'eraser') {
      isErasingRef.current = true;
      eraserStartSnapshotRef.current = strokesRef.current;
      erasedWorkingStrokesRef.current = strokesRef.current;
      eraserChangedRef.current = false;
      lastErasePtRef.current = { x: pt.x, y: pt.y };
      setEraserCursor({ x: e.clientX - rect.left, y: e.clientY - rect.top });

      const { remaining, removedCount } = eraseStrokesAlongSegment(
        erasedWorkingStrokesRef.current,
        pt,
        pt,
        20
      );
      if (removedCount > 0) {
        eraserChangedRef.current = true;
        erasedWorkingStrokesRef.current = remaining;
        redrawCanvas(remaining, null);
      }
      return;
    }

    const newStroke: InkStroke = {
      id: createId('ink'),
      tool,
      color: inkColorId,
      size: inkSize,
      points: [pt],
    };
    activeStrokeRef.current = newStroke;
    redrawCanvas(strokesRef.current, newStroke);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (tool === 'eraser' && e.pointerType !== 'touch') {
      const rect = canvas.getBoundingClientRect();
      setEraserCursor({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    }

    if (activePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();

    const rect = canvas.getBoundingClientRect();

    if (isErasingRef.current && lastErasePtRef.current) {
      const pt = clientToLogicalPoint(e.clientX, e.clientY, rect, logicalHeight, e.pressure);
      setEraserCursor({ x: e.clientX - rect.left, y: e.clientY - rect.top });
      const working = erasedWorkingStrokesRef.current ?? strokesRef.current;
      const { remaining, removedCount } = eraseStrokesAlongSegment(
        working,
        lastErasePtRef.current,
        pt,
        20
      );
      lastErasePtRef.current = { x: pt.x, y: pt.y };
      if (removedCount > 0) {
        eraserChangedRef.current = true;
        erasedWorkingStrokesRef.current = remaining;
        redrawCanvas(remaining, null);
      }
      return;
    }

    const active = activeStrokeRef.current;
    if (!active) return;

    // Consume high-frequency coalesced events (Apple Pencil / 120Hz touch) when supported
    const nativeEvt = e.nativeEvent as PointerEvent;
    const rawEvents =
      typeof nativeEvt.getCoalescedEvents === 'function'
        ? nativeEvt.getCoalescedEvents()
        : [nativeEvt];
    const samples = rawEvents.length > 0 ? rawEvents : [nativeEvt];

    let nextPoints = active.points;
    for (const sample of samples) {
      const pt = clientToLogicalPoint(
        sample.clientX,
        sample.clientY,
        rect,
        logicalHeight,
        sample.pressure
      );
      nextPoints = appendFilteredPoint(nextPoints, pt);
    }

    if (nextPoints !== active.points) {
      activeStrokeRef.current = { ...active, points: nextPoints };
      redrawCanvas(strokesRef.current, activeStrokeRef.current);
    }
  };

  const finishActivePointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;

    const canvas = canvasRef.current;
    if (canvas) {
      try {
        if (canvas.hasPointerCapture(e.pointerId)) {
          canvas.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
    }

    if (isErasingRef.current) {
      isErasingRef.current = false;
      lastErasePtRef.current = null;
      const before = eraserStartSnapshotRef.current;
      const finalStrokes = erasedWorkingStrokesRef.current;
      const didChange = eraserChangedRef.current;
      eraserStartSnapshotRef.current = null;
      erasedWorkingStrokesRef.current = null;
      eraserChangedRef.current = false;
      if (didChange && before && finalStrokes) {
        commitWithUndo(before, finalStrokes);
      }
      return;
    }

    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    if (!finished || finished.points.length === 0) return;

    const before = strokesRef.current;
    const after = [...before, finished].slice(-MAX_STROKES_PER_PAGE);
    commitWithUndo(before, after);
  };

  const cycleGuide = () => {
    const idx = PAPER_GUIDE_OPTIONS.findIndex((g) => g.id === guide);
    const next = PAPER_GUIDE_OPTIONS[(idx + 1) % PAPER_GUIDE_OPTIONS.length];
    onGuideChange(next.id);
  };

  const activeGuideLabel =
    PAPER_GUIDE_OPTIONS.find((g) => g.id === guide)?.label || 'Ruled';

  const canExpand = logicalHeight < HANDWRITING_MAX_HEIGHT;

  return (
    <div className="mb-6 flex flex-col gap-3">
      {/* === HANDWRITING TOOLBAR (Compact 2-Row Layout on Mobile, Clean Wrap on Desktop) === */}
      <div
        className="rounded-xl border p-2 flex flex-col gap-2"
        style={{
          backgroundColor: theme.isDark ? 'rgba(0,0,0,0.24)' : 'rgba(255,255,255,0.68)',
          borderColor: theme.border,
        }}
      >
        {/* Row 1: Primary Tools (Pen, Fountain, Highlight, Eraser) + Undo/Redo/Clear */}
        <div className="flex items-center justify-between gap-2 overflow-x-auto">
          <div
            className="inline-flex items-center p-0.5 rounded-lg border shrink-0"
            style={{
              backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)',
              borderColor: theme.border,
            }}
            role="group"
            aria-label="Handwriting tools"
          >
            {(
              [
                { id: 'pen', label: 'Pen', icon: Pen },
                { id: 'fountain', label: 'Fountain', icon: Feather },
                { id: 'highlighter', label: 'Highlight', icon: Highlighter },
                { id: 'eraser', label: 'Eraser', icon: Eraser },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = tool === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTool(id)}
                  aria-pressed={active}
                  title={label}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors min-h-[38px] whitespace-nowrap shrink-0 ${
                    active
                      ? theme.isDark
                        ? 'bg-neutral-100 text-neutral-900 shadow-xs'
                        : 'bg-neutral-900 text-white shadow-xs'
                      : 'opacity-75 hover:opacity-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className={compact ? 'hidden sm:inline' : ''}>{label}</span>
                </button>
              );
            })}
          </div>

          <div className="inline-flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              aria-label="Undo stroke"
              title="Undo stroke"
              className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-black/5 disabled:opacity-30 transition-colors"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              aria-label="Redo stroke"
              title="Redo stroke"
              className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-black/5 disabled:opacity-30 transition-colors"
            >
              <Redo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleClearAll}
              disabled={strokes.length === 0}
              aria-label="Clear handwriting"
              title="Clear all strokes on this page"
              className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-red-500/10 hover:text-red-600 disabled:opacity-30 transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Row 2: Ink Swatches + Stroke Size + Palm Rejection + Guide + Keyboard Switch */}
        <div className="flex items-center justify-between gap-2 overflow-x-auto pb-0.5">
          <div className="flex items-center gap-2 shrink-0">
            {tool !== 'eraser' && (
              <>
                <div
                  className="inline-flex items-center gap-1.5"
                  role="group"
                  aria-label="Ink color"
                >
                  {INK_COLOR_OPTIONS.map((c) => {
                    const hex = theme.isDark ? c.darkHex : c.lightHex;
                    const selected = inkColorId === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setInkColorId(c.id)}
                        aria-label={`Ink color: ${c.label}`}
                        aria-pressed={selected}
                        title={c.label}
                        className={`w-7 h-7 rounded-full border transition-transform flex items-center justify-center shrink-0 ${
                          selected
                            ? 'scale-110 ring-2 ring-amber-600 ring-offset-1'
                            : 'hover:scale-105 opacity-85 hover:opacity-100'
                        }`}
                        style={{
                          backgroundColor: hex,
                          borderColor: theme.isDark ? 'rgba(255,255,255,0.28)' : 'rgba(0,0,0,0.2)',
                        }}
                      />
                    );
                  })}
                </div>

                <div
                  className="inline-flex items-center gap-0.5 border rounded-lg p-0.5 shrink-0"
                  style={{ borderColor: theme.border }}
                  role="group"
                  aria-label="Stroke size"
                >
                  {INK_SIZE_OPTIONS.map((opt) => {
                    const active = inkSize === opt.size;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setInkSize(opt.size)}
                        aria-pressed={active}
                        className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors min-h-[32px] whitespace-nowrap ${
                          active
                            ? theme.isDark
                              ? 'bg-white/20 font-semibold'
                              : 'bg-black/10 font-semibold'
                            : 'opacity-70 hover:opacity-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Finger & Stylus vs. Stylus Only (Palm Reject) */}
            <button
              type="button"
              onClick={() => onToggleStylusOnly(!stylusOnly)}
              aria-pressed={stylusOnly}
              title={
                stylusOnly
                  ? 'Stylus Only active (finger palm rejection enabled). Tap to allow finger writing.'
                  : 'Finger & Stylus writing active. Tap for Stylus Only palm rejection.'
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors min-h-[36px] whitespace-nowrap shrink-0 ${
                stylusOnly
                  ? 'bg-amber-600 text-white border-amber-600'
                  : theme.isDark
                    ? 'hover:bg-white/10'
                    : 'hover:bg-black/5'
              }`}
              style={stylusOnly ? undefined : { borderColor: theme.border }}
            >
              <Hand className="w-3.5 h-3.5" />
              <span>{stylusOnly ? 'Stylus Only' : 'Finger & Stylus'}</span>
            </button>

            {/* Paper Guide Cycle (Ruled / Dots / Grid / Blank) */}
            <button
              type="button"
              onClick={cycleGuide}
              title="Switch paper guide lines (Ruled, Dots, Grid, Blank)"
              aria-label={`Paper guide: ${activeGuideLabel}`}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors min-h-[36px] whitespace-nowrap shrink-0 ${
                theme.isDark ? 'hover:bg-white/10' : 'hover:bg-black/5'
              }`}
              style={{ borderColor: theme.border }}
            >
              <Grid3X3 className="w-3.5 h-3.5" />
              <span>{activeGuideLabel}</span>
            </button>

            {/* Quick Switch Back to Keyboard */}
            <button
              type="button"
              onClick={onSwitchToKeyboard}
              title="Switch to keyboard typing"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors min-h-[36px] whitespace-nowrap shrink-0 ${
                theme.isDark ? 'bg-white/10 hover:bg-white/15' : 'bg-black/6 hover:bg-black/10'
              }`}
            >
              <Keyboard className="w-3.5 h-3.5" />
              <span>Keyboard</span>
            </button>
          </div>
        </div>
      </div>

      {/* === INTERACTIVE WRITING SHEET === */}
      <div
        ref={containerRef}
        className="relative w-full rounded-2xl border overflow-hidden select-none"
        style={{
          borderColor: theme.border,
          backgroundColor: theme.isDark ? 'rgba(255,255,255,0.02)' : 'rgba(255,255,255,0.28)',
        }}
      >
        <canvas
          ref={canvasRef}
          data-testid="handwriting-canvas"
          data-stroke-count={strokes.length}
          data-tool={tool}
          data-input-mode={stylusOnly ? 'stylus-only' : 'finger-and-stylus'}
          data-guide={guide}
          aria-label="Handwriting input canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishActivePointer}
          onPointerCancel={finishActivePointer}
          onPointerLeave={() => setEraserCursor(null)}
          className="block w-full select-none"
          style={{
            height: `${displayHeightPx}px`,
            touchAction: stylusOnly ? 'pan-y' : 'none',
            cursor: tool === 'eraser' ? 'none' : 'crosshair',
          }}
        />

        {/* Subtle empty prompt that disappears on the very first stroke */}
        {strokes.length === 0 && (
          <div
            className="pointer-events-none absolute inset-x-0 top-10 px-6 flex flex-col items-center text-center"
            style={{ color: theme.mutedText }}
          >
            <p className="text-sm font-medium opacity-75">
              {stylusOnly
                ? 'Write here with your Apple Pencil or stylus'
                : 'Write here directly with your finger, stylus, or mouse'}
            </p>
            <p className="text-xs opacity-60 mt-1">
              {stylusOnly
                ? 'Palm rejection is on — finger touches scroll safely without leaving ink.'
                : 'Strokes auto-save as you write and export crisply to PDF.'}
            </p>
          </div>
        )}

        {/* Eraser hover ring */}
        {tool === 'eraser' && eraserCursor && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute rounded-full border-2"
            style={{
              width: 28,
              height: 28,
              left: eraserCursor.x - 14,
              top: eraserCursor.y - 14,
              borderColor: theme.isDark ? 'rgba(255,255,255,0.75)' : 'rgba(23,23,23,0.65)',
              backgroundColor: theme.isDark ? 'rgba(255,255,255,0.12)' : 'rgba(23,23,23,0.08)',
            }}
          />
        )}
      </div>

      {/* === QUIET FOOTER: STROKE COUNT & EXPAND WRITING SPACE === */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums"
        style={{ color: theme.mutedText }}
      >
        <div className="flex items-center gap-2">
          <span>
            {strokes.length} {strokes.length === 1 ? 'stroke' : 'strokes'}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {stylusOnly ? 'Stylus only (palm rejection)' : 'Finger & stylus ready'}
          </span>
          {activePointerKind && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                Last input:{' '}
                {activePointerKind === 'pen'
                  ? 'Stylus'
                  : activePointerKind === 'touch'
                    ? 'Finger'
                    : 'Pointer'}
              </span>
            </>
          )}
        </div>

        {canExpand && (
          <button
            type="button"
            onClick={() => onCanvasHeightChange(expandHandwritingHeight(logicalHeight))}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors hover:bg-black/5"
            style={{ borderColor: theme.border }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add writing space</span>
          </button>
        )}
      </div>
    </div>
  );
};
