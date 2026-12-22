import type { InkPoint, InkStroke, InkTool, PaperGuideStyle } from '../types/notes';

/**
 * Logical coordinate space width for all handwriting strokes.
 * Using a normalized logical width ensures strokes scale identically across
 * desktop sheets, floating sticky windows, mobile screens, and PDF exports.
 */
export const HANDWRITING_LOGICAL_WIDTH = 1000;
export const HANDWRITING_DEFAULT_HEIGHT = 560;
export const HANDWRITING_HEIGHT_STEP = 320;
export const HANDWRITING_MAX_HEIGHT = 2800;

export const MIN_POINT_DISTANCE = 2.2;
export const MAX_STROKES_PER_PAGE = 600;
export const MAX_POINTS_PER_STROKE = 900;

export interface InkColorOption {
  id: string;
  label: string;
  lightHex: string;
  darkHex: string;
}

export const INK_COLOR_OPTIONS: InkColorOption[] = [
  { id: 'ink', label: 'Ink', lightHex: '#18181B', darkHex: '#F4F4F5' },
  { id: 'cobalt', label: 'Cobalt Blue', lightHex: '#1D4ED8', darkHex: '#60A5FA' },
  { id: 'crimson', label: 'Crimson', lightHex: '#DC2626', darkHex: '#F87171' },
  { id: 'emerald', label: 'Forest', lightHex: '#047857', darkHex: '#34D399' },
  { id: 'amber', label: 'Amber', lightHex: '#B45309', darkHex: '#FBBF24' },
  { id: 'violet', label: 'Plum', lightHex: '#6D28D9', darkHex: '#A78BFA' },
];

export interface InkSizeOption {
  id: 'fine' | 'medium' | 'bold';
  label: string;
  size: number;
}

export const INK_SIZE_OPTIONS: InkSizeOption[] = [
  { id: 'fine', label: 'Fine', size: 2.6 },
  { id: 'medium', label: 'Medium', size: 4.5 },
  { id: 'bold', label: 'Bold', size: 7.4 },
];

export const PAPER_GUIDE_OPTIONS: { id: PaperGuideStyle; label: string }[] = [
  { id: 'lined', label: 'Ruled' },
  { id: 'dot', label: 'Dots' },
  { id: 'grid', label: 'Grid' },
  { id: 'blank', label: 'Blank' },
];

export function resolveInkColorHex(colorId: string, isDarkPaper: boolean): string {
  const match = INK_COLOR_OPTIONS.find((c) => c.id === colorId);
  if (match) return isDarkPaper ? match.darkHex : match.lightHex;
  // Support direct hex values if stored directly
  if (colorId.startsWith('#')) return colorId;
  return isDarkPaper ? '#F4F4F5' : '#18181B';
}

/**
 * Determines whether a pointer event should be accepted for drawing based on palm-rejection mode.
 */
export function shouldAcceptPointerForDrawing(
  pointerType: string,
  stylusOnly: boolean,
  isPrimary: boolean
): boolean {
  if (!isPrimary) return false;
  if (!stylusOnly) return true;
  // In Stylus Only (Palm Reject) mode, ignore finger ('touch') input while allowing stylus ('pen') and mouse ('mouse').
  return pointerType !== 'touch';
}

/**
 * Converts a client pointer coordinate inside a canvas bounding box into logical handwriting coordinates.
 */
export function clientToLogicalPoint(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  logicalHeight: number,
  pressure = 0.5
): InkPoint {
  const safeW = Math.max(1, rect.width);
  const safeH = Math.max(1, rect.height);
  const rawX = ((clientX - rect.left) / safeW) * HANDWRITING_LOGICAL_WIDTH;
  const rawY = ((clientY - rect.top) / safeH) * logicalHeight;

  const clampedX = Math.max(0, Math.min(HANDWRITING_LOGICAL_WIDTH, rawX));
  const clampedY = Math.max(0, Math.min(logicalHeight, rawY));
  const normalizedPressure =
    typeof pressure === 'number' && Number.isFinite(pressure) && pressure > 0
      ? Math.max(0.1, Math.min(1, pressure))
      : 0.5;

  return {
    x: Math.round(clampedX * 10) / 10,
    y: Math.round(clampedY * 10) / 10,
    p: Math.round(normalizedPressure * 100) / 100,
  };
}

/**
 * Appends a point to a stroke if it moved far enough from the last point to avoid redundant jitter.
 */
export function appendFilteredPoint(
  points: InkPoint[],
  next: InkPoint,
  minDistance = MIN_POINT_DISTANCE
): InkPoint[] {
  if (points.length === 0) return [next];
  if (points.length >= MAX_POINTS_PER_STROKE) return points;
  const last = points[points.length - 1];
  const dist = Math.hypot(next.x - last.x, next.y - last.y);
  if (dist < minDistance) return points;
  return [...points, next];
}

/**
 * Computes effective stroke width given base size, tool type, stylus pressure, and stroke velocity.
 */
export function computeStrokeWidth(
  baseSize: number,
  tool: InkTool,
  pressure: number,
  velocityPxPerMs = 0
): number {
  if (tool === 'highlighter') {
    return baseSize * 3.4;
  }

  const hasTruePressure = pressure > 0 && Math.abs(pressure - 0.5) > 0.02;
  const speedFactor = Math.max(0.68, Math.min(1.18, 1.12 - velocityPxPerMs * 0.14));
  const pressureFactor = hasTruePressure ? 0.52 + pressure * 0.96 : speedFactor;

  if (tool === 'fountain') {
    return Math.max(1.2, baseSize * 1.15 * pressureFactor);
  }
  return Math.max(1.1, baseSize * (0.85 + 0.3 * pressureFactor));
}

/**
 * Minimum Euclidean distance from point P to line segment AB.
 */
export function distanceToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  return Math.hypot(px - projX, py - projY);
}

/**
 * Hit-tests whether an eraser pointer at (x, y) with given radius intersects a stroke.
 */
export function doesPointHitStroke(
  stroke: InkStroke,
  x: number,
  y: number,
  eraserRadius = 18
): boolean {
  const pts = stroke.points;
  if (pts.length === 0) return false;
  const effectiveRadius =
    eraserRadius + (stroke.tool === 'highlighter' ? stroke.size * 1.6 : stroke.size * 0.65);

  if (pts.length === 1) {
    return Math.hypot(x - pts[0].x, y - pts[0].y) <= effectiveRadius;
  }

  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (distanceToSegment(x, y, a.x, a.y, b.x, b.y) <= effectiveRadius) {
      return true;
    }
  }
  return false;
}

/**
 * Filters out any strokes hit by an eraser path segment from `from` to `to`.
 */
export function eraseStrokesAlongSegment(
  strokes: InkStroke[],
  from: { x: number; y: number },
  to: { x: number; y: number },
  eraserRadius = 18
): { remaining: InkStroke[]; removedCount: number } {
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.max(1, Math.ceil(dist / Math.max(4, eraserRadius * 0.5)));

  const remaining: InkStroke[] = [];
  let removedCount = 0;

  for (const stroke of strokes) {
    let hit = false;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const sx = from.x + (to.x - from.x) * t;
      const sy = from.y + (to.y - from.y) * t;
      if (doesPointHitStroke(stroke, sx, sy, eraserRadius)) {
        hit = true;
        break;
      }
    }
    if (hit) {
      removedCount += 1;
    } else {
      remaining.push(stroke);
    }
  }

  return { remaining, removedCount };
}

/**
 * Computes the next expanded logical height when the user requests more writing space.
 */
export function expandHandwritingHeight(currentHeight?: number): number {
  const base =
    typeof currentHeight === 'number' && currentHeight >= HANDWRITING_DEFAULT_HEIGHT
      ? currentHeight
      : HANDWRITING_DEFAULT_HEIGHT;
  return Math.min(HANDWRITING_MAX_HEIGHT, base + HANDWRITING_HEIGHT_STEP);
}

/**
 * Draws paper guides (ruled lines, dots, or square grid) onto a 2D canvas context
 * scaled from logical coordinates to physical canvas dimensions.
 */
export function renderPaperGuide(
  ctx: CanvasRenderingContext2D,
  guide: PaperGuideStyle,
  canvasWidth: number,
  canvasHeight: number,
  logicalHeight: number,
  isDarkPaper: boolean
): void {
  if (guide === 'blank') return;

  const scaleX = canvasWidth / HANDWRITING_LOGICAL_WIDTH;
  const scaleY = canvasHeight / Math.max(1, logicalHeight);
  const lineStep = 44; // logical units between ruled lines

  ctx.save();
  const guideStroke = isDarkPaper ? 'rgba(255, 255, 255, 0.11)' : 'rgba(23, 23, 23, 0.10)';
  const marginStroke = isDarkPaper ? 'rgba(248, 113, 113, 0.22)' : 'rgba(220, 38, 38, 0.18)';

  if (guide === 'lined') {
    ctx.strokeStyle = guideStroke;
    ctx.lineWidth = Math.max(1, scaleY * 1.1);
    for (let y = lineStep; y < logicalHeight; y += lineStep) {
      const py = Math.round(y * scaleY) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.lineTo(canvasWidth, py);
      ctx.stroke();
    }
    // Subtle notebook vertical margin rule
    ctx.strokeStyle = marginStroke;
    ctx.lineWidth = Math.max(1, scaleX * 1.2);
    const marginX = Math.round(72 * scaleX) + 0.5;
    ctx.beginPath();
    ctx.moveTo(marginX, 0);
    ctx.lineTo(marginX, canvasHeight);
    ctx.stroke();
  } else if (guide === 'grid') {
    const step = 38;
    ctx.strokeStyle = guideStroke;
    ctx.lineWidth = Math.max(1, scaleX * 0.9);
    for (let x = step; x < HANDWRITING_LOGICAL_WIDTH; x += step) {
      const px = Math.round(x * scaleX) + 0.5;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, canvasHeight);
      ctx.stroke();
    }
    for (let y = step; y < logicalHeight; y += step) {
      const py = Math.round(y * scaleY) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.lineTo(canvasWidth, py);
      ctx.stroke();
    }
  } else if (guide === 'dot') {
    const step = 36;
    ctx.fillStyle = isDarkPaper ? 'rgba(255, 255, 255, 0.20)' : 'rgba(23, 23, 23, 0.18)';
    const dotRadius = Math.max(1, scaleX * 1.45);
    for (let y = step; y < logicalHeight; y += step) {
      for (let x = step; x < HANDWRITING_LOGICAL_WIDTH; x += step) {
        ctx.beginPath();
        ctx.arc(x * scaleX, y * scaleY, dotRadius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  ctx.restore();
}

/**
 * Renders a single smooth vector ink stroke onto a 2D canvas context.
 */
export function renderInkStroke(
  ctx: CanvasRenderingContext2D,
  stroke: InkStroke,
  canvasWidth: number,
  canvasHeight: number,
  logicalHeight: number,
  isDarkPaper: boolean
): void {
  const pts = stroke.points;
  if (pts.length === 0) return;

  const scaleX = canvasWidth / HANDWRITING_LOGICAL_WIDTH;
  const scaleY = canvasHeight / Math.max(1, logicalHeight);
  const avgScale = (scaleX + scaleY) * 0.5;
  const hex = resolveInkColorHex(stroke.color, isDarkPaper);

  ctx.save();
  ctx.lineCap = stroke.tool === 'highlighter' ? 'butt' : 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = hex;
  ctx.fillStyle = hex;
  ctx.globalAlpha = stroke.tool === 'highlighter' ? 0.34 : 1;

  if (pts.length === 1) {
    const p = pts[0];
    const radius = Math.max(1, (computeStrokeWidth(stroke.size, stroke.tool, p.p) * avgScale) / 2);
    ctx.beginPath();
    ctx.arc(p.x * scaleX, p.y * scaleY, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (stroke.tool === 'fountain') {
    // Calligraphic angled nib sweep along smoothed midpoints for expressive pen handwriting
    const nibAngle = (-36 * Math.PI) / 180;
    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1];
      const curr = pts[i];
      const x0 = prev.x * scaleX;
      const y0 = prev.y * scaleY;
      const x1 = curr.x * scaleX;
      const y1 = curr.y * scaleY;
      const dist = Math.hypot(x1 - x0, y1 - y0);
      const w = computeStrokeWidth(stroke.size, 'fountain', curr.p) * avgScale * 0.58;
      const steps = Math.max(1, Math.ceil(dist / Math.max(1, w * 0.45)));

      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const px = x0 + (x1 - x0) * t;
        const py = y0 + (y1 - y0) * t;
        ctx.beginPath();
        ctx.ellipse(px, py, Math.max(1, w * 1.18), Math.max(0.8, w * 0.44), nibAngle, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    return;
  }

  // Smooth quadratic midpoint spline for Pen and Highlighter
  if (stroke.tool === 'highlighter') {
    ctx.lineWidth = computeStrokeWidth(stroke.size, 'highlighter', 0.5) * avgScale;
    ctx.beginPath();
    ctx.moveTo(pts[0].x * scaleX, pts[0].y * scaleY);
    for (let i = 1; i < pts.length - 1; i++) {
      const midX = ((pts[i].x + pts[i + 1].x) / 2) * scaleX;
      const midY = ((pts[i].y + pts[i + 1].y) / 2) * scaleY;
      ctx.quadraticCurveTo(pts[i].x * scaleX, pts[i].y * scaleY, midX, midY);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x * scaleX, last.y * scaleY);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Pressure-modulated smooth pen segments
  for (let i = 1; i < pts.length; i++) {
    const p0 = pts[i - 1];
    const p1 = pts[i];
    const pPrev = i > 1 ? pts[i - 2] : p0;
    const mid0x = ((pPrev.x + p0.x) / 2) * scaleX;
    const mid0y = ((pPrev.y + p0.y) / 2) * scaleY;
    const mid1x = ((p0.x + p1.x) / 2) * scaleX;
    const mid1y = ((p0.y + p1.y) / 2) * scaleY;

    ctx.lineWidth = computeStrokeWidth(stroke.size, 'pen', (p0.p + p1.p) / 2) * avgScale;
    ctx.beginPath();
    if (i === 1) {
      ctx.moveTo(p0.x * scaleX, p0.y * scaleY);
      ctx.lineTo(mid1x, mid1y);
    } else {
      ctx.moveTo(mid0x, mid0y);
      ctx.quadraticCurveTo(p0.x * scaleX, p0.y * scaleY, mid1x, mid1y);
    }
    ctx.stroke();
  }

  const secondLast = pts[pts.length - 2];
  const last = pts[pts.length - 1];
  ctx.lineWidth = computeStrokeWidth(stroke.size, 'pen', last.p) * avgScale;
  ctx.beginPath();
  ctx.moveTo(((secondLast.x + last.x) / 2) * scaleX, ((secondLast.y + last.y) / 2) * scaleY);
  ctx.lineTo(last.x * scaleX, last.y * scaleY);
  ctx.stroke();

  ctx.restore();
}

/**
 * Renders all handwriting strokes (and optional guide lines) onto a fresh offscreen canvas
 * and returns a crisp PNG Data URL suitable for PDF export and PiP views.
 */
export function renderHandwritingToDataUrl(
  strokes: InkStroke[],
  options: {
    logicalHeight: number;
    guide: PaperGuideStyle;
    paperBg: string;
    isDarkPaper: boolean;
    pixelWidth?: number;
  }
): { dataUrl: string; width: number; height: number } | null {
  if (typeof document === 'undefined' || strokes.length === 0) return null;

  const logicalHeight = Math.max(HANDWRITING_DEFAULT_HEIGHT, options.logicalHeight || HANDWRITING_DEFAULT_HEIGHT);
  // Trim trailing empty space below the lowest stroke for cleaner PDF layout while keeping at least 360 logical units
  let maxStrokeY = 0;
  for (const s of strokes) {
    for (const p of s.points) {
      if (p.y > maxStrokeY) maxStrokeY = p.y;
    }
  }
  const effectiveLogicalHeight = Math.min(
    logicalHeight,
    Math.max(360, Math.ceil((maxStrokeY + 64) / 44) * 44)
  );

  const outW = options.pixelWidth || 1400;
  const outH = Math.round((outW / HANDWRITING_LOGICAL_WIDTH) * effectiveLogicalHeight);

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = options.paperBg;
  ctx.fillRect(0, 0, outW, outH);

  renderPaperGuide(ctx, options.guide, outW, outH, effectiveLogicalHeight, options.isDarkPaper);
  for (const stroke of strokes) {
    renderInkStroke(ctx, stroke, outW, outH, effectiveLogicalHeight, options.isDarkPaper);
  }

  return {
    dataUrl: canvas.toDataURL('image/png'),
    width: outW,
    height: outH,
  };
}
