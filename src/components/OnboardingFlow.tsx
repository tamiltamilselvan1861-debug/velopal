import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Lightning, ShieldCheck, Sparkle } from '@phosphor-icons/react';
import { VeloPalLogo } from './VeloPalLogo';
import { EmptyStateDoodle } from './EmptyStateDoodle';

interface OnboardingFlowProps {
  onComplete: () => void;
  onSkip: () => void;
}

const SLIDES = [
  {
    Icon: Sparkle,
    title: 'Find your vibe',
    badge: 'Scene podalam?',
    body: 'Browse verified pals in your Tamil Nadu city for coffee, walks, movies, and events.',
    cardTint: 'glass-tint-violet',
    orbGradient: 'from-[#7C5CFF] via-[#c14fe6] to-[#FF4D8D]',
    badgeBg: 'bg-[#FFD93D] text-[#131325]',
  },
  {
    Icon: ShieldCheck,
    title: 'Safe by design',
    badge: '100% Verified',
    body: 'ID-verified partners, public places only, masked numbers in chat, and one-tap SOS anytime.',
    cardTint: 'glass-tint-mint',
    orbGradient: 'from-[#2DE2A6] via-[#4DB8FF] to-[#7C5CFF]',
    badgeBg: 'bg-[#2DE2A6] text-[#131325]',
  },
  {
    Icon: Lightning,
    title: 'Book in seconds',
    badge: 'Zero drama',
    body: 'Pick a time, choose a public spot, pay safely with UPI, and you are all set.',
    cardTint: 'glass-tint-pink',
    orbGradient: 'from-[#FF4D8D] via-[#FF8A3D] to-[#FFD93D]',
    badgeBg: 'bg-[#FF4D8D] text-white',
  },
] as const;

export function OnboardingFlow({ onComplete, onSkip }: OnboardingFlowProps) {
  const [index, setIndex] = useState(0);
  const [dragX, setDragX] = useState(0);
  const startXRef = useRef<number | null>(null);
  const isLast = index === SLIDES.length - 1;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setIndex((i) => Math.min(SLIDES.length - 1, i + 1));
      if (e.key === 'ArrowLeft') setIndex((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    startXRef.current = e.clientX;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (startXRef.current === null) return;
    setDragX(e.clientX - startXRef.current);
  };

  const handlePointerEnd = () => {
    if (startXRef.current === null) return;
    if (dragX < -55 && index < SLIDES.length - 1) setIndex((i) => i + 1);
    else if (dragX > 55 && index > 0) setIndex((i) => i - 1);
    startXRef.current = null;
    setDragX(0);
  };

  return (
    <div className="fixed inset-0 z-[90] flex flex-col justify-between p-4 sm:p-6 pb-safe overflow-hidden">
      {/* Top Bar with Skip */}
      <div className="w-full max-w-md mx-auto flex items-center justify-end min-h-[44px]">
        <button
          type="button"
          onClick={onSkip}
          className="min-h-[40px] px-4 rounded-full glass-panel text-xs sm:text-sm font-bold text-slate-800 dark:text-white cursor-pointer transition-transform active:scale-95"
        >
          Skip
        </button>
      </div>

      {/* Large Official Logo at Top */}
      <div className="w-full max-w-md mx-auto flex flex-col items-center pt-1 pb-3">
        <VeloPalLogo size="lg" showWordmark />
      </div>

      {/* Swipeable Colored Glass Card Deck */}
      <div
        className="w-full max-w-md mx-auto my-auto overflow-hidden touch-pan-y select-none"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
      >
        <div
          className="flex transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform"
          style={{
            transform: `translate3d(calc(-${index * 100}% + ${dragX}px), 0, 0)`,
          }}
        >
          {SLIDES.map((slide, idx) => {
            const Icon = slide.Icon;
            return (
              <div key={slide.title} className="w-full shrink-0 px-1.5">
                <div
                  aria-hidden={idx !== index}
                  className={`relative ${slide.cardTint} rounded-[32px] p-7 sm:p-9 text-center flex flex-col items-center justify-center min-h-[340px] sm:min-h-[380px] space-y-5 overflow-hidden`}
                >
                  <EmptyStateDoodle className="w-56 h-32 absolute top-2 left-1/2 -translate-x-1/2 opacity-85" />

                  <span
                    className={`relative z-10 sticker-tilt-l px-3.5 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wider shadow-md border border-white/60 ${slide.badgeBg}`}
                  >
                    {slide.badge}
                  </span>

                  <div
                    className={`relative z-10 w-24 h-24 rounded-[28px] bg-gradient-to-br ${slide.orbGradient} flex items-center justify-center shadow-2xl shadow-[#7C5CFF]/35 border-2 border-white/65`}
                  >
                    <Icon className="w-12 h-12 text-white" weight="duotone" />
                  </div>

                  <div className="relative z-10 space-y-2.5 max-w-xs">
                    <h2 className="text-3xl font-extrabold tracking-tight text-slate-950 dark:text-white font-display leading-tight">
                      {slide.title}
                    </h2>
                    <p className="text-sm sm:text-base text-slate-700 dark:text-slate-200 leading-relaxed font-medium">
                      {slide.body}
                    </p>
                  </div>

                  <span className="relative z-10 glass-dark-note inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold text-white">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#34e8ad]" weight="fill" />
                    18+ · Strictly platonic · Public spots
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom Controls */}
      <div className="w-full max-w-md mx-auto space-y-4 pb-2">
        <div className="flex items-center justify-center gap-2" role="tablist" aria-label="Onboarding steps">
          {SLIDES.map((slide, idx) => {
            const active = idx === index;
            return (
              <button
                key={slide.title}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={`Slide ${idx + 1}: ${slide.title}`}
                onClick={() => setIndex(idx)}
                className="h-10 px-1 flex items-center justify-center cursor-pointer"
              >
                <span
                  className={`block h-2.5 w-7 rounded-full origin-center transition-transform duration-300 ${
                    active
                      ? 'bg-gradient-to-r from-[#FFD93D] via-[#FF4D8D] to-[#7C5CFF] scale-x-100 opacity-100'
                      : 'bg-slate-400/50 dark:bg-white/25 scale-x-[0.35] opacity-70'
                  }`}
                />
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => {
            if (isLast) onComplete();
            else setIndex((i) => Math.min(SLIDES.length - 1, i + 1));
          }}
          className="btn-gradient-primary w-full min-h-[54px] px-6 text-base font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          {isLast ? 'Get Started' : 'Next'}
          <ArrowRight className="w-5 h-5" weight="bold" />
        </button>
      </div>
    </div>
  );
}
