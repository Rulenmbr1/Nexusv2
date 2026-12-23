import React from 'react';
import nexusLogoUrl from '../assets/branding/nexus-logo.png';

interface NeXusLogoConstructorProps {
  /** Shared master timeline progress from 0 (invisible) to 1 (fully assembled + pulsed) */
  progress: number;
  reducedMotion?: boolean;
}

interface CubicCurve {
  x0: number;
  y0: number;
  c1x: number;
  c1y: number;
  c2x: number;
  c2y: number;
  x1: number;
  y1: number;
}

interface BendingStrandSpec {
  id: string;
  /** Outward whipping trajectory launching directly from center (100, 100) */
  launch: CubicCurve;
  /** Exact settled geometry matching the supplied official NeXus emblem */
  target: CubicCurve;
  strokeColor: string;
  coreColor: string;
  width: number;
  startP: number;
  extendEndP: number;
  bendEndP: number;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

function easeInOutQuart(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 8 * c * c * c * c : 1 - Math.pow(-2 * c + 2, 4) / 2;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Evaluates de Casteljau subdivision so each strand visibly travels outward from its
 * origin while its Bezier control points simultaneously bend into final logo geometry.
 */
function subdivideExactCubic(c: CubicCurve, t: number): CubicCurve {
  const u = clamp01(t);
  const x01 = lerp(c.x0, c.c1x, u);
  const y01 = lerp(c.y0, c.c1y, u);
  const x12 = lerp(c.c1x, c.c2x, u);
  const y12 = lerp(c.c1y, c.c2y, u);
  const x23 = lerp(c.c2x, c.x1, u);
  const y23 = lerp(c.c2y, c.y1, u);

  const x012 = lerp(x01, x12, u);
  const y012 = lerp(y01, y12, u);
  const x123 = lerp(x12, x23, u);
  const y123 = lerp(y12, y23, u);

  return {
    x0: c.x0,
    y0: c.y0,
    c1x: x01,
    c1y: y01,
    c2x: x012,
    c2y: y012,
    x1: lerp(x012, x123, u),
    y1: lerp(y012, y123, u),
  };
}

function morphCubic(a: CubicCurve, b: CubicCurve, t: number): CubicCurve {
  return {
    x0: lerp(a.x0, b.x0, t),
    y0: lerp(a.y0, b.y0, t),
    c1x: lerp(a.c1x, b.c1x, t),
    c1y: lerp(a.c1y, b.c1y, t),
    c2x: lerp(a.c2x, b.c2x, t),
    c2y: lerp(a.c2y, b.c2y, t),
    x1: lerp(a.x1, b.x1, t),
    y1: lerp(a.y1, b.y1, t),
  };
}

function cubicToSvgPath(c: CubicCurve): string {
  return `M ${c.x0.toFixed(1)} ${c.y0.toFixed(1)} C ${c.c1x.toFixed(1)} ${c.c1y.toFixed(
    1
  )}, ${c.c2x.toFixed(1)} ${c.c2y.toFixed(1)}, ${c.x1.toFixed(1)} ${c.y1.toFixed(1)}`;
}

/**
 * 10 liquid-circuitry illuminated strands emerging from the exact center (100, 100),
 * extending outward, visibly curving & redirecting like flexible illuminated wires,
 * and locking onto the exact contours of the supplied official NeXus logo.
 */
const NEXUS_STRANDS: BendingStrandSpec[] = [
  // 1. Main diagonal upper-left ribbon arm
  {
    id: 'diag-ul',
    launch: { x0: 100, y0: 100, c1x: 78, c1y: 120, c2x: 42, c2y: 106, x1: 30, y1: 68 },
    target: { x0: 100, y0: 100, c1x: 76, c1y: 72, c2x: 52, c2y: 44, x1: 34, y1: 66 },
    strokeColor: '#C084FC',
    coreColor: '#F5D0FE',
    width: 3.4,
    startP: 0.04,
    extendEndP: 0.38,
    bendEndP: 0.68,
  },
  // 2. Main diagonal lower-right ribbon arm
  {
    id: 'diag-lr',
    launch: { x0: 100, y0: 100, c1x: 122, c1y: 80, c2x: 158, c2y: 94, x1: 170, y1: 132 },
    target: { x0: 100, y0: 100, c1x: 126, c1y: 128, c2x: 148, c2y: 156, x1: 168, y1: 128 },
    strokeColor: '#A855F7',
    coreColor: '#F5D0FE',
    width: 3.4,
    startP: 0.04,
    extendEndP: 0.38,
    bendEndP: 0.68,
  },
  // 3. Cross diagonal upper-right bar
  {
    id: 'cross-ur',
    launch: { x0: 100, y0: 100, c1x: 108, c1y: 64, c2x: 144, c2y: 78, x1: 162, y1: 50 },
    target: { x0: 100, y0: 100, c1x: 118, c1y: 82, c2x: 136, c2y: 64, x1: 156, y1: 48 },
    strokeColor: '#9333EA',
    coreColor: '#E9D5FF',
    width: 2.8,
    startP: 0.06,
    extendEndP: 0.41,
    bendEndP: 0.70,
  },
  // 4. Cross diagonal lower-left bar
  {
    id: 'cross-ll',
    launch: { x0: 100, y0: 100, c1x: 92, c1y: 136, c2x: 56, c2y: 122, x1: 38, y1: 150 },
    target: { x0: 100, y0: 100, c1x: 82, c1y: 118, c2x: 64, c2y: 136, x1: 44, y1: 152 },
    strokeColor: '#9333EA',
    coreColor: '#E9D5FF',
    width: 2.8,
    startP: 0.06,
    extendEndP: 0.41,
    bendEndP: 0.70,
  },
  // 5. Top crescent arc
  {
    id: 'arc-top',
    launch: { x0: 100, y0: 100, c1x: 60, c1y: 64, c2x: 132, c2y: 44, x1: 146, y1: 36 },
    target: { x0: 52, y0: 36, c1x: 82, c1y: 19, c2x: 118, c2y: 19, x1: 148, y1: 38 },
    strokeColor: '#D946EF',
    coreColor: '#FAE8FF',
    width: 3.1,
    startP: 0.09,
    extendEndP: 0.45,
    bendEndP: 0.74,
  },
  // 6. Bottom crescent arc
  {
    id: 'arc-bottom',
    launch: { x0: 100, y0: 100, c1x: 140, c1y: 136, c2x: 68, c2y: 156, x1: 54, y1: 164 },
    target: { x0: 148, y0: 164, c1x: 118, c1y: 181, c2x: 82, c2y: 181, x1: 52, y1: 162 },
    strokeColor: '#D946EF',
    coreColor: '#FAE8FF',
    width: 3.1,
    startP: 0.09,
    extendEndP: 0.45,
    bendEndP: 0.74,
  },
  // 7. Inner left violet halo crescent
  {
    id: 'ring-left',
    launch: { x0: 100, y0: 100, c1x: 64, c1y: 84, c2x: 46, c2y: 116, x1: 48, y1: 136 },
    target: { x0: 44, y0: 74, c1x: 31, c1y: 95, c2x: 33, c2y: 118, x1: 48, y1: 136 },
    strokeColor: '#A855F7',
    coreColor: '#FFFFFF',
    width: 2.6,
    startP: 0.13,
    extendEndP: 0.48,
    bendEndP: 0.75,
  },
  // 8. Inner right violet halo crescent
  {
    id: 'ring-right',
    launch: { x0: 100, y0: 100, c1x: 136, c1y: 116, c2x: 154, c2y: 84, x1: 152, y1: 64 },
    target: { x0: 156, y0: 126, c1x: 169, c1y: 105, c2x: 167, c2y: 82, x1: 152, y1: 64 },
    strokeColor: '#A855F7',
    coreColor: '#FFFFFF',
    width: 2.6,
    startP: 0.13,
    extendEndP: 0.48,
    bendEndP: 0.75,
  },
  // 9. Upper outer squircle rim strand
  {
    id: 'frame-top',
    launch: { x0: 100, y0: 100, c1x: 34, c1y: 52, c2x: 78, c2y: 18, x1: 182, y1: 32 },
    target: { x0: 12, y0: 54, c1x: 12, c1y: 12, c2x: 188, c2y: 12, x1: 188, y1: 54 },
    strokeColor: '#8B5CF6',
    coreColor: '#DDD6FE',
    width: 2.2,
    startP: 0.15,
    extendEndP: 0.52,
    bendEndP: 0.79,
  },
  // 10. Lower outer squircle rim strand
  {
    id: 'frame-bottom',
    launch: { x0: 100, y0: 100, c1x: 166, c1y: 148, c2x: 122, c2y: 182, x1: 18, y1: 168 },
    target: { x0: 188, y0: 146, c1x: 188, c1y: 188, c2x: 12, c2y: 188, x1: 12, y1: 146 },
    strokeColor: '#8B5CF6',
    coreColor: '#DDD6FE',
    width: 2.2,
    startP: 0.15,
    extendEndP: 0.52,
    bendEndP: 0.79,
  },
];

/**
 * Pure unified SVG constructor that aligns the center-out bending liquid-circuitry
 * strands 1:1 with the supplied official NeXus logo asset, blooming the exact official
 * emblem cleanly from the center outward and concluding with a synchronized light pulse.
 */
export const NeXusLogoConstructor: React.FC<NeXusLogoConstructorProps> = ({
  progress,
  reducedMotion = false,
}) => {
  const p = reducedMotion ? 1 : clamp01(progress);

  // Phase 1: Central luminous point ignition (0.02 -> 0.12)
  const igniteIn = easeOutCubic((p - 0.02) / 0.10);
  const igniteOut = 1 - easeOutCubic((p - 0.44) / 0.30);
  const ignitionIntensity = reducedMotion ? 0 : igniteIn * igniteOut;

  // Phase 2: Exact official logo materializes from center outward as strands lock (0.48 -> 0.80)
  const logoReveal = reducedMotion ? 1 : easeInOutQuart((p - 0.48) / 0.32);
  const maskRadius = reducedMotion ? 160 : logoReveal * 155;

  // Phase 3: Wire overlay fades smoothly once the exact official emblem locks in (0.72 -> 0.90)
  const wireOpacity = reducedMotion ? 0 : 1 - easeOutCubic((p - 0.72) / 0.18);

  // Phase 4: Synchronized luminous light pulse sweeping through the assembled official logo (0.81 -> 0.99)
  const pulseLocal = clamp01((p - 0.81) / 0.18);
  const pulseOpacity =
    !reducedMotion && pulseLocal > 0 && pulseLocal < 1
      ? Math.sin(pulseLocal * Math.PI) * 0.92
      : 0;
  const sweepOffset = -160 + pulseLocal * 380;

  const haloOpacity = reducedMotion
    ? 0.44
    : Math.min(0.66, igniteIn * 0.40 + pulseOpacity * 0.34);

  return (
    <div className="relative w-32 h-32 sm:w-40 sm:h-40 md:w-44 md:h-44 flex items-center justify-center">
      <svg
        viewBox="0 0 200 200"
        role="img"
        aria-label="NeXus official logo"
        className="w-full h-full overflow-visible"
      >
        <defs>
          <filter id="nexus-strand-glow" x="-35%" y="-35%" width="170%" height="170%">
            <feGaussianBlur stdDeviation="3.4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>

          <radialGradient id="nexus-ambient-halo" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#A855F7" stopOpacity="0.52" />
            <stop offset="48%" stopColor="#7C3AED" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#7C3AED" stopOpacity="0" />
          </radialGradient>

          <radialGradient id="nexus-ignition-grad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
            <stop offset="35%" stopColor="#E879F9" stopOpacity="0.92" />
            <stop offset="70%" stopColor="#9333EA" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#7C3AED" stopOpacity="0" />
          </radialGradient>

          {/* Center-out radial reveal mask for the official logo */}
          <mask id="nexus-logo-reveal-mask">
            <rect x="0" y="0" width="200" height="200" fill="black" />
            <circle cx="100" cy="100" r={maskRadius} fill="white" />
          </mask>

          {/* Clip path matching the official NeXus squircle silhouette */}
          <clipPath id="nexus-squircle-clip">
            <rect x="4" y="4" width="192" height="192" rx="42" />
          </clipPath>

          {/* Diagonal finishing light pulse gradient */}
          <linearGradient
            id="nexus-pulse-sweep"
            gradientUnits="userSpaceOnUse"
            x1={sweepOffset}
            y1={sweepOffset * 0.65}
            x2={sweepOffset + 96}
            y2={sweepOffset * 0.65 + 72}
          >
            <stop offset="0%" stopColor="#C084FC" stopOpacity="0" />
            <stop offset="38%" stopColor="#D8B4FE" stopOpacity="0.32" />
            <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.72" />
            <stop offset="62%" stopColor="#A855F7" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#7C3AED" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Subtle Ambient Violet Halo Behind Emblem */}
        <circle
          cx="100"
          cy="100"
          r="128"
          fill="url(#nexus-ambient-halo)"
          opacity={haloOpacity}
        />

        {/* Exact Official Supplied NeXus Logo Materializing From Center Outward */}
        {logoReveal > 0.005 && (
          <g mask="url(#nexus-logo-reveal-mask)" opacity={logoReveal}>
            <image
              href={nexusLogoUrl}
              x="0"
              y="0"
              width="200"
              height="200"
              preserveAspectRatio="xMidYMid meet"
            />
          </g>
        )}

        {/* Synchronized Luminous Light Pulse Traveling Through the Assembled Logo */}
        {pulseOpacity > 0.01 && (
          <g clipPath="url(#nexus-squircle-clip)" opacity={pulseOpacity}>
            <rect x="0" y="0" width="200" height="200" fill="url(#nexus-pulse-sweep)" />
          </g>
        )}

        {/* Fluid Center-Out Illuminated Strands Extending & Bending Into Exact Logo Geometry */}
        {wireOpacity > 0.01 && (
          <g opacity={wireOpacity} filter="url(#nexus-strand-glow)">
            {NEXUS_STRANDS.map((strand) => {
              if (p <= strand.startP) return null;

              const extendT = easeOutCubic(
                (p - strand.startP) / (strand.extendEndP - strand.startP)
              );
              const bendT = easeInOutQuart(
                (p - (strand.startP + 0.06)) / (strand.bendEndP - (strand.startP + 0.06))
              );

              const morphed = morphCubic(strand.launch, strand.target, bendT);
              const visibleCurve = subdivideExactCubic(morphed, extendT);
              const d = cubicToSvgPath(visibleCurve);
              const tipGlow = extendT < 0.98 ? 1 - Math.abs(extendT - 0.5) * 0.5 : 0;

              return (
                <g key={strand.id}>
                  <path
                    d={d}
                    fill="none"
                    stroke={strand.strokeColor}
                    strokeWidth={strand.width * 1.9}
                    strokeLinecap="round"
                    opacity={0.55}
                  />
                  <path
                    d={d}
                    fill="none"
                    stroke={strand.coreColor}
                    strokeWidth={strand.width * 0.72}
                    strokeLinecap="round"
                    opacity={0.95}
                  />
                  {tipGlow > 0.05 && (
                    <circle
                      cx={visibleCurve.x1}
                      cy={visibleCurve.y1}
                      r={2.8 + tipGlow * 1.8}
                      fill="#FFFFFF"
                      opacity={tipGlow * 0.9}
                    />
                  )}
                </g>
              );
            })}
          </g>
        )}

        {/* Subtle Luminous Center Ignition Point */}
        {ignitionIntensity > 0.01 && (
          <g opacity={ignitionIntensity}>
            <circle
              cx="100"
              cy="100"
              r={10 + igniteIn * 18}
              fill="url(#nexus-ignition-grad)"
            />
            <circle
              cx="100"
              cy="100"
              r={2.4 + igniteIn * 3.2}
              fill="#FFFFFF"
              opacity={0.96}
            />
          </g>
        )}

        {/* Refined Subtle Outer Pulse Rim Settling With Final Light Pulse */}
        {pulseOpacity > 0.01 && (
          <rect
            x={8 - pulseLocal * 10}
            y={8 - pulseLocal * 10}
            width={184 + pulseLocal * 20}
            height={184 + pulseLocal * 20}
            rx={42 + pulseLocal * 4}
            fill="none"
            stroke="#C084FC"
            strokeWidth={1.6}
            opacity={pulseOpacity * 0.52}
          />
        )}
      </svg>
    </div>
  );
};
