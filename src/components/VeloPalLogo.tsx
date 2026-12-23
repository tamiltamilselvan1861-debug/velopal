interface VeloPalLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'hero';
  showWordmark?: boolean;
  pulse?: boolean;
  wordmarkClassName?: string;
  className?: string;
}

const SIZE_MAP = {
  sm: { box: 'w-9 h-9 rounded-[11px] p-0.5', text: 'text-lg sm:text-xl', gap: 'gap-2.5' },
  md: { box: 'w-11 h-11 rounded-[14px] p-0.5', text: 'text-2xl', gap: 'gap-3' },
  lg: { box: 'w-16 h-16 rounded-[20px] p-1', text: 'text-3xl', gap: 'gap-3' },
  xl: { box: 'w-24 h-24 rounded-[28px] p-1', text: 'text-4xl', gap: 'gap-3.5' },
  hero: { box: 'w-28 h-28 sm:w-32 sm:h-32 rounded-[32px] p-1.5', text: 'text-5xl', gap: 'gap-4' },
};

export function VeloPalLogo({
  size = 'sm',
  showWordmark = true,
  pulse = false,
  wordmarkClassName = 'text-slate-900 dark:text-white',
  className = '',
}: VeloPalLogoProps) {
  const cfg = SIZE_MAP[size];

  return (
    <span className={`inline-flex items-center ${cfg.gap} shrink-0 ${className}`}>
      <span
        className={`${cfg.box} shrink-0 inline-flex items-center justify-center bg-white/95 dark:bg-white/92 backdrop-blur-md border border-white/80 shadow-[0_8px_24px_-6px_rgba(124,92,255,0.45),0_2px_8px_rgba(255,77,141,0.28)] overflow-hidden ${
          pulse ? 'animate-logo-pulse' : ''
        }`}
      >
        <img
          src="/velopal-logo.png"
          alt="VeloPal logo"
          draggable={false}
          className="w-full h-full object-contain rounded-[inherit] select-none"
        />
      </span>
      {showWordmark && (
        <span
          className={`${cfg.text} font-extrabold tracking-tight whitespace-nowrap font-display ${wordmarkClassName}`}
        >
          VeloPal
        </span>
      )}
    </span>
  );
}
