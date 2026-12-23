import { useEffect, useState } from 'react';
import { VeloPalLogo } from './VeloPalLogo';

interface SplashScreenProps {
  onFinish: () => void;
}

export function SplashScreen({ onFinish }: SplashScreenProps) {
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const holdMs = prefersReduced ? 450 : 1950;
    const fadeMs = prefersReduced ? 120 : 400;

    const t1 = window.setTimeout(() => setFading(true), holdMs);
    const t2 = window.setTimeout(() => onFinish(), holdMs + fadeMs);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [onFinish]);

  return (
    <div
      role="status"
      aria-label="Loading VeloPal"
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden select-none transition-opacity duration-400 ease-out ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        background:
          'linear-gradient(135deg, #21114a 0%, #7c5cff 30%, #ff4d8d 60%, #ff8a3d 84%, #2de2a6 100%)',
      }}
    >
      {/* Floating blurred blobs */}
      <div
        aria-hidden="true"
        className="animate-blob-a absolute -top-24 -left-20 w-[56vw] h-[56vw] max-w-[520px] max-h-[520px] rounded-full bg-[#7C5CFF]/65 blur-[90px]"
      />
      <div
        aria-hidden="true"
        className="animate-blob-b absolute top-[14%] -right-24 w-[52vw] h-[52vw] max-w-[480px] max-h-[480px] rounded-full bg-[#FF4D8D]/60 blur-[90px]"
      />
      <div
        aria-hidden="true"
        className="animate-blob-c absolute -bottom-24 left-[8%] w-[52vw] h-[52vw] max-w-[480px] max-h-[480px] rounded-full bg-[#2DE2A6]/48 blur-[95px]"
      />
      <div
        aria-hidden="true"
        className="animate-blob-a absolute bottom-[8%] right-[6%] w-[44vw] h-[44vw] max-w-[420px] max-h-[420px] rounded-full bg-[#FFD93D]/45 blur-[85px]"
      />

      {/* Centered Logo + Wordmark + Tagline */}
      <div className="relative z-10 flex flex-col items-center text-center px-6">
        <div className="relative flex items-center justify-center">
          <div
            aria-hidden="true"
            className="animate-splash-glow absolute w-44 h-44 rounded-full bg-white/35 blur-2xl"
          />
          <div className="animate-splash-logo relative overflow-hidden rounded-[34px]">
            <VeloPalLogo size="hero" showWordmark={false} />
            <div
              aria-hidden="true"
              className="animate-splash-shimmer absolute inset-y-0 -left-12 w-12 bg-gradient-to-r from-transparent via-white/75 to-transparent pointer-events-none"
            />
          </div>
        </div>

        <h1 className="animate-splash-logo mt-6 text-4xl sm:text-5xl font-extrabold tracking-tight text-white font-display drop-shadow-[0_4px_18px_rgba(0,0,0,0.28)]">
          VeloPal
        </h1>
        <p className="animate-splash-tagline mt-2.5 text-base sm:text-lg font-semibold text-white/95 tracking-wide drop-shadow-[0_2px_10px_rgba(0,0,0,0.24)]">
          Good vibes. Good company.
        </p>
      </div>

      {/* Fixed Bottom-Center Attribution */}
      <div
        className="animate-attribution-in fixed left-0 right-0 bottom-0 z-10 flex items-center justify-center px-6 pt-3 pointer-events-none"
        style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}
      >
        <p
          className="text-[12.5px] tracking-[0.5px] text-white/75 drop-shadow-[0_1px_6px_rgba(0,0,0,0.42)]"
        >
          <span className="font-light">Powered by </span>
          <span className="font-semibold text-white">Velo Agency</span>
        </p>
      </div>
    </div>
  );
}
