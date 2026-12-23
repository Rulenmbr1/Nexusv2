/**
 * 3-Color street-art graffiti rendering engine for the NeXus launch splash slogan:
 * "Notepad on Steroids"
 *
 * Strictly uses a cohesive 3-color palette (no pink, brown, black, or grey):
 *   1. Main Color:         Electric Cyan (#00D4FF)
 *   2. Accents/Highlights: Neon Lime (#B8FF00) — contrasting neon highlight color
 *   3. Shadow:             Deep Electric Indigo (#3E1B9B) — rich non-black/non-grey shadow
 */

export interface Point2D {
  x: number;
  y: number;
}

export type StrokeSegment =
  | { type: 'M'; x: number; y: number }
  | { type: 'L'; x: number; y: number }
  | { type: 'Q'; cx: number; cy: number; x: number; y: number }
  | { type: 'C'; c1x: number; c1y: number; c2x: number; c2y: number; x: number; y: number };

export interface GraffitiGlyphDef {
  width: number;
  strokes: StrokeSegment[][];
  dripAnchors?: Array<{ x: number; y: number; len: number }>;
  highlights?: StrokeSegment[][];
}

export interface PositionedLetter {
  char: string;
  index: number;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  strokeWidth: number;
  /** Subtle per-letter variation in how the 3 colors interact (cyan-forward vs neon-kissed) */
  accentBias: number;
  startTime: number;
  endTime: number;
  polylines: Point2D[][];
  highlightLines: Point2D[][];
  edgeMist: Array<{
    strokeIdx: number;
    t: number;
    dx: number;
    dy: number;
    r: number;
    color: string;
    alpha: number;
  }>;
  splatters: Array<{
    strokeIdx: number;
    t: number;
    dx: number;
    dy: number;
    r: number;
    color: string;
    alpha: number;
  }>;
  innerSpecks: Array<{
    x: number;
    y: number;
    r: number;
    color: string;
    alpha: number;
  }>;
  overlaps: Array<{ x: number; y: number; r: number; triggerT: number }>;
  drips: Array<{ x: number; y: number; length: number; radius: number; color: string; delay: number }>;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

export interface GraffitiComposition {
  width: number;
  height: number;
  letters: PositionedLetter[];
  swooshPoints: Point2D[];
  swooshStart: number;
  swooshEnd: number;
  swooshSplatters: Array<{ x: number; y: number; r: number; color: string; t: number }>;
  undercoatClouds: Array<{ x: number; y: number; rx: number; ry: number; color: string; start: number }>;
}

// Strict 3-Color Graffiti Palette (Zero Pink, Zero Brown, Zero Black, Zero Grey)
export const GRAFFITI_PALETTE = {
  main: '#00D4FF', // 1. Main Color — Electric Cyan
  accent: '#B8FF00', // 2. Accents / Highlights — Contrasting Neon Lime
  shadow: '#3E1B9B', // 3. Shadow — Deep Electric Indigo (non-black, non-grey)
} as const;

const TRANSPARENT_MAIN = 'rgba(0, 212, 255, 0)';
const TRANSPARENT_ACCENT = 'rgba(184, 255, 0, 0)';
const TRANSPARENT_SHADOW = 'rgba(62, 27, 155, 0)';

function createRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const GLYPHS: Record<string, GraffitiGlyphDef> = {
  N: {
    width: 86,
    strokes: [
      [
        { type: 'M', x: 16, y: 94 },
        { type: 'Q', cx: 14, cy: 50, x: 17, y: 8 },
      ],
      [
        { type: 'M', x: 19, y: 11 },
        { type: 'Q', cx: 47, cy: 48, x: 72, y: 90 },
      ],
      [
        { type: 'M', x: 73, y: 92 },
        { type: 'Q', cx: 76, cy: 48, x: 74, y: 7 },
      ],
    ],
    dripAnchors: [
      { x: 15, y: 96, len: 22 },
      { x: 74, y: 95, len: 14 },
    ],
    highlights: [
      [
        { type: 'M', x: 13, y: 19 },
        { type: 'L', x: 13, y: 52 },
      ],
      [
        { type: 'M', x: 26, y: 22 },
        { type: 'L', x: 56, y: 66 },
      ],
    ],
  },
  o: {
    width: 68,
    strokes: [
      [
        { type: 'M', x: 37, y: 28 },
        { type: 'C', c1x: 7, c1y: 28, c2x: 6, c2y: 94, x: 35, y: 94 },
        { type: 'C', c1x: 64, c1y: 94, c2x: 65, c2y: 28, x: 37, y: 28 },
      ],
    ],
    dripAnchors: [{ x: 34, y: 96, len: 13 }],
    highlights: [
      [
        { type: 'M', x: 21, y: 40 },
        { type: 'Q', cx: 14, cy: 54, x: 19, y: 72 },
      ],
    ],
  },
  t: {
    width: 56,
    strokes: [
      [
        { type: 'M', x: 29, y: 10 },
        { type: 'L', x: 27, y: 68 },
        { type: 'Q', cx: 27, cy: 94, x: 48, y: 90 },
      ],
      [
        { type: 'M', x: 8, y: 36 },
        { type: 'Q', cx: 30, cy: 32, x: 51, y: 30 },
      ],
    ],
    highlights: [
      [
        { type: 'M', x: 25, y: 16 },
        { type: 'L', x: 24, y: 44 },
      ],
    ],
  },
  e: {
    width: 66,
    strokes: [
      [
        { type: 'M', x: 18, y: 58 },
        { type: 'Q', cx: 42, cy: 56, x: 58, y: 53 },
        { type: 'C', c1x: 60, c1y: 24, c2x: 14, c2y: 24, x: 12, y: 58 },
        { type: 'C', c1x: 10, c1y: 92, c2x: 42, c2y: 98, x: 58, y: 83 },
      ],
    ],
    dripAnchors: [{ x: 34, y: 95, len: 16 }],
    highlights: [
      [
        { type: 'M', x: 19, y: 42 },
        { type: 'Q', cx: 30, cy: 31, x: 46, y: 35 },
      ],
    ],
  },
  p: {
    width: 68,
    strokes: [
      [
        { type: 'M', x: 18, y: 28 },
        { type: 'Q', cx: 16, cy: 72, x: 14, y: 112 },
      ],
      [
        { type: 'M', x: 20, y: 36 },
        { type: 'C', c1x: 62, c1y: 22, c2x: 65, c2y: 84, x: 20, y: 80 },
      ],
    ],
    dripAnchors: [{ x: 14, y: 114, len: 15 }],
    highlights: [
      [
        { type: 'M', x: 32, y: 34 },
        { type: 'Q', cx: 48, cy: 38, x: 50, y: 55 },
      ],
    ],
  },
  a: {
    width: 68,
    strokes: [
      [
        { type: 'M', x: 52, y: 42 },
        { type: 'C', c1x: 14, c1y: 22, c2x: 6, c2y: 94, x: 48, y: 86 },
      ],
      [
        { type: 'M', x: 54, y: 30 },
        { type: 'L', x: 53, y: 74 },
        { type: 'Q', cx: 53, cy: 92, x: 63, y: 90 },
      ],
    ],
    highlights: [
      [
        { type: 'M', x: 24, y: 45 },
        { type: 'Q', cx: 16, cy: 60, x: 22, y: 76 },
      ],
    ],
  },
  d: {
    width: 70,
    strokes: [
      [
        { type: 'M', x: 52, y: 44 },
        { type: 'C', c1x: 12, c1y: 24, c2x: 6, c2y: 94, x: 50, y: 86 },
      ],
      [
        { type: 'M', x: 54, y: 6 },
        { type: 'Q', cx: 53, cy: 50, x: 56, y: 92 },
      ],
    ],
    dripAnchors: [{ x: 55, y: 94, len: 18 }],
    highlights: [
      [
        { type: 'M', x: 51, y: 14 },
        { type: 'L', x: 51, y: 46 },
      ],
    ],
  },
  n: {
    width: 66,
    strokes: [
      [
        { type: 'M', x: 16, y: 30 },
        { type: 'L', x: 15, y: 92 },
      ],
      [
        { type: 'M', x: 17, y: 48 },
        { type: 'C', c1x: 25, c1y: 24, c2x: 54, c2y: 26, x: 54, y: 52 },
        { type: 'L', x: 56, y: 92 },
      ],
    ],
    highlights: [
      [
        { type: 'M', x: 25, y: 34 },
        { type: 'Q', cx: 40, cy: 29, x: 48, y: 40 },
      ],
    ],
  },
  S: {
    width: 82,
    strokes: [
      [
        { type: 'M', x: 69, y: 20 },
        { type: 'C', c1x: 62, c1y: 4, c2x: 16, c2y: 4, x: 14, y: 29 },
        { type: 'C', c1x: 12, c1y: 52, c2x: 72, c2y: 46, x: 72, y: 73 },
        { type: 'C', c1x: 72, c1y: 97, c2x: 20, c2y: 98, x: 11, y: 81 },
      ],
    ],
    dripAnchors: [
      { x: 44, y: 96, len: 24 },
      { x: 14, y: 86, len: 15 },
    ],
    highlights: [
      [
        { type: 'M', x: 24, y: 18 },
        { type: 'Q', cx: 36, cy: 11, x: 56, y: 15 },
      ],
      [
        { type: 'M', x: 62, y: 63 },
        { type: 'Q', cx: 66, cy: 76, x: 54, y: 86 },
      ],
    ],
  },
  r: {
    width: 54,
    strokes: [
      [
        { type: 'M', x: 17, y: 30 },
        { type: 'L', x: 16, y: 92 },
      ],
      [
        { type: 'M', x: 19, y: 49 },
        { type: 'C', c1x: 24, c1y: 28, c2x: 42, c2y: 26, x: 51, y: 35 },
      ],
    ],
    highlights: [
      [
        { type: 'M', x: 14, y: 38 },
        { type: 'L', x: 14, y: 68 },
      ],
    ],
  },
  i: {
    width: 36,
    strokes: [
      [
        { type: 'M', x: 19, y: 35 },
        { type: 'L', x: 17, y: 92 },
      ],
      [
        { type: 'M', x: 19, y: 12 },
        { type: 'L', x: 20.5, y: 13.5 },
      ],
    ],
    highlights: [
      [
        { type: 'M', x: 16, y: 42 },
        { type: 'L', x: 15, y: 68 },
      ],
    ],
  },
  s: {
    width: 62,
    strokes: [
      [
        { type: 'M', x: 52, y: 38 },
        { type: 'C', c1x: 46, c1y: 24, c2x: 14, c2y: 24, x: 14, y: 43 },
        { type: 'C', c1x: 14, c1y: 59, c2x: 54, c2y: 56, x: 54, y: 76 },
        { type: 'C', c1x: 54, c1y: 96, c2x: 18, c2y: 96, x: 11, y: 83 },
      ],
    ],
    dripAnchors: [{ x: 34, y: 95, len: 20 }],
    highlights: [
      [
        { type: 'M', x: 22, y: 33 },
        { type: 'Q', cx: 34, cy: 29, x: 45, y: 34 },
      ],
    ],
  },
};

function sampleStrokeSegments(segments: StrokeSegment[], stepsPerSeg = 22): Point2D[] {
  const pts: Point2D[] = [];
  let cx = 0;
  let cy = 0;

  for (const seg of segments) {
    if (seg.type === 'M') {
      cx = seg.x;
      cy = seg.y;
      pts.push({ x: cx, y: cy });
    } else if (seg.type === 'L') {
      for (let i = 1; i <= stepsPerSeg; i++) {
        const t = i / stepsPerSeg;
        pts.push({ x: cx + (seg.x - cx) * t, y: cy + (seg.y - cy) * t });
      }
      cx = seg.x;
      cy = seg.y;
    } else if (seg.type === 'Q') {
      for (let i = 1; i <= stepsPerSeg; i++) {
        const t = i / stepsPerSeg;
        const mt = 1 - t;
        pts.push({
          x: mt * mt * cx + 2 * mt * t * seg.cx + t * t * seg.x,
          y: mt * mt * cy + 2 * mt * t * seg.cy + t * t * seg.y,
        });
      }
      cx = seg.x;
      cy = seg.y;
    } else if (seg.type === 'C') {
      for (let i = 1; i <= stepsPerSeg; i++) {
        const t = i / stepsPerSeg;
        const mt = 1 - t;
        pts.push({
          x:
            mt * mt * mt * cx +
            3 * mt * mt * t * seg.c1x +
            3 * mt * t * t * seg.c2x +
            t * t * t * seg.x,
          y:
            mt * mt * mt * cy +
            3 * mt * mt * t * seg.c1y +
            3 * mt * t * t * seg.c2y +
            t * t * t * seg.y,
        });
      }
      cx = seg.x;
      cy = seg.y;
    }
  }
  return pts;
}

function transformPoint(
  p: Point2D,
  ox: number,
  oy: number,
  scale: number,
  rotation: number,
  pivotX: number,
  pivotY: number
): Point2D {
  const lx = (p.x - pivotX) * scale;
  const ly = (p.y - pivotY) * scale;
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  return {
    x: ox + lx * cos - ly * sin,
    y: oy + lx * sin + ly * cos,
  };
}

function detectStrokeOverlaps(
  polylines: Point2D[][],
  strokeWidth: number
): PositionedLetter['overlaps'] {
  const overlaps: PositionedLetter['overlaps'] = [];
  if (polylines.length < 2) return overlaps;

  const threshold = strokeWidth * 0.72;
  const strokeCount = polylines.length;

  for (let a = 0; a < strokeCount; a++) {
    for (let b = a + 1; b < strokeCount; b++) {
      let bestDist = Infinity;
      let bestPt: Point2D | null = null;
      let bestT = 1;
      const lineA = polylines[a];
      const lineB = polylines[b];

      for (let i = 0; i < lineA.length; i += 3) {
        for (let j = 0; j < lineB.length; j += 3) {
          const dx = lineA[i].x - lineB[j].x;
          const dy = lineA[i].y - lineB[j].y;
          const d = Math.hypot(dx, dy);
          if (d < bestDist) {
            bestDist = d;
            bestPt = {
              x: (lineA[i].x + lineB[j].x) * 0.5,
              y: (lineA[i].y + lineB[j].y) * 0.5,
            };
            bestT = (b + j / Math.max(1, lineB.length - 1)) / strokeCount;
          }
        }
      }

      if (bestPt && bestDist <= threshold) {
        overlaps.push({
          x: bestPt.x,
          y: bestPt.y,
          r: strokeWidth * 0.52,
          triggerT: bestT,
        });
      }
    }
  }
  return overlaps;
}

/**
 * Builds the cohesive 3-color graffiti mural composition for "Notepad on Steroids"
 * mapped cleanly across normalized progress 0.03..0.98.
 */
export function buildGraffitiComposition(): GraffitiComposition {
  const width = 960;
  const height = 296;
  const rng = createRng(20261222);

  const letters: PositionedLetter[] = [];
  let letterIdx = 0;

  const row1Specs: Array<{
    char: string;
    gapBefore: number;
    scale: number;
    rotDeg: number;
    yOff: number;
    start: number;
    dur: number;
    accentBias: number;
  }> = [
    { char: 'N', gapBefore: 0, scale: 0.92, rotDeg: -5, yOff: -4, start: 0.03, dur: 0.13, accentBias: 0.36 },
    { char: 'o', gapBefore: -3, scale: 0.85, rotDeg: 4, yOff: 2, start: 0.09, dur: 0.10, accentBias: 0.22 },
    { char: 't', gapBefore: -4, scale: 0.87, rotDeg: -4, yOff: -2, start: 0.14, dur: 0.10, accentBias: 0.30 },
    { char: 'e', gapBefore: -3, scale: 0.85, rotDeg: 3, yOff: 3, start: 0.19, dur: 0.10, accentBias: 0.24 },
    { char: 'p', gapBefore: -2, scale: 0.86, rotDeg: -3, yOff: -1, start: 0.24, dur: 0.10, accentBias: 0.32 },
    { char: 'a', gapBefore: -3, scale: 0.85, rotDeg: 4, yOff: 2, start: 0.29, dur: 0.10, accentBias: 0.22 },
    { char: 'd', gapBefore: -3, scale: 0.87, rotDeg: -3, yOff: -2, start: 0.34, dur: 0.11, accentBias: 0.34 },
    { char: 'o', gapBefore: 34, scale: 0.77, rotDeg: -7, yOff: -6, start: 0.41, dur: 0.08, accentBias: 0.55 },
    { char: 'n', gapBefore: -4, scale: 0.77, rotDeg: 4, yOff: -8, start: 0.45, dur: 0.09, accentBias: 0.50 },
  ];

  const row2Specs: Array<{
    char: string;
    gapBefore: number;
    scale: number;
    rotDeg: number;
    yOff: number;
    start: number;
    dur: number;
    accentBias: number;
  }> = [
    { char: 'S', gapBefore: 0, scale: 1.22, rotDeg: -6, yOff: -4, start: 0.48, dur: 0.13, accentBias: 0.40 },
    { char: 't', gapBefore: -2, scale: 1.11, rotDeg: 4, yOff: 2, start: 0.54, dur: 0.10, accentBias: 0.24 },
    { char: 'e', gapBefore: -4, scale: 1.11, rotDeg: -3, yOff: 4, start: 0.59, dur: 0.10, accentBias: 0.34 },
    { char: 'r', gapBefore: -2, scale: 1.11, rotDeg: 5, yOff: -1, start: 0.63, dur: 0.09, accentBias: 0.26 },
    { char: 'o', gapBefore: -5, scale: 1.12, rotDeg: -4, yOff: 3, start: 0.67, dur: 0.10, accentBias: 0.36 },
    { char: 'i', gapBefore: -3, scale: 1.13, rotDeg: 5, yOff: -2, start: 0.71, dur: 0.08, accentBias: 0.42 },
    { char: 'd', gapBefore: -3, scale: 1.14, rotDeg: -4, yOff: 1, start: 0.75, dur: 0.10, accentBias: 0.28 },
    { char: 's', gapBefore: -3, scale: 1.15, rotDeg: 4, yOff: -2, start: 0.79, dur: 0.11, accentBias: 0.38 },
  ];

  const layoutRow = (specs: typeof row1Specs, baseY: number, strokeBaseWidth: number) => {
    let totalW = 0;
    for (const s of specs) {
      totalW += s.gapBefore + GLYPHS[s.char].width * s.scale;
    }

    let cursorX = (width - totalW) / 2;

    for (const s of specs) {
      const glyph = GLYPHS[s.char];
      cursorX += s.gapBefore;
      const w = glyph.width * s.scale;
      const cx = cursorX + w / 2;
      const cy = baseY + s.yOff;
      const rot = (s.rotDeg * Math.PI) / 180;
      const pivotX = glyph.width / 2;
      const pivotY = 50;
      const idx = letterIdx++;

      const polylines = glyph.strokes.map((seg) =>
        sampleStrokeSegments(seg, 24).map((p) =>
          transformPoint(p, cx, cy, s.scale, rot, pivotX, pivotY)
        )
      );

      const highlightLines = (glyph.highlights ?? []).map((seg) =>
        sampleStrokeSegments(seg, 12).map((p) =>
          transformPoint(p, cx, cy, s.scale, rot, pivotX, pivotY)
        )
      );

      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const line of polylines) {
        for (const p of line) {
          if (p.x < minX) minX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.x > maxX) maxX = p.x;
          if (p.y > maxY) maxY = p.y;
        }
      }

      const strokeWidth = strokeBaseWidth * s.scale;
      const edgeMist: PositionedLetter['edgeMist'] = [];
      const splatters: PositionedLetter['splatters'] = [];

      polylines.forEach((line, strokeIdx) => {
        const edgeCount = Math.max(46, Math.floor(line.length * 1.9));
        for (let k = 0; k < edgeCount; k++) {
          const t = rng();
          const angle = rng() * Math.PI * 2;
          const dist = strokeWidth * (0.42 + Math.pow(rng(), 1.6) * 0.56);
          const roll = rng();
          const color =
            roll < 0.62
              ? GRAFFITI_PALETTE.main
              : roll < 0.85
              ? GRAFFITI_PALETTE.accent
              : GRAFFITI_PALETTE.shadow;
          edgeMist.push({
            strokeIdx,
            t,
            dx: Math.cos(angle) * dist,
            dy: Math.sin(angle) * dist,
            r: 0.75 + rng() * 1.7,
            color,
            alpha: 0.22 + rng() * 0.4,
          });
        }

        const splatCount = Math.max(8, Math.floor(line.length * 0.34));
        for (let k = 0; k < splatCount; k++) {
          const t = rng();
          const angle = rng() * Math.PI * 2;
          const dist = strokeWidth * (0.85 + rng() * 1.1);
          splatters.push({
            strokeIdx,
            t,
            dx: Math.cos(angle) * dist,
            dy: Math.sin(angle) * dist,
            r: 1.1 + rng() * 2.1,
            color: rng() < 0.52 ? GRAFFITI_PALETTE.accent : GRAFFITI_PALETTE.main,
            alpha: 0.45 + rng() * 0.36,
          });
        }
      });

      const innerSpecks: PositionedLetter['innerSpecks'] = [];
      const pad = strokeWidth * 0.7;
      for (let k = 0; k < 54; k++) {
        const roll = rng();
        innerSpecks.push({
          x: minX - pad + rng() * (maxX - minX + pad * 2),
          y: minY - pad + rng() * (maxY - minY + pad * 2),
          r: 0.9 + rng() * 3.3,
          color:
            roll < 0.48
              ? GRAFFITI_PALETTE.accent
              : roll < 0.78
              ? GRAFFITI_PALETTE.main
              : GRAFFITI_PALETTE.shadow,
          alpha: 0.16 + rng() * 0.32,
        });
      }

      const overlaps = detectStrokeOverlaps(polylines, strokeWidth);

      const drips = (glyph.dripAnchors ?? []).map((anchor, dIdx) => {
        const pt = transformPoint(
          { x: anchor.x, y: anchor.y },
          cx,
          cy,
          s.scale,
          rot,
          pivotX,
          pivotY
        );
        return {
          x: pt.x,
          y: pt.y,
          length: anchor.len * s.scale * (0.85 + rng() * 0.3),
          radius: (2.1 + rng() * 1.2) * s.scale,
          color: dIdx % 2 === 0 ? GRAFFITI_PALETTE.main : GRAFFITI_PALETTE.accent,
          delay: s.start + s.dur * 0.72,
        };
      });

      letters.push({
        char: s.char,
        index: idx,
        x: cx,
        y: cy,
        scale: s.scale,
        rotation: rot,
        strokeWidth,
        accentBias: s.accentBias,
        startTime: s.start,
        endTime: s.start + s.dur,
        polylines,
        highlightLines,
        edgeMist,
        splatters,
        innerSpecks,
        overlaps,
        drips,
        bounds: { minX, minY, maxX, maxY },
      });

      cursorX += w;
    }
  };

  layoutRow(row1Specs, 64, 17);
  layoutRow(row2Specs, 188, 21);

  const swooshSegments: StrokeSegment[] = [
    { type: 'M', x: 186, y: 263 },
    { type: 'C', c1x: 344, c1y: 252, c2x: 614, c2y: 250, x: 770, y: 262 },
    { type: 'L', x: 744, y: 250 },
    { type: 'M', x: 770, y: 262 },
    { type: 'L', x: 740, y: 274 },
  ];
  const swooshPoints = sampleStrokeSegments(swooshSegments, 28);

  const swooshSplatters = Array.from({ length: 28 }, () => {
    const t = rng();
    const idx = Math.min(swooshPoints.length - 1, Math.floor(t * swooshPoints.length));
    const base = swooshPoints[idx];
    const angle = rng() * Math.PI * 2;
    const dist = 5 + rng() * 20;
    return {
      x: base.x + Math.cos(angle) * dist,
      y: base.y + Math.sin(angle) * dist,
      r: 1.1 + rng() * 2.4,
      color: rng() < 0.55 ? GRAFFITI_PALETTE.accent : GRAFFITI_PALETTE.main,
      t,
    };
  });

  // Subtle restrained aerosol clouds strictly within the 3-color palette
  const undercoatClouds = [
    { x: 265, y: 70, rx: 112, ry: 44, color: GRAFFITI_PALETTE.main, start: 0.02 },
    { x: 475, y: 68, rx: 132, ry: 48, color: GRAFFITI_PALETTE.shadow, start: 0.16 },
    { x: 685, y: 64, rx: 105, ry: 42, color: GRAFFITI_PALETTE.accent, start: 0.36 },
    { x: 265, y: 192, rx: 138, ry: 62, color: GRAFFITI_PALETTE.shadow, start: 0.46 },
    { x: 485, y: 190, rx: 158, ry: 66, color: GRAFFITI_PALETTE.main, start: 0.58 },
    { x: 705, y: 190, rx: 138, ry: 60, color: GRAFFITI_PALETTE.accent, start: 0.72 },
  ];

  return {
    width,
    height,
    letters,
    swooshPoints,
    swooshStart: 0.83,
    swooshEnd: 0.98,
    swooshSplatters,
    undercoatClouds,
  };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

function tracePartialPolyline(
  ctx: CanvasRenderingContext2D,
  pts: Point2D[],
  fraction: number,
  offsetX = 0,
  offsetY = 0
): Point2D | null {
  if (pts.length === 0 || fraction <= 0) return null;
  const maxIdx = (pts.length - 1) * clamp01(fraction);
  const whole = Math.floor(maxIdx);
  const rem = maxIdx - whole;

  ctx.beginPath();
  ctx.moveTo(pts[0].x + offsetX, pts[0].y + offsetY);
  for (let i = 1; i <= whole; i++) {
    ctx.lineTo(pts[i].x + offsetX, pts[i].y + offsetY);
  }

  let tipX = pts[whole].x + offsetX;
  let tipY = pts[whole].y + offsetY;
  if (whole < pts.length - 1 && rem > 0) {
    const next = pts[whole + 1];
    tipX = pts[whole].x + (next.x - pts[whole].x) * rem + offsetX;
    tipY = pts[whole].y + (next.y - pts[whole].y) * rem + offsetY;
    ctx.lineTo(tipX, tipY);
  }
  return { x: tipX, y: tipY };
}

/**
 * Renders one synchronized frame of the 3-color spray-painted graffiti slogan
 * (Electric Cyan main, Neon Lime highlights/accents, Deep Electric Indigo shadow).
 */
export function renderGraffitiFrame(
  ctx: CanvasRenderingContext2D,
  scratchCanvas: HTMLCanvasElement,
  comp: GraffitiComposition,
  progress: number
): void {
  const { width, height } = comp;
  ctx.clearRect(0, 0, width, height);

  if (progress <= 0.005) return;

  // PASS 1: Restrained Aerosol Undercoat Mist (3-color palette only)
  for (const mist of comp.undercoatClouds) {
    const localP = easeOutCubic((progress - mist.start) / 0.24);
    if (localP <= 0) continue;
    ctx.save();
    ctx.translate(mist.x, mist.y);
    ctx.scale(1, mist.ry / mist.rx);
    const r = mist.rx * (0.68 + 0.32 * localP);
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    grad.addColorStop(0, mist.color);
    grad.addColorStop(
      1,
      mist.color === GRAFFITI_PALETTE.main
        ? TRANSPARENT_MAIN
        : mist.color === GRAFFITI_PALETTE.accent
        ? TRANSPARENT_ACCENT
        : TRANSPARENT_SHADOW
    );
    ctx.globalAlpha = mist.color === GRAFFITI_PALETTE.shadow ? 0.22 * localP : 0.1 * localP;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // PASS 2: Textured Aerosol Edge Overspray & Controlled Splatters
  for (const letter of comp.letters) {
    const lp = clamp01((progress - letter.startTime) / (letter.endTime - letter.startTime));
    if (lp <= 0) continue;

    const strokeCount = letter.polylines.length;

    for (const speck of letter.edgeMist) {
      const strokeSpan = 1 / strokeCount;
      const strokeLocal = clamp01((lp - speck.strokeIdx * strokeSpan) / strokeSpan);
      if (strokeLocal < speck.t) continue;

      const line = letter.polylines[speck.strokeIdx];
      const ptIdx = Math.min(line.length - 1, Math.floor(speck.t * (line.length - 1)));
      const anchor = line[ptIdx];
      const pop = easeOutCubic((strokeLocal - speck.t) / 0.16);

      ctx.save();
      ctx.globalAlpha = speck.alpha * pop;
      ctx.fillStyle = speck.color;
      ctx.beginPath();
      ctx.arc(anchor.x + speck.dx, anchor.y + speck.dy, speck.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const splat of letter.splatters) {
      const strokeSpan = 1 / strokeCount;
      const strokeLocal = clamp01((lp - splat.strokeIdx * strokeSpan) / strokeSpan);
      if (strokeLocal < splat.t) continue;

      const line = letter.polylines[splat.strokeIdx];
      const ptIdx = Math.min(line.length - 1, Math.floor(splat.t * (line.length - 1)));
      const anchor = line[ptIdx];
      const pop = easeOutCubic((strokeLocal - splat.t) / 0.18);

      ctx.save();
      ctx.globalAlpha = splat.alpha * pop;
      ctx.fillStyle = splat.color;
      ctx.beginPath();
      ctx.arc(
        anchor.x + splat.dx,
        anchor.y + splat.dy,
        splat.r * (0.65 + 0.35 * pop),
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.restore();
    }
  }

  // PASS 3: Non-Black/Non-Grey Deep Electric Indigo 3D Shadow Extrusion & Soft Neon Rim
  for (const letter of comp.letters) {
    const lp = clamp01((progress - letter.startTime) / (letter.endTime - letter.startTime));
    if (lp <= 0) continue;

    const strokeCount = letter.polylines.length;

    // Soft offset wall shadow strictly in Deep Electric Indigo (#3E1B9B)
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = GRAFFITI_PALETTE.shadow;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = letter.strokeWidth + 14;
    letter.polylines.forEach((line, sIdx) => {
      const sp = clamp01(lp * strokeCount - sIdx);
      if (sp <= 0) return;
      tracePartialPolyline(ctx, line, sp, 10, 12);
      ctx.stroke();
    });
    ctx.restore();

    // Subtle contrasting Neon Lime outer forcefield rim
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = GRAFFITI_PALETTE.accent;
    ctx.globalAlpha = 0.24;
    ctx.lineWidth = letter.strokeWidth + 15;
    letter.polylines.forEach((line, sIdx) => {
      const sp = clamp01(lp * strokeCount - sIdx);
      if (sp <= 0) return;
      tracePartialPolyline(ctx, line, sp, -1, -1);
      ctx.stroke();
    });
    ctx.restore();

    // Bold stepped 3D block extrusion strictly in Deep Electric Indigo (#3E1B9B)
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = GRAFFITI_PALETTE.shadow;
    ctx.lineWidth = letter.strokeWidth + 9;
    for (let depth = 7.5; depth >= 2; depth -= 2.2) {
      letter.polylines.forEach((line, sIdx) => {
        const sp = clamp01(lp * strokeCount - sIdx);
        if (sp <= 0) return;
        tracePartialPolyline(ctx, line, sp, depth * 0.85, depth);
        ctx.stroke();
      });
    }
    ctx.restore();
  }

  // PASS 4: 3-Color Spray-Textured Letters (Indigo Shadow Outline + Electric Cyan Body + Neon Lime Highlights)
  const sCtx = scratchCanvas.getContext('2d');
  if (sCtx) {
    if (scratchCanvas.width !== width || scratchCanvas.height !== height) {
      scratchCanvas.width = width;
      scratchCanvas.height = height;
    }

    for (const letter of comp.letters) {
      const lp = clamp01((progress - letter.startTime) / (letter.endTime - letter.startTime));
      if (lp <= 0) continue;

      const strokeCount = letter.polylines.length;
      const { minX, minY, maxX, maxY } = letter.bounds;
      let activeTip: Point2D | null = null;

      // Crisp contrasting Deep Electric Indigo keyline outline (no black!)
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = GRAFFITI_PALETTE.shadow;
      ctx.lineWidth = letter.strokeWidth + 8.5;
      letter.polylines.forEach((line, sIdx) => {
        const sp = clamp01(lp * strokeCount - sIdx);
        if (sp <= 0) return;
        const tip = tracePartialPolyline(ctx, line, sp, 0, 0);
        ctx.stroke();
        if (sp > 0 && sp < 1 && tip) {
          activeTip = tip;
        }
      });
      ctx.restore();

      // Build spray-painted body on scratch canvas (Electric Cyan main + Neon Lime & Indigo depth)
      sCtx.clearRect(0, 0, width, height);
      sCtx.save();
      sCtx.lineCap = 'round';
      sCtx.lineJoin = 'round';

      const fillGrad = sCtx.createLinearGradient(minX - 6, minY - 12, maxX + 8, maxY + 14);
      fillGrad.addColorStop(0, GRAFFITI_PALETTE.accent);
      fillGrad.addColorStop(letter.accentBias, GRAFFITI_PALETTE.main);
      fillGrad.addColorStop(0.84, GRAFFITI_PALETTE.main);
      fillGrad.addColorStop(1, GRAFFITI_PALETTE.shadow);

      // Feathered translucent aerosol outer spray pass
      sCtx.strokeStyle = fillGrad;
      sCtx.globalAlpha = 0.65;
      sCtx.lineWidth = letter.strokeWidth + 2.4;
      letter.polylines.forEach((line, sIdx) => {
        const sp = clamp01(lp * strokeCount - sIdx);
        if (sp <= 0) return;
        tracePartialPolyline(sCtx, line, sp, 0, 0);
        sCtx.stroke();
      });

      // Rich core spray pass
      sCtx.globalAlpha = 0.98;
      sCtx.lineWidth = letter.strokeWidth - 0.8;
      letter.polylines.forEach((line, sIdx) => {
        const sp = clamp01(lp * strokeCount - sIdx);
        if (sp <= 0) return;
        tracePartialPolyline(sCtx, line, sp, 0, 0);
        sCtx.stroke();
      });

      // Clip inside painted strokes for controlled color blending & aerosol stipple texture
      sCtx.globalCompositeOperation = 'source-atop';

      // Neon Lime accent mist hit along upper-left bevel
      const accentHit = sCtx.createRadialGradient(
        minX + (maxX - minX) * 0.25,
        minY + (maxY - minY) * 0.22,
        2,
        minX + (maxX - minX) * 0.25,
        minY + (maxY - minY) * 0.22,
        Math.max(maxX - minX, maxY - minY) * 0.65
      );
      accentHit.addColorStop(0, GRAFFITI_PALETTE.accent);
      accentHit.addColorStop(0.6, TRANSPARENT_ACCENT);
      sCtx.globalAlpha = 0.36;
      sCtx.fillStyle = accentHit;
      sCtx.fillRect(minX - 30, minY - 30, maxX - minX + 60, maxY - minY + 60);

      // Deeper Deep Electric Indigo buildup where strokes overlap (no black/grey!)
      for (const ov of letter.overlaps) {
        if (lp < ov.triggerT) continue;
        const ovPop = easeOutCubic((lp - ov.triggerT) / 0.14);
        const ovGrad = sCtx.createRadialGradient(ov.x, ov.y, 1, ov.x, ov.y, ov.r);
        ovGrad.addColorStop(0, GRAFFITI_PALETTE.shadow);
        ovGrad.addColorStop(0.65, 'rgba(62, 27, 155, 0.35)');
        ovGrad.addColorStop(1, TRANSPARENT_SHADOW);
        sCtx.globalAlpha = 0.45 * ovPop;
        sCtx.fillStyle = ovGrad;
        sCtx.beginPath();
        sCtx.arc(ov.x, ov.y, ov.r, 0, Math.PI * 2);
        sCtx.fill();
      }

      // Interior spray-paint density stipple flecks
      for (const fleck of letter.innerSpecks) {
        sCtx.globalAlpha = fleck.alpha;
        sCtx.fillStyle = fleck.color;
        sCtx.beginPath();
        sCtx.arc(fleck.x, fleck.y, fleck.r, 0, Math.PI * 2);
        sCtx.fill();
      }
      sCtx.restore();

      ctx.drawImage(scratchCanvas, 0, 0);

      // Crisp Neon Lime street-art highlight kicks
      const hiP = easeOutCubic(
        (progress - (letter.startTime + (letter.endTime - letter.startTime) * 0.55)) / 0.12
      );
      if (hiP > 0 && letter.highlightLines.length > 0) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = GRAFFITI_PALETTE.accent;
        ctx.globalAlpha = 0.94 * hiP;
        ctx.lineWidth = Math.max(2.6, letter.strokeWidth * 0.22);
        for (const hLine of letter.highlightLines) {
          tracePartialPolyline(ctx, hLine, hiP, 0, 0);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Gravity-pulled paint drips outlined in Deep Electric Indigo with Neon Lime shine dot
      for (const drip of letter.drips) {
        const dp = easeOutCubic((progress - drip.delay) / 0.15);
        if (dp <= 0) continue;
        const curLen = drip.length * dp;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = GRAFFITI_PALETTE.shadow;
        ctx.lineWidth = drip.radius * 2 + 2.2;
        ctx.beginPath();
        ctx.moveTo(drip.x, drip.y - 2);
        ctx.lineTo(drip.x, drip.y + curLen);
        ctx.stroke();

        ctx.strokeStyle = drip.color;
        ctx.lineWidth = drip.radius * 1.65;
        ctx.beginPath();
        ctx.moveTo(drip.x, drip.y - 2);
        ctx.lineTo(drip.x, drip.y + curLen);
        ctx.stroke();

        ctx.fillStyle = drip.color;
        ctx.beginPath();
        ctx.arc(drip.x, drip.y + curLen, drip.radius * 1.1, 0, Math.PI * 2);
        ctx.fill();

        // Neon highlight glint dot on wet paint bead
        ctx.fillStyle = GRAFFITI_PALETTE.accent;
        ctx.beginPath();
        ctx.arc(
          drip.x - drip.radius * 0.3,
          drip.y + curLen - drip.radius * 0.28,
          drip.radius * 0.36,
          0,
          Math.PI * 2
        );
        ctx.fill();
        ctx.restore();
      }

      // Live colored spray-can mist plume at active nozzle tip
      if (activeTip && progress < 0.99) {
        const tip = activeTip as Point2D;
        ctx.save();
        const plumeGrad = ctx.createRadialGradient(tip.x, tip.y, 1, tip.x, tip.y, 26);
        plumeGrad.addColorStop(0, GRAFFITI_PALETTE.accent);
        plumeGrad.addColorStop(0.45, GRAFFITI_PALETTE.main);
        plumeGrad.addColorStop(1, TRANSPARENT_MAIN);
        ctx.globalAlpha = 0.48;
        ctx.fillStyle = plumeGrad;
        ctx.beginPath();
        ctx.arc(tip.x, tip.y, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // PASS 5: Cohesive 3-Color Street-Art Underline Arrow Swoosh
  const swP = easeOutCubic((progress - comp.swooshStart) / (comp.swooshEnd - comp.swooshStart));
  if (swP > 0) {
    for (const sp of comp.swooshSplatters) {
      if (swP < sp.t) continue;
      ctx.save();
      ctx.globalAlpha = 0.68 * easeOutCubic((swP - sp.t) / 0.2);
      ctx.fillStyle = sp.color;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Deep Electric Indigo shadow outline
    ctx.strokeStyle = GRAFFITI_PALETTE.shadow;
    ctx.lineWidth = 12.5;
    tracePartialPolyline(ctx, comp.swooshPoints, swP, 2, 3);
    ctx.stroke();

    // Electric Cyan -> Neon Lime contrasting swoosh stroke
    const swGrad = ctx.createLinearGradient(186, 260, 770, 264);
    swGrad.addColorStop(0, GRAFFITI_PALETTE.main);
    swGrad.addColorStop(0.62, GRAFFITI_PALETTE.main);
    swGrad.addColorStop(1, GRAFFITI_PALETTE.accent);

    ctx.strokeStyle = swGrad;
    ctx.lineWidth = 7;
    tracePartialPolyline(ctx, comp.swooshPoints, swP, 0, 0);
    ctx.stroke();

    // Crisp Neon Lime top highlight slash
    ctx.strokeStyle = GRAFFITI_PALETTE.accent;
    ctx.lineWidth = 2.1;
    tracePartialPolyline(ctx, comp.swooshPoints, swP, 0, -1.8);
    ctx.stroke();
    ctx.restore();
  }
}
