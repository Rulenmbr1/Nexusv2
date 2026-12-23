import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { NeXusLogoConstructor } from './NeXusLogoConstructor';

interface SplashScreenProps {
  onComplete: () => void;
}

// Synchronized slower logo construction alongside the 10s supplied graffiti slogan video
const LOGO_CONSTRUCTION_MS = 4600;
const FALLBACK_MAX_DURATION_MS = 10800;
const FADE_OUT_MS = 650;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

/**
 * Synchronized NeXus launch splash screen combining:
 * 1. Fluid center-out illuminated vector construction of the exact official NeXus logo
 * 2. The official supplied spray-paint slogan video (/assets/aistudio/idKF9_af4c7127.mp4)
 *
 * Uses a pure black backdrop so the spray-paint video merges seamlessly into the stage.
 * Click anywhere (or press Escape/Enter/Space) to enter NeXus immediately.
 */
export const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete }) => {
  const [reducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const [progress, setProgress] = useState<number>(reducedMotion ? 1 : 0);
  const [muted, setMuted] = useState<boolean>(true);
  const [exiting, setExiting] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const completedRef = useRef(false);
  const exitTimerRef = useRef<number | null>(null);
  const videoSrc = `${import.meta.env.BASE_URL}assets/aistudio/idKF9_af4c7127.mp4`;

  const finishImmediately = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    onComplete();
  }, [onComplete]);

  const triggerExit = useCallback(
    (fadeMs = FADE_OUT_MS) => {
      if (completedRef.current) return;
      setExiting(true);
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
      }
      exitTimerRef.current = window.setTimeout(finishImmediately, fadeMs);
    },
    [finishImmediately]
  );

  const handleSkip = useCallback(() => {
    triggerExit(220);
  }, [triggerExit]);

  useEffect(() => {
    if (reducedMotion) {
      const exitT = window.setTimeout(() => triggerExit(350), 900);
      return () => {
        window.clearTimeout(exitT);
        if (exitTimerRef.current !== null) window.clearTimeout(exitTimerRef.current);
      };
    }

    let rafId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      if (completedRef.current) return;
      const vid = videoRef.current;
      // Lock logo progress to the video playback clock when playing, falling back to performance.now()
      const elapsedMs =
        vid && vid.currentTime > 0 ? vid.currentTime * 1000 : now - startTime;
      const nextProgress = clamp01(elapsedMs / LOGO_CONSTRUCTION_MS);
      setProgress(nextProgress);

      if (nextProgress < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);

    // Safety fallback in case the video codec cannot play in a headless/restricted environment
    const fallbackTimer = window.setTimeout(() => {
      triggerExit(FADE_OUT_MS);
    }, FALLBACK_MAX_DURATION_MS);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        handleSkip();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(fallbackTimer);
      if (exitTimerRef.current !== null) window.clearTimeout(exitTimerRef.current);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [handleSkip, reducedMotion, triggerExit]);

  const handleToggleMute = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const nextMuted = !muted;
    setMuted(nextMuted);
    if (videoRef.current) {
      videoRef.current.muted = nextMuted;
      if (!nextMuted && videoRef.current.paused) {
        void videoRef.current.play().catch(() => {});
      }
    }
  };

  const wordmarkReveal = reducedMotion ? 1 : easeOutCubic((progress - 0.56) / 0.24);

  return (
    <div
      role="status"
      aria-label="Opening NeXus — Notepad on Steroids"
      onClick={handleSkip}
      className={`fixed inset-0 z-[200] flex flex-col items-center justify-center bg-black text-white select-none cursor-pointer px-4 sm:px-6 transition-opacity duration-[650ms] ease-out ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Centered Composition: Prominent Official NeXus Logo + Wordmark + Official Slogan Video */}
      <div className="relative z-10 flex flex-col items-center justify-center w-full max-w-3xl">
        {/* 1. Primary Anchor: Fluid Center-Out Official NeXus Logo Construction */}
        <NeXusLogoConstructor progress={progress} reducedMotion={reducedMotion} />

        {/* 2. Official Brand Wordmark Settling In Sync With Logo */}
        <div
          className="mt-3 sm:mt-4 text-center"
          style={{
            opacity: wordmarkReveal,
            transform: `translateY(${((1 - wordmarkReveal) * 8).toFixed(1)}px)`,
          }}
        >
          <span className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
            NeXus
          </span>
        </div>

        {/* 3. Supplied Graffiti Slogan Video (blended seamlessly onto pitch-black canvas) */}
        <div className="mt-3 sm:mt-4 w-full max-w-[340px] sm:max-w-[540px] md:max-w-[640px] overflow-hidden rounded-2xl bg-black">
          <video
            ref={videoRef}
            src={videoSrc}
            autoPlay={!reducedMotion}
            muted={muted}
            playsInline
            preload="auto"
            onEnded={() => triggerExit(FADE_OUT_MS)}
            onError={() => triggerExit(FADE_OUT_MS)}
            aria-label="Notepad on Steroids"
            className="block w-full h-auto aspect-video object-contain bg-black"
          />
          <span className="sr-only">Notepad on Steroids</span>
        </div>
      </div>

      {/* Subtle Unobtrusive Audio Toggle (does not skip splash when clicked) */}
      {!reducedMotion && (
        <button
          type="button"
          onClick={handleToggleMute}
          aria-label={muted ? 'Unmute splash video' : 'Mute splash video'}
          title={muted ? 'Unmute video audio' : 'Mute video audio'}
          className="fixed bottom-5 right-5 z-20 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-medium text-white/85 backdrop-blur-sm transition-colors min-h-[40px]"
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          <span>{muted ? 'Sound Off' : 'Sound On'}</span>
        </button>
      )}
    </div>
  );
};
