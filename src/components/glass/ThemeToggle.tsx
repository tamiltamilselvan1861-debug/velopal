import { motion } from 'framer-motion';
import { Moon, Sun } from 'lucide-react';
import { SPRING_BOUNCE, triggerHaptic, useLiquidEffects } from './glassMotion';

export interface ThemeToggleProps {
  isDark: boolean;
  onToggle: () => void;
  className?: string;
}

export function ThemeToggle({ isDark, onToggle, className = '' }: ThemeToggleProps) {
  const { reducedMotion } = useLiquidEffects();

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      onClick={() => {
        triggerHaptic(10);
        onToggle();
      }}
      className={`relative inline-flex items-center w-[76px] h-[44px] p-1 rounded-full border cursor-pointer transition-colors overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C5CFF] focus-visible:ring-offset-2 ${
        isDark
          ? 'bg-gradient-to-r from-[#141738] to-[#26215c] border-indigo-400/40 shadow-inner shadow-indigo-950/60'
          : 'bg-gradient-to-r from-amber-100 via-sky-100 to-indigo-100 border-white/80 shadow-inner shadow-amber-200/50'
      } ${className}`}
    >
      {/* Twinkling stars on dark side */}
      <motion.span
        aria-hidden="true"
        animate={{ opacity: isDark ? 1 : 0 }}
        transition={{ duration: 0.25 }}
        className="pointer-events-none absolute inset-0"
      >
        <span className="absolute left-3 top-2.5 w-1 h-1 rounded-full bg-white animate-pulse" />
        <span className="absolute left-6 bottom-3 w-1.5 h-1.5 rounded-full bg-indigo-200 animate-pulse" />
        <span className="absolute left-4 top-6 w-0.5 h-0.5 rounded-full bg-white/90" />
      </motion.span>

      {/* Warm glow on light side */}
      <motion.span
        aria-hidden="true"
        animate={{ opacity: isDark ? 0 : 1 }}
        transition={{ duration: 0.25 }}
        className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-amber-300/40 blur-md"
      />

      {/* Sliding glass puck */}
      <motion.span
        layout
        transition={reducedMotion ? { duration: 0.1 } : SPRING_BOUNCE}
        style={{
          marginLeft: isDark ? 'auto' : 0,
        }}
        className={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center shadow-lg ${
          isDark
            ? 'bg-indigo-200 text-indigo-950 shadow-indigo-400/40'
            : 'bg-white text-amber-500 shadow-amber-400/45'
        }`}
      >
        {isDark ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
      </motion.span>
    </button>
  );
}
