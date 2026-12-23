import { useEffect, useState } from 'react';
import { useVeloPal } from '../context/VeloPalContext';

export function LiquidBackground() {
  const { reduceEffects } = useVeloPal();
  const [scrollY, setScrollY] = useState(0);

  // Sync scroll parallax, pointer specular glint, and subtle device tilt
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const isLowEnd =
      typeof navigator !== 'undefined' &&
      typeof navigator.hardwareConcurrency === 'number' &&
      navigator.hardwareConcurrency <= 4;

    if (reduceEffects || prefersReduced || isLowEnd) {
      document.documentElement.style.setProperty('--tilt-x', '0deg');
      document.documentElement.style.setProperty('--tilt-y', '0deg');
      return;
    }

    let scrollRaf = 0;
    const onScroll = () => {
      if (scrollRaf) return;
      scrollRaf = window.requestAnimationFrame(() => {
        setScrollY(Math.min(window.scrollY || 0, 1200));
        scrollRaf = 0;
      });
    };

    let pointerRaf = 0;
    const onPointerMove = (e: PointerEvent) => {
      if (pointerRaf) return;
      const x = e.clientX;
      const y = e.clientY;
      pointerRaf = window.requestAnimationFrame(() => {
        const w = Math.max(window.innerWidth, 1);
        const h = Math.max(window.innerHeight, 1);
        document.documentElement.style.setProperty('--glint-x', `${Math.round((x / w) * 100)}%`);
        document.documentElement.style.setProperty('--glint-y', `${Math.round((y / h) * 100)}%`);
        pointerRaf = 0;
      });
    };

    let orientRaf = 0;
    const onOrientation = (e: DeviceOrientationEvent) => {
      if (orientRaf || e.gamma == null || e.beta == null) return;
      const tx = Math.max(-4, Math.min(4, e.gamma * 0.12));
      const ty = Math.max(-3, Math.min(3, (e.beta - 35) * 0.08));
      orientRaf = window.requestAnimationFrame(() => {
        document.documentElement.style.setProperty('--tilt-x', `${tx.toFixed(2)}deg`);
        document.documentElement.style.setProperty('--tilt-y', `${(-ty).toFixed(2)}deg`);
        orientRaf = 0;
      });
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('deviceorientation', onOrientation, { passive: true });

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('deviceorientation', onOrientation);
      if (scrollRaf) window.cancelAnimationFrame(scrollRaf);
      if (pointerRaf) window.cancelAnimationFrame(pointerRaf);
      if (orientRaf) window.cancelAnimationFrame(orientRaf);
    };
  }, [reduceEffects]);

  const offsetA = reduceEffects ? 0 : Math.round(scrollY * 0.055);
  const offsetB = reduceEffects ? 0 : Math.round(scrollY * -0.04);

  return (
    <>
      {/* Hidden SVG refraction & gooey filters (disabled in reduce-effects) */}
      {!reduceEffects && (
        <svg aria-hidden="true" width="0" height="0" className="absolute pointer-events-none">
          <defs>
            <filter id="liquid-glass-refract" x="-10%" y="-10%" width="120%" height="120%">
              <feTurbulence
                type="fractalNoise"
                baseFrequency="0.011 0.016"
                numOctaves="2"
                seed="7"
                result="noise"
              />
              <feDisplacementMap
                in="SourceGraphic"
                in2="noise"
                scale="5"
                xChannelSelector="R"
                yChannelSelector="G"
              />
            </filter>
            {/* Gooey filter: strictly for shape layers, never text/icons */}
            <filter id="vp-gooey" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur in="SourceGraphic" stdDeviation="7" result="blur" />
              <feColorMatrix
                in="blur"
                mode="matrix"
                values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -9"
                result="goo"
              />
              <feComposite in="SourceGraphic" in2="goo" operator="atop" />
            </filter>
          </defs>
        </svg>
      )}

      {/* Rich fluid scene: deep blue, violet, electric blue, magenta & cyan (light: sky blue, lilac, peach & white) */}
      <div
        aria-hidden="true"
        className="vp-orbs fixed inset-0 z-0 overflow-hidden pointer-events-none select-none bg-[#eef4ff] dark:bg-[#050816] transition-colors duration-300"
      >
        {/* Base atmospheric gradient */}
        <div className="absolute inset-0 bg-[radial-gradient(120%_90%_at_15%_10%,#bae6fd_0%,transparent_52%),radial-gradient(100%_80%_at_85%_18%,#e9d5ff_0%,transparent_50%),radial-gradient(100%_90%_at_75%_90%,#fed7aa_0%,transparent_52%),radial-gradient(100%_90%_at_18%_85%,#ffffff_0%,transparent_55%)] dark:bg-[radial-gradient(120%_90%_at_12%_8%,#1e3a8a_0%,transparent_55%),radial-gradient(95%_85%_at_88%_15%,#581c87_0%,transparent_52%),radial-gradient(95%_90%_at_78%_88%,#0e7490_0%,transparent_52%),radial-gradient(100%_90%_at_16%_86%,#831843_0%,transparent_50%)]" />

        {/* Deep blue / Sky blue fluid blob */}
        <div
          style={{ transform: `translate3d(0, ${offsetA}px, 0)` }}
          className="absolute -top-28 -left-24 w-[58vw] h-[58vw] min-w-[320px] min-h-[320px] max-w-[780px] max-h-[780px] will-change-transform"
        >
          <div className="animate-blob-a w-full h-full rounded-full bg-[#7dd3fc]/62 dark:bg-[#2563eb]/52 blur-[96px]" />
        </div>

        {/* Electric violet / lilac fluid blob */}
        <div
          style={{ transform: `translate3d(0, ${offsetB}px, 0)` }}
          className="absolute top-[6%] -right-24 w-[52vw] h-[52vw] min-w-[290px] min-h-[290px] max-w-[700px] max-h-[700px] will-change-transform"
        >
          <div className="animate-blob-b w-full h-full rounded-full bg-[#d8b4fe]/60 dark:bg-[#7c3aed]/54 blur-[96px]" />
        </div>

        {/* Magenta / peach wave blob */}
        <div
          style={{ transform: `translate3d(0, ${offsetB}px, 0)` }}
          className="absolute -bottom-28 left-[4%] w-[56vw] h-[56vw] min-w-[320px] min-h-[320px] max-w-[740px] max-h-[740px] will-change-transform"
        >
          <div className="animate-blob-c w-full h-full rounded-full bg-[#fdba74]/48 dark:bg-[#db2777]/42 blur-[100px]" />
        </div>

        {/* Cyan / crisp white luminous orb */}
        <div
          style={{ transform: `translate3d(0, ${offsetA}px, 0)` }}
          className="absolute bottom-[8%] right-[2%] w-[46vw] h-[46vw] min-w-[260px] min-h-[260px] max-w-[600px] max-h-[600px] will-change-transform"
        >
          <div className="animate-blob-a w-full h-full rounded-full bg-[#ffffff]/70 dark:bg-[#06b6d4]/44 blur-[94px]" />
        </div>

        {/* Electric blue core rib for glass cards to refract in the center */}
        <div className="animate-blob-b absolute top-[38%] left-[32%] w-[40vw] h-[40vw] min-w-[240px] min-h-[240px] max-w-[520px] max-h-[520px] rounded-full bg-[#93c5fd]/45 dark:bg-[#3b82f6]/40 blur-[92px]" />

        {/* Smooth sweeping fluid wave ribbons */}
        <svg
          viewBox="0 0 1440 900"
          preserveAspectRatio="none"
          className="animate-wave-drift absolute inset-0 w-[108%] -left-[4%] h-full opacity-55 dark:opacity-50"
        >
          <defs>
            <linearGradient id="vp-wave-1" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.45" />
              <stop offset="50%" stopColor="#818cf8" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#e879f9" stopOpacity="0.35" />
            </linearGradient>
            <linearGradient id="vp-wave-2" x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.38" />
              <stop offset="55%" stopColor="#3b82f6" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#f472b6" stopOpacity="0.32" />
            </linearGradient>
          </defs>
          <path
            d="M-80,260 C240,120 480,460 820,300 C1140,150 1320,380 1560,240 L1560,960 L-80,960 Z"
            fill="url(#vp-wave-1)"
          />
          <path
            d="M-80,540 C260,390 540,680 900,520 C1200,390 1360,590 1560,470 L1560,960 L-80,960 Z"
            fill="url(#vp-wave-2)"
          />
        </svg>

        {/* Moving pointer/finger specular glint */}
        <div className="glass-specular absolute inset-0 transition-opacity duration-300" />

        {/* Fine grain/noise overlay (~4% opacity) */}
        <div className="grain-overlay absolute inset-0 opacity-[0.045] dark:opacity-[0.04]" />
      </div>
    </>
  );
}
