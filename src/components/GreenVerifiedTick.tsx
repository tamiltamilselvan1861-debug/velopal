import { useState } from 'react';
import { Check } from '@phosphor-icons/react';

interface GreenVerifiedTickProps {
  verified: boolean;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_MAP: Record<'sm' | 'md' | 'lg', { box: string; icon: number }> = {
  sm: { box: 'w-[14px] h-[14px]', icon: 9 },
  md: { box: 'w-[18px] h-[18px]', icon: 11 },
  lg: { box: 'w-[22px] h-[22px]', icon: 14 },
};

export function GreenVerifiedTick({ verified, size = 'md' }: GreenVerifiedTickProps) {
  const [showTip, setShowTip] = useState(false);

  if (!verified) return null;

  const { box, icon } = SIZE_MAP[size];

  return (
    <span className="relative inline-flex items-center shrink-0 align-middle">
      <span
        role="button"
        tabIndex={0}
        onClick={(e) => {
          e.stopPropagation();
          setShowTip((prev) => !prev);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            setShowTip((prev) => !prev);
          } else if (e.key === 'Escape') {
            setShowTip(false);
          }
        }}
        onBlur={() => setShowTip(false)}
        aria-label="ID verified by VeloPal"
        title="ID verified by VeloPal"
        className={`${box} rounded-full bg-emerald-500 text-white inline-flex items-center justify-center shadow-[0_0_10px_rgba(16,185,129,0.65)] ring-1 ring-white/80 cursor-pointer shrink-0 select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400`}
      >
        <Check size={icon} weight="bold" />
      </span>
      {showTip && (
        <span
          role="tooltip"
          className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 z-50 whitespace-nowrap px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[10px] font-bold shadow-lg border border-white/15 pointer-events-none"
        >
          ID verified by VeloPal
        </span>
      )}
    </span>
  );
}
