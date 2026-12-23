import React, { useEffect, useMemo, useRef } from 'react';
import { buildGraffitiComposition, renderGraffitiFrame } from '../lib/graffitiArt';

interface GraffitiSloganCanvasProps {
  /** Shared splash master animation progress (0 = invisible, 1 = finished full-color mural) */
  progress: number;
}

/**
 * High-DPI HTML5 canvas rendering the full-color spray-painted graffiti slogan
 * "Notepad on Steroids" synchronized frame-for-frame with the NeXus logo construction.
 */
export const GraffitiSloganCanvas: React.FC<GraffitiSloganCanvasProps> = ({ progress }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scratchRef = useRef<HTMLCanvasElement | null>(null);
  const composition = useMemo(() => buildGraffitiComposition(), []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(composition.width * dpr);
    const targetH = Math.round(composition.height * dpr);

    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    if (!scratchRef.current) {
      scratchRef.current = document.createElement('canvas');
      scratchRef.current.width = composition.width;
      scratchRef.current.height = composition.height;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderGraffitiFrame(ctx, scratchRef.current, composition, progress);
    ctx.restore();
  }, [composition, progress]);

  return (
    <div className="relative w-full max-w-[330px] sm:max-w-[500px] md:max-w-[580px] mx-auto">
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="block w-full h-auto aspect-[960/296]"
      />
      <span className="sr-only">Notepad on Steroids</span>
    </div>
  );
};
