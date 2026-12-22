import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Crop,
  Eraser,
  Lasso,
  PenTool,
  Pentagon,
  Redo2,
  RotateCcw,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';

type EditorTool = 'pen' | 'eraser' | 'crop-rect' | 'crop-freehand' | 'crop-geo';

type RectHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'move';

interface Point {
  x: number;
  y: number;
}

interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface HistorySnapshot {
  baseDataUrl: string;
  markupDataUrl: string;
  width: number;
  height: number;
}

interface ImageEditorModalProps {
  imageName: string;
  initialDataUrl: string;
  onSave: (dataUrl: string, width: number, height: number) => void;
  onClose: () => void;
}

const RED_INK = '#DC2626';
const MAX_HISTORY = 20;

export const ImageEditorModal: React.FC<ImageEditorModalProps> = ({
  imageName,
  initialDataUrl,
  onSave,
  onClose,
}) => {
  const [tool, setTool] = useState<EditorTool>('pen');
  const [penSize, setPenSize] = useState<number>(8);
  const [eraserSize, setEraserSize] = useState<number>(22);
  const [imgSize, setImgSize] = useState<{ width: number; height: number } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);

  // Unified history state so Undo / Redo index is always atomic with stack
  const [historyState, setHistoryState] = useState<{
    stack: HistorySnapshot[];
    index: number;
  }>({ stack: [], index: -1 });
  const history = historyState.stack;
  const historyIdx = historyState.index;

  // Regular edge-crop state
  const [cropRect, setCropRect] = useState<CropRect>({ x: 0, y: 0, w: 100, h: 100 });
  const rectDragRef = useRef<{
    handle: RectHandle;
    startPt: Point;
    startRect: CropRect;
  } | null>(null);

  // Freehand cutout state
  const [freehandPoints, setFreehandPoints] = useState<Point[]>([]);
  const freehandPointsRef = useRef<Point[]>([]);
  const [freehandClosed, setFreehandClosed] = useState(false);
  const isDrawingFreehandRef = useRef(false);

  // Geometrical point-to-point polygon cut state
  const [geoPoints, setGeoPoints] = useState<Point[]>([]);
  const [geoClosed, setGeoClosed] = useState(false);
  const [geoHoverPt, setGeoHoverPt] = useState<Point | null>(null);
  const draggingGeoIndexRef = useRef<number | null>(null);
  const activeDragCleanupRef = useRef<(() => void) | null>(null);

  // Markup stroke state
  const isDrawingMarkupRef = useRef(false);
  const lastMarkupPtRef = useRef<{ x: number; y: number; time: number; pressure: number } | null>(
    null
  );

  const baseCanvasRef = useRef<HTMLCanvasElement>(null);
  const markupCanvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return () => {
      activeDragCleanupRef.current?.();
      activeDragCleanupRef.current = null;
    };
  }, []);

  const initDefaultCropRect = useCallback((w: number, h: number) => {
    const padX = Math.round(w * 0.05);
    const padY = Math.round(h * 0.05);
    setCropRect({
      x: padX,
      y: padY,
      w: Math.max(24, w - padX * 2),
      h: Math.max(24, h - padY * 2),
    });
  }, []);

  const drawDataUrlToCanvas = (
    canvas: HTMLCanvasElement,
    dataUrl: string,
    w: number,
    h: number
  ): Promise<void> =>
    new Promise((resolve) => {
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve();
        return;
      }
      ctx.clearRect(0, 0, w, h);
      if (!dataUrl) {
        resolve();
        return;
      }
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, w, h);
        resolve();
      };
      img.onerror = () => resolve();
      img.src = dataUrl;
    });

  const captureSnapshot = useCallback((): HistorySnapshot | null => {
    const base = baseCanvasRef.current;
    const markup = markupCanvasRef.current;
    if (!base || !markup || base.width === 0 || base.height === 0) return null;
    return {
      baseDataUrl: base.toDataURL('image/png'),
      markupDataUrl: markup.toDataURL('image/png'),
      width: base.width,
      height: base.height,
    };
  }, []);

  const pushHistory = useCallback(() => {
    const snap = captureSnapshot();
    if (!snap) return;
    setHistoryState((prev) => {
      const sliced = prev.stack.slice(0, prev.index + 1);
      const nextStack = [...sliced, snap].slice(-MAX_HISTORY);
      return { stack: nextStack, index: nextStack.length - 1 };
    });
  }, [captureSnapshot]);

  const restoreSnapshot = useCallback(
    async (snap: HistorySnapshot) => {
      const base = baseCanvasRef.current;
      const markup = markupCanvasRef.current;
      if (!base || !markup) return;
      setImgSize({ width: snap.width, height: snap.height });
      await Promise.all([
        drawDataUrlToCanvas(base, snap.baseDataUrl, snap.width, snap.height),
        drawDataUrlToCanvas(markup, snap.markupDataUrl, snap.width, snap.height),
      ]);
      initDefaultCropRect(snap.width, snap.height);
      freehandPointsRef.current = [];
      setFreehandPoints([]);
      setFreehandClosed(false);
      setGeoPoints([]);
      setGeoClosed(false);
    },
    [initDefaultCropRect]
  );

  // Initial image load
  useEffect(() => {
    let active = true;
    setLoadError(false);
    setLoaded(false);
    const img = new Image();
    img.onload = () => {
      if (!active) return;
      const w = img.naturalWidth || 600;
      const h = img.naturalHeight || 400;
      setImgSize({ width: w, height: h });
      initDefaultCropRect(w, h);
      setLoaded(true);

      requestAnimationFrame(() => {
        if (!active) return;
        const base = baseCanvasRef.current;
        const markup = markupCanvasRef.current;
        if (!base || !markup) return;
        base.width = w;
        base.height = h;
        markup.width = w;
        markup.height = h;
        const bCtx = base.getContext('2d');
        const mCtx = markup.getContext('2d');
        if (bCtx) {
          bCtx.clearRect(0, 0, w, h);
          bCtx.drawImage(img, 0, 0, w, h);
        }
        if (mCtx) {
          mCtx.clearRect(0, 0, w, h);
        }
        const initialSnap: HistorySnapshot = {
          baseDataUrl: base.toDataURL('image/png'),
          markupDataUrl: markup.toDataURL('image/png'),
          width: w,
          height: h,
        };
        setHistoryState({ stack: [initialSnap], index: 0 });
      });
    };
    img.onerror = () => {
      if (active) setLoadError(true);
    };
    img.src = initialDataUrl;
    return () => {
      active = false;
    };
  }, [initialDataUrl, initDefaultCropRect]);

  const toImagePoint = (clientX: number, clientY: number): Point => {
    const stage = stageRef.current;
    if (!stage || !imgSize) return { x: 0, y: 0 };
    const rect = stage.getBoundingClientRect();
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * imgSize.width;
    const y = ((clientY - rect.top) / Math.max(1, rect.height)) * imgSize.height;
    return {
      x: Math.max(0, Math.min(imgSize.width, x)),
      y: Math.max(0, Math.min(imgSize.height, y)),
    };
  };

  // Resolution scaling factor so stroke sizes feel natural on any image resolution
  const resolutionScale = imgSize ? Math.max(0.75, Math.min(2.5, imgSize.width / 700)) : 1;

  // === FOUNTAIN PEN (Red Ink Only) & ERASER ENGINE ===
  const drawFountainSegment = (
    ctx: CanvasRenderingContext2D,
    from: { x: number; y: number; time: number; pressure: number },
    to: { x: number; y: number; time: number; pressure: number }
  ) => {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dist = Math.hypot(dx, dy);
    const dt = Math.max(1, to.time - from.time);
    const velocity = dist / dt; // px per ms

    // Combine stylus pressure (if available) with stroke speed for authentic fountain pen variation
    const speedFactor = Math.max(0.62, Math.min(1.22, 1.16 - velocity * 0.14));
    const pressureFactor =
      to.pressure > 0 && to.pressure !== 0.5 ? 0.55 + to.pressure * 0.95 : speedFactor;
    const baseRadius = (penSize * resolutionScale * 0.55) * pressureFactor;

    // Angled calligraphic nib stamp (-38 deg) along interpolated steps
    const nibAngle = (-38 * Math.PI) / 180;
    const steps = Math.max(1, Math.ceil(dist / 1.25));

    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = RED_INK;

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const px = from.x + dx * t;
      const py = from.y + dy * t;
      ctx.beginPath();
      ctx.ellipse(px, py, baseRadius * 1.25, Math.max(1, baseRadius * 0.42), nibAngle, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  const drawEraserSegment = (
    ctx: CanvasRenderingContext2D,
    from: Point,
    to: Point
  ) => {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = 'rgba(0,0,0,1)';
    ctx.lineWidth = eraserSize * resolutionScale;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.restore();
  };

  const handleMarkupPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (tool !== 'pen' && tool !== 'eraser') return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toImagePoint(e.clientX, e.clientY);
    const now = performance.now();
    const pressure = e.pressure ?? 0.5;
    isDrawingMarkupRef.current = true;
    lastMarkupPtRef.current = { x: pt.x, y: pt.y, time: now, pressure };

    const ctx = markupCanvasRef.current?.getContext('2d');
    if (ctx) {
      if (tool === 'pen') {
        drawFountainSegment(ctx, lastMarkupPtRef.current, lastMarkupPtRef.current);
      } else {
        drawEraserSegment(ctx, pt, pt);
      }
    }
  };

  const handleMarkupPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDrawingMarkupRef.current || !lastMarkupPtRef.current) return;
    if (tool !== 'pen' && tool !== 'eraser') return;
    e.preventDefault();
    const pt = toImagePoint(e.clientX, e.clientY);
    const now = performance.now();
    const pressure = e.pressure ?? 0.5;
    const nextPt = { x: pt.x, y: pt.y, time: now, pressure };

    const ctx = markupCanvasRef.current?.getContext('2d');
    if (ctx) {
      if (tool === 'pen') {
        drawFountainSegment(ctx, lastMarkupPtRef.current, nextPt);
      } else {
        drawEraserSegment(ctx, lastMarkupPtRef.current, nextPt);
      }
    }
    lastMarkupPtRef.current = nextPt;
  };

  const handleMarkupPointerUp = () => {
    if (!isDrawingMarkupRef.current) return;
    isDrawingMarkupRef.current = false;
    lastMarkupPtRef.current = null;
    pushHistory();
  };

  // === REGULAR RECTANGULAR CROP HANDLERS ===
  const startRectDrag = (handle: RectHandle, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    activeDragCleanupRef.current?.();
    const startPt = toImagePoint(e.clientX, e.clientY);
    rectDragRef.current = { handle, startPt, startRect: { ...cropRect } };

    const handleMove = (mv: PointerEvent) => {
      if (!rectDragRef.current || !imgSize) return;
      const cur = toImagePoint(mv.clientX, mv.clientY);
      const dx = cur.x - rectDragRef.current.startPt.x;
      const dy = cur.y - rectDragRef.current.startPt.y;
      const r = rectDragRef.current.startRect;
      const minSize = Math.max(24, Math.min(imgSize.width, imgSize.height) * 0.08);

      let { x, y, w, h } = r;
      const hdl = rectDragRef.current.handle;

      if (hdl === 'move') {
        x = Math.max(0, Math.min(imgSize.width - r.w, r.x + dx));
        y = Math.max(0, Math.min(imgSize.height - r.h, r.y + dy));
      } else {
        if (hdl.includes('w')) {
          const nextX = Math.max(0, Math.min(r.x + r.w - minSize, r.x + dx));
          w = r.w + (r.x - nextX);
          x = nextX;
        }
        if (hdl.includes('e')) {
          w = Math.max(minSize, Math.min(imgSize.width - r.x, r.w + dx));
        }
        if (hdl.includes('n')) {
          const nextY = Math.max(0, Math.min(r.y + r.h - minSize, r.y + dy));
          h = r.h + (r.y - nextY);
          y = nextY;
        }
        if (hdl.includes('s')) {
          h = Math.max(minSize, Math.min(imgSize.height - r.y, r.h + dy));
        }
      }
      setCropRect({ x, y, w, h });
    };

    const handleUp = () => {
      rectDragRef.current = null;
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      activeDragCleanupRef.current = null;
    };

    activeDragCleanupRef.current = handleUp;
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  };

  // === FREEHAND CROP HANDLERS (Finger / Stylus Lasso) ===
  const handleFreehandDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (tool !== 'crop-freehand') return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toImagePoint(e.clientX, e.clientY);
    isDrawingFreehandRef.current = true;
    setFreehandClosed(false);
    freehandPointsRef.current = [pt];
    setFreehandPoints([pt]);
  };

  const handleFreehandMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDrawingFreehandRef.current || tool !== 'crop-freehand') return;
    e.preventDefault();
    const pt = toImagePoint(e.clientX, e.clientY);
    const current = freehandPointsRef.current;
    const last = current[current.length - 1];
    if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 3 * resolutionScale) {
      return;
    }
    const next = [...current, pt];
    freehandPointsRef.current = next;
    setFreehandPoints(next);
  };

  const handleFreehandUp = () => {
    if (!isDrawingFreehandRef.current) return;
    isDrawingFreehandRef.current = false;
    if (freehandPointsRef.current.length >= 4) {
      setFreehandClosed(true);
    } else {
      freehandPointsRef.current = [];
      setFreehandPoints([]);
      setFreehandClosed(false);
    }
  };

  // === GEOMETRICAL CUT HANDLERS (Straight-Line Point Connector) ===
  const handleGeoClick = (e: React.PointerEvent<HTMLDivElement>) => {
    if (tool !== 'crop-geo' || geoClosed) return;
    if (draggingGeoIndexRef.current !== null) return;
    e.preventDefault();
    const pt = toImagePoint(e.clientX, e.clientY);
    const closeRadius = 18 * resolutionScale;

    if (geoPoints.length >= 3) {
      const first = geoPoints[0];
      if (Math.hypot(pt.x - first.x, pt.y - first.y) <= closeRadius) {
        setGeoClosed(true);
        return;
      }
    }
    setGeoPoints((prev) => [...prev, pt]);
  };

  const startGeoVertexDrag = (index: number, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    activeDragCleanupRef.current?.();

    const startPt = toImagePoint(e.clientX, e.clientY);
    let moved = false;
    draggingGeoIndexRef.current = index;

    const handleMove = (mv: PointerEvent) => {
      const cur = toImagePoint(mv.clientX, mv.clientY);
      if (Math.hypot(cur.x - startPt.x, cur.y - startPt.y) > 4 * resolutionScale) {
        moved = true;
      }
      setGeoPoints((prev) => prev.map((p, i) => (i === index ? cur : p)));
    };

    const handleUp = () => {
      if (!moved && index === 0 && geoPoints.length >= 3 && !geoClosed) {
        setGeoClosed(true);
      }
      draggingGeoIndexRef.current = null;
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      activeDragCleanupRef.current = null;
    };

    activeDragCleanupRef.current = handleUp;
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  };

  // === APPLY CROP / CUTOUT TO BOTH BASE IMAGE & MARKUP LAYER ===
  const applyRectangularCrop = () => {
    const base = baseCanvasRef.current;
    const markup = markupCanvasRef.current;
    if (!base || !markup || !imgSize) return;

    const sx = Math.max(0, Math.round(cropRect.x));
    const sy = Math.max(0, Math.round(cropRect.y));
    const sw = Math.max(12, Math.min(imgSize.width - sx, Math.round(cropRect.w)));
    const sh = Math.max(12, Math.min(imgSize.height - sy, Math.round(cropRect.h)));

    const cropLayer = (srcCanvas: HTMLCanvasElement) => {
      const off = document.createElement('canvas');
      off.width = sw;
      off.height = sh;
      const ctx = off.getContext('2d');
      if (ctx) {
        ctx.drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
      }
      return off;
    };

    const newBase = cropLayer(base);
    const newMarkup = cropLayer(markup);

    base.width = sw;
    base.height = sh;
    markup.width = sw;
    markup.height = sh;
    base.getContext('2d')?.drawImage(newBase, 0, 0);
    markup.getContext('2d')?.drawImage(newMarkup, 0, 0);

    setImgSize({ width: sw, height: sh });
    initDefaultCropRect(sw, sh);
    pushHistory();
  };

  const applyPolygonCutout = (points: Point[]) => {
    const base = baseCanvasRef.current;
    const markup = markupCanvasRef.current;
    if (!base || !markup || !imgSize || points.length < 3) return;

    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const minX = Math.max(0, Math.floor(Math.min(...xs)));
    const minY = Math.max(0, Math.floor(Math.min(...ys)));
    const maxX = Math.min(imgSize.width, Math.ceil(Math.max(...xs)));
    const maxY = Math.min(imgSize.height, Math.ceil(Math.max(...ys)));
    const outW = Math.max(12, maxX - minX);
    const outH = Math.max(12, maxY - minY);

    const clipLayer = (srcCanvas: HTMLCanvasElement) => {
      const off = document.createElement('canvas');
      off.width = outW;
      off.height = outH;
      const ctx = off.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.beginPath();
        points.forEach((p, idx) => {
          const lx = p.x - minX;
          const ly = p.y - minY;
          if (idx === 0) ctx.moveTo(lx, ly);
          else ctx.lineTo(lx, ly);
        });
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(srcCanvas, -minX, -minY);
        ctx.restore();
      }
      return off;
    };

    const newBase = clipLayer(base);
    const newMarkup = clipLayer(markup);

    base.width = outW;
    base.height = outH;
    markup.width = outW;
    markup.height = outH;
    base.getContext('2d')?.drawImage(newBase, 0, 0);
    markup.getContext('2d')?.drawImage(newMarkup, 0, 0);

    setImgSize({ width: outW, height: outH });
    initDefaultCropRect(outW, outH);
    freehandPointsRef.current = [];
    setFreehandPoints([]);
    setFreehandClosed(false);
    setGeoPoints([]);
    setGeoClosed(false);
    pushHistory();
  };

  const handleClearMarkup = () => {
    const markup = markupCanvasRef.current;
    if (!markup) return;
    markup.getContext('2d')?.clearRect(0, 0, markup.width, markup.height);
    pushHistory();
  };

  const handleUndo = () => {
    if (historyIdx <= 0) return;
    const targetIdx = historyIdx - 1;
    setHistoryState((prev) => ({ ...prev, index: targetIdx }));
    void restoreSnapshot(history[targetIdx]);
  };

  const handleRedo = () => {
    if (historyIdx >= history.length - 1) return;
    const targetIdx = historyIdx + 1;
    setHistoryState((prev) => ({ ...prev, index: targetIdx }));
    void restoreSnapshot(history[targetIdx]);
  };

  const handleResetAll = () => {
    if (history.length === 0) return;
    setHistoryState((prev) => ({ ...prev, index: 0 }));
    void restoreSnapshot(history[0]);
  };

  const handleSaveFinal = () => {
    if (!loaded || !imgSize || loadError) return;
    const base = baseCanvasRef.current;
    const markup = markupCanvasRef.current;
    if (!base || !markup || base.width === 0 || base.height === 0) return;
    const out = document.createElement('canvas');
    out.width = base.width;
    out.height = base.height;
    const ctx = out.getContext('2d');
    if (ctx) {
      ctx.drawImage(base, 0, 0);
      ctx.drawImage(markup, 0, 0);
    }
    const finalDataUrl = out.toDataURL('image/png');
    onSave(finalDataUrl, out.width, out.height);
  };

  const handleToolSwitch = (nextTool: EditorTool) => {
    setTool(nextTool);
    if (nextTool === 'crop-rect' && imgSize) {
      initDefaultCropRect(imgSize.width, imgSize.height);
    }
    if (nextTool !== 'crop-freehand') {
      freehandPointsRef.current = [];
      setFreehandPoints([]);
      setFreehandClosed(false);
    }
    if (nextTool !== 'crop-geo') {
      setGeoPoints([]);
      setGeoClosed(false);
      setGeoHoverPt(null);
    }
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (tool === 'pen' || tool === 'eraser') {
      handleMarkupPointerDown(e);
    } else if (tool === 'crop-freehand') {
      handleFreehandDown(e);
    } else if (tool === 'crop-geo') {
      handleGeoClick(e);
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (tool === 'pen' || tool === 'eraser') {
      handleMarkupPointerMove(e);
    } else if (tool === 'crop-freehand') {
      handleFreehandMove(e);
    } else if (tool === 'crop-geo' && !geoClosed) {
      setGeoHoverPt(toImagePoint(e.clientX, e.clientY));
    }
  };

  const handleStagePointerUp = () => {
    if (tool === 'pen' || tool === 'eraser') {
      handleMarkupPointerUp();
    } else if (tool === 'crop-freehand') {
      handleFreehandUp();
    }
  };

  const pointsToSvg = (pts: Point[]) => pts.map((p) => `${p.x},${p.y}`).join(' ');
  const handleRadius = 8 * resolutionScale;

  return (
    <div className="fixed inset-0 z-[130] bg-neutral-950/80 backdrop-blur-md flex flex-col">
      <div className="w-full h-full flex flex-col max-w-6xl mx-auto sm:my-4 sm:h-[calc(100%-2rem)] bg-neutral-900 text-neutral-100 sm:rounded-2xl border border-neutral-800 overflow-hidden shadow-2xl">
        {/* Top Action Bar */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3 bg-neutral-950/70 border-b border-neutral-800 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <h2 className="text-sm sm:text-base font-semibold text-white truncate">
              Edit Image
            </h2>
            <span className="hidden sm:inline text-xs text-neutral-400 truncate max-w-[200px]">
              {imageName}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleUndo}
              disabled={historyIdx <= 0}
              title="Undo"
              className="p-2 rounded-lg text-neutral-300 hover:bg-neutral-800 disabled:opacity-30 transition-colors"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={historyIdx >= history.length - 1}
              title="Redo"
              className="p-2 rounded-lg text-neutral-300 hover:bg-neutral-800 disabled:opacity-30 transition-colors"
            >
              <Redo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleResetAll}
              disabled={historyIdx <= 0}
              title="Reset to original image"
              className="p-2 rounded-lg text-neutral-300 hover:bg-neutral-800 disabled:opacity-30 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <span className="h-5 w-px bg-neutral-800 mx-1" />

            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-medium text-neutral-300 hover:bg-neutral-800 rounded-lg transition-colors min-h-[36px]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!loaded || !imgSize || loadError}
              onClick={handleSaveFinal}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs sm:text-sm font-medium text-white bg-amber-600 hover:bg-amber-500 disabled:opacity-40 rounded-xl transition-colors min-h-[36px] whitespace-nowrap"
            >
              <Check className="w-4 h-4" />
              <span>Save to Note</span>
            </button>
          </div>
        </div>

        {/* Tool Mode Strip: Markup (Red Fountain Pen & Eraser ONLY) + 3 Crop Modes */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-2.5 bg-neutral-900 border-b border-neutral-800 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Markup Group */}
            <div className="inline-flex items-center p-1 rounded-xl bg-neutral-950 border border-neutral-800 gap-1">
              <button
                type="button"
                onClick={() => handleToolSwitch('pen')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap min-h-[36px] ${
                  tool === 'pen'
                    ? 'bg-red-600 text-white shadow-xs'
                    : 'text-neutral-300 hover:bg-neutral-800'
                }`}
              >
                <PenTool className="w-3.5 h-3.5" />
                <span>Red Fountain Pen</span>
              </button>

              <button
                type="button"
                onClick={() => handleToolSwitch('eraser')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap min-h-[36px] ${
                  tool === 'eraser'
                    ? 'bg-neutral-100 text-neutral-950 shadow-xs'
                    : 'text-neutral-300 hover:bg-neutral-800'
                }`}
              >
                <Eraser className="w-3.5 h-3.5" />
                <span>Eraser</span>
              </button>
            </div>

            {/* Crop Group */}
            <div className="inline-flex items-center p-1 rounded-xl bg-neutral-950 border border-neutral-800 gap-1">
              <button
                type="button"
                onClick={() => handleToolSwitch('crop-rect')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap min-h-[36px] ${
                  tool === 'crop-rect'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-neutral-300 hover:bg-neutral-800'
                }`}
              >
                <Crop className="w-3.5 h-3.5" />
                <span>Edge Crop</span>
              </button>

              <button
                type="button"
                onClick={() => handleToolSwitch('crop-freehand')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap min-h-[36px] ${
                  tool === 'crop-freehand'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-neutral-300 hover:bg-neutral-800'
                }`}
              >
                <Lasso className="w-3.5 h-3.5" />
                <span>Freehand Crop</span>
              </button>

              <button
                type="button"
                onClick={() => handleToolSwitch('crop-geo')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap min-h-[36px] ${
                  tool === 'crop-geo'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-neutral-300 hover:bg-neutral-800'
                }`}
              >
                <Pentagon className="w-3.5 h-3.5" />
                <span>Geometrical Cut</span>
              </button>
            </div>
          </div>

          {/* Contextual Sub-Controls */}
          <div className="flex items-center gap-3 text-xs">
            {tool === 'pen' && (
              <>
                <span className="text-neutral-400 whitespace-nowrap">Red Ink · Nib</span>
                <div className="inline-flex items-center gap-1">
                  {[
                    { label: 'Fine', size: 4 },
                    { label: 'Medium', size: 8 },
                    { label: 'Broad', size: 14 },
                  ].map((nib) => (
                    <button
                      key={nib.label}
                      type="button"
                      onClick={() => setPenSize(nib.size)}
                      className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                        penSize === nib.size
                          ? 'bg-red-600/25 text-red-300 border border-red-500/50'
                          : 'text-neutral-400 hover:text-neutral-200'
                      }`}
                    >
                      {nib.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleClearMarkup}
                  className="inline-flex items-center gap-1 text-neutral-400 hover:text-red-400 px-2 py-1 rounded-md"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear ink</span>
                </button>
              </>
            )}

            {tool === 'eraser' && (
              <>
                <label className="flex items-center gap-2 text-neutral-300">
                  <span>Eraser tip</span>
                  <input
                    type="range"
                    min={10}
                    max={48}
                    value={eraserSize}
                    onChange={(e) => setEraserSize(Number(e.target.value))}
                    className="w-24 accent-amber-500"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleClearMarkup}
                  className="inline-flex items-center gap-1 text-neutral-400 hover:text-red-400 px-2 py-1 rounded-md"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear all ink</span>
                </button>
              </>
            )}

            {tool === 'crop-rect' && (
              <button
                type="button"
                onClick={applyRectangularCrop}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium whitespace-nowrap"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Apply Edge Crop</span>
              </button>
            )}

            {tool === 'crop-freehand' && (
              <div className="flex items-center gap-2">
                {freehandClosed && freehandPoints.length >= 4 ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        freehandPointsRef.current = [];
                        setFreehandPoints([]);
                        setFreehandClosed(false);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-neutral-700 text-neutral-300 hover:bg-neutral-800"
                    >
                      Redraw
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPolygonCutout(freehandPoints)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Apply Cutout</span>
                    </button>
                  </>
                ) : (
                  <span className="text-neutral-400">
                    Draw around the area to cut out with finger, stylus, or mouse
                  </span>
                )}
              </div>
            )}

            {tool === 'crop-geo' && (
              <div className="flex items-center gap-2">
                <span className="text-neutral-400 font-mono tabular-nums">
                  {geoPoints.length} {geoPoints.length === 1 ? 'pt' : 'pts'}
                </span>
                {geoPoints.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setGeoClosed(false);
                        setGeoPoints((prev) => prev.slice(0, -1));
                      }}
                      className="px-2.5 py-1 rounded-lg border border-neutral-700 text-neutral-300 hover:bg-neutral-800"
                    >
                      Undo pt
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setGeoPoints([]);
                        setGeoClosed(false);
                      }}
                      className="px-2.5 py-1 rounded-lg border border-neutral-700 text-neutral-300 hover:bg-neutral-800"
                    >
                      Clear
                    </button>
                  </>
                )}
                {geoPoints.length >= 3 && (
                  <button
                    type="button"
                    onClick={() => applyPolygonCutout(geoPoints)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium whitespace-nowrap"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Apply Geometric Cut</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Center Interactive Canvas Stage */}
        <div className="flex-1 min-h-0 flex items-center justify-center p-4 sm:p-6 overflow-hidden bg-[#141518] relative">
          {loadError ? (
            <div className="text-center space-y-3">
              <p className="text-sm text-red-400">Could not decode this image for editing.</p>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-neutral-800 text-neutral-200 hover:bg-neutral-700"
              >
                Close Editor
              </button>
            </div>
          ) : !loaded || !imgSize ? (
            <div className="text-sm text-neutral-400">Loading image...</div>
          ) : (
            <div
              ref={stageRef}
              onPointerDown={handleStagePointerDown}
              onPointerMove={handleStagePointerMove}
              onPointerUp={handleStagePointerUp}
              onPointerCancel={handleStagePointerUp}
              className="relative inline-flex items-center justify-center max-w-full max-h-full touch-none select-none shadow-2xl rounded-md overflow-hidden"
              style={{
                aspectRatio: `${imgSize.width} / ${imgSize.height}`,
                cursor:
                  tool === 'pen' || tool === 'eraser' || tool === 'crop-freehand' || tool === 'crop-geo'
                    ? 'crosshair'
                    : 'default',
                backgroundImage:
                  'linear-gradient(45deg, #27272a 25%, transparent 25%), linear-gradient(-45deg, #27272a 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #27272a 75%), linear-gradient(-45deg, transparent 75%, #27272a 75%)',
                backgroundSize: '16px 16px',
                backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
                backgroundColor: '#1f2024',
              }}
            >
              {/* Layer 1: Base Photo */}
              <canvas
                ref={baseCanvasRef}
                className="block max-w-full max-h-[calc(100vh-230px)] w-auto h-auto pointer-events-none"
              />

              {/* Layer 2: Red Fountain Pen Markup Layer (Isolated so Eraser never deletes base photo) */}
              <canvas
                ref={markupCanvasRef}
                className="absolute inset-0 w-full h-full pointer-events-none"
              />

              {/* Layer 3: Precision SVG Crop Overlays */}
              {(tool === 'crop-rect' || tool === 'crop-freehand' || tool === 'crop-geo') && (
                <svg
                  viewBox={`0 0 ${imgSize.width} ${imgSize.height}`}
                  preserveAspectRatio="none"
                  className="absolute inset-0 w-full h-full overflow-visible"
                >
                  {/* === REGULAR EDGE CROP OVERLAY === */}
                  {tool === 'crop-rect' && (
                    <>
                      <defs>
                        <mask id="rect-crop-mask">
                          <rect x="0" y="0" width={imgSize.width} height={imgSize.height} fill="white" />
                          <rect
                            x={cropRect.x}
                            y={cropRect.y}
                            width={cropRect.w}
                            height={cropRect.h}
                            fill="black"
                          />
                        </mask>
                      </defs>

                      <rect
                        x="0"
                        y="0"
                        width={imgSize.width}
                        height={imgSize.height}
                        fill="rgba(0,0,0,0.58)"
                        mask="url(#rect-crop-mask)"
                      />

                      {/* Draggable interior box */}
                      <rect
                        x={cropRect.x}
                        y={cropRect.y}
                        width={cropRect.w}
                        height={cropRect.h}
                        fill="transparent"
                        stroke="#FFFFFF"
                        strokeWidth={2 * resolutionScale}
                        style={{ cursor: 'move' }}
                        onPointerDown={(e) => startRectDrag('move', e)}
                      />

                      {/* Rule of thirds guides */}
                      <line
                        x1={cropRect.x + cropRect.w / 3}
                        y1={cropRect.y}
                        x2={cropRect.x + cropRect.w / 3}
                        y2={cropRect.y + cropRect.h}
                        stroke="rgba(255,255,255,0.35)"
                        strokeWidth={1 * resolutionScale}
                        pointerEvents="none"
                      />
                      <line
                        x1={cropRect.x + (cropRect.w * 2) / 3}
                        y1={cropRect.y}
                        x2={cropRect.x + (cropRect.w * 2) / 3}
                        y2={cropRect.y + cropRect.h}
                        stroke="rgba(255,255,255,0.35)"
                        strokeWidth={1 * resolutionScale}
                        pointerEvents="none"
                      />
                      <line
                        x1={cropRect.x}
                        y1={cropRect.y + cropRect.h / 3}
                        x2={cropRect.x + cropRect.w}
                        y2={cropRect.y + cropRect.h / 3}
                        stroke="rgba(255,255,255,0.35)"
                        strokeWidth={1 * resolutionScale}
                        pointerEvents="none"
                      />
                      <line
                        x1={cropRect.x}
                        y1={cropRect.y + (cropRect.h * 2) / 3}
                        x2={cropRect.x + cropRect.w}
                        y2={cropRect.y + (cropRect.h * 2) / 3}
                        stroke="rgba(255,255,255,0.35)"
                        strokeWidth={1 * resolutionScale}
                        pointerEvents="none"
                      />

                      {/* 8 Corner + Edge Handles */}
                      {(
                        [
                          { h: 'nw', cx: cropRect.x, cy: cropRect.y, cur: 'nwse-resize' },
                          { h: 'n', cx: cropRect.x + cropRect.w / 2, cy: cropRect.y, cur: 'ns-resize' },
                          { h: 'ne', cx: cropRect.x + cropRect.w, cy: cropRect.y, cur: 'nesw-resize' },
                          { h: 'e', cx: cropRect.x + cropRect.w, cy: cropRect.y + cropRect.h / 2, cur: 'ew-resize' },
                          { h: 'se', cx: cropRect.x + cropRect.w, cy: cropRect.y + cropRect.h, cur: 'nwse-resize' },
                          { h: 's', cx: cropRect.x + cropRect.w / 2, cy: cropRect.y + cropRect.h, cur: 'ns-resize' },
                          { h: 'sw', cx: cropRect.x, cy: cropRect.y + cropRect.h, cur: 'nesw-resize' },
                          { h: 'w', cx: cropRect.x, cy: cropRect.y + cropRect.h / 2, cur: 'ew-resize' },
                        ] as { h: RectHandle; cx: number; cy: number; cur: string }[]
                      ).map((item) => (
                        <circle
                          key={item.h}
                          cx={item.cx}
                          cy={item.cy}
                          r={handleRadius}
                          fill="#F59E0B"
                          stroke="#FFFFFF"
                          strokeWidth={2 * resolutionScale}
                          style={{ cursor: item.cur }}
                          onPointerDown={(e) => startRectDrag(item.h, e)}
                        />
                      ))}
                    </>
                  )}

                  {/* === FREEHAND CROP OVERLAY === */}
                  {tool === 'crop-freehand' && freehandPoints.length > 1 && (
                    <>
                      {freehandClosed && (
                        <>
                          <defs>
                            <mask id="freehand-crop-mask">
                              <rect x="0" y="0" width={imgSize.width} height={imgSize.height} fill="white" />
                              <polygon points={pointsToSvg(freehandPoints)} fill="black" />
                            </mask>
                          </defs>
                          <rect
                            x="0"
                            y="0"
                            width={imgSize.width}
                            height={imgSize.height}
                            fill="rgba(0,0,0,0.58)"
                            mask="url(#freehand-crop-mask)"
                          />
                        </>
                      )}
                      {freehandClosed ? (
                        <polygon
                          points={pointsToSvg(freehandPoints)}
                          fill="rgba(245,158,11,0.08)"
                          stroke="#FFFFFF"
                          strokeWidth={2.5 * resolutionScale}
                          strokeDasharray={`${6 * resolutionScale} ${4 * resolutionScale}`}
                          strokeLinejoin="round"
                          pointerEvents="none"
                        />
                      ) : (
                        <polyline
                          points={pointsToSvg(freehandPoints)}
                          fill="none"
                          stroke="#FFFFFF"
                          strokeWidth={2.5 * resolutionScale}
                          strokeDasharray={`${6 * resolutionScale} ${4 * resolutionScale}`}
                          strokeLinejoin="round"
                          pointerEvents="none"
                        />
                      )}
                    </>
                  )}

                  {/* === GEOMETRICAL POINT-TO-POINT CUT OVERLAY === */}
                  {tool === 'crop-geo' && (
                    <>
                      {geoPoints.length >= 3 && (
                        <>
                          <defs>
                            <mask id="geo-crop-mask">
                              <rect x="0" y="0" width={imgSize.width} height={imgSize.height} fill="white" />
                              <polygon points={pointsToSvg(geoPoints)} fill="black" />
                            </mask>
                          </defs>
                          <rect
                            x="0"
                            y="0"
                            width={imgSize.width}
                            height={imgSize.height}
                            fill={geoClosed ? 'rgba(0,0,0,0.6)' : 'rgba(0,0,0,0.32)'}
                            mask="url(#geo-crop-mask)"
                            pointerEvents="none"
                          />
                        </>
                      )}

                      {geoPoints.length > 1 && (
                        <polyline
                          points={
                            geoClosed
                              ? pointsToSvg([...geoPoints, geoPoints[0]])
                              : pointsToSvg(geoPoints)
                          }
                          fill="none"
                          stroke="#FFFFFF"
                          strokeWidth={2.5 * resolutionScale}
                          strokeLinejoin="round"
                          pointerEvents="none"
                        />
                      )}

                      {/* Live rubber-band straight line to cursor before closing */}
                      {!geoClosed && geoPoints.length > 0 && geoHoverPt && (
                        <line
                          x1={geoPoints[geoPoints.length - 1].x}
                          y1={geoPoints[geoPoints.length - 1].y}
                          x2={geoHoverPt.x}
                          y2={geoHoverPt.y}
                          stroke="#F59E0B"
                          strokeWidth={2 * resolutionScale}
                          strokeDasharray={`${5 * resolutionScale} ${4 * resolutionScale}`}
                          pointerEvents="none"
                        />
                      )}

                      {/* Draggable Polygon Vertices */}
                      {geoPoints.map((pt, idx) => {
                        const isFirstClosable = idx === 0 && geoPoints.length >= 3 && !geoClosed;
                        return (
                          <g key={idx}>
                            {isFirstClosable && (
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r={handleRadius * 1.75}
                                fill="rgba(245,158,11,0.28)"
                                stroke="#F59E0B"
                                strokeWidth={1.5 * resolutionScale}
                                pointerEvents="none"
                              />
                            )}
                            <circle
                              cx={pt.x}
                              cy={pt.y}
                              r={handleRadius}
                              fill={isFirstClosable ? '#10B981' : '#F59E0B'}
                              stroke="#FFFFFF"
                              strokeWidth={2 * resolutionScale}
                              style={{ cursor: 'grab' }}
                              onPointerDown={(e) => startGeoVertexDrag(idx, e)}
                            />
                          </g>
                        );
                      })}
                    </>
                  )}
                </svg>
              )}
            </div>
          )}
        </div>

        {/* Bottom Helpful Status Hint */}
        <div className="px-5 py-2.5 bg-neutral-950/80 border-t border-neutral-800 flex items-center justify-between text-xs text-neutral-400 shrink-0">
          <span>
            {tool === 'pen' &&
              'Fountain Pen (red ink only) — draw with finger, stylus, or mouse.'}
            {tool === 'eraser' &&
              'Eraser — removes only red markup strokes without erasing the photo.'}
            {tool === 'crop-rect' &&
              'Edge Crop — drag any corner or edge handle to trim the image, then tap Apply Edge Crop.'}
            {tool === 'crop-freehand' &&
              'Freehand Crop — trace around the area you want to cut out, then tap Apply Cutout.'}
            {tool === 'crop-geo' &&
              'Geometrical Cut — tap to place points connected by straight lines; tap the first green point or Apply Geometric Cut to finish. Drag any point to adjust.'}
          </span>
          {imgSize && (
            <span className="font-mono tabular-nums text-neutral-500 hidden sm:inline">
              {imgSize.width} × {imgSize.height}px
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
