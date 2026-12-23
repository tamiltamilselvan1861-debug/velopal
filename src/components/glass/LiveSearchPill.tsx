import { AnimatePresence, motion } from 'framer-motion';
import { Check, Search, X } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { SPRING_BOUNCE, triggerHaptic, useLiquidEffects } from './glassMotion';

export interface LiveSearchPillProps {
  value: string;
  onChange: (value: string) => void;
  matchCount: number;
  cityLabel?: string;
  placeholder?: string;
  onSubmit?: () => void;
  onFocusExpand?: () => void;
  readOnlyTrigger?: boolean;
  className?: string;
  ariaLabel?: string;
  layoutId?: string;
}

export function LiveSearchPill({
  value,
  onChange,
  matchCount,
  cityLabel,
  placeholder = 'Search pals, activities or city…',
  onSubmit,
  onFocusExpand,
  readOnlyTrigger = false,
  className = '',
  ariaLabel = 'Search companions',
  layoutId,
}: LiveSearchPillProps) {
  const { reducedMotion } = useLiquidEffects();
  const [submitted, setSubmitted] = useState(false);
  const [shaking, setShaking] = useState(false);

  useEffect(() => {
    if (!submitted) return;
    const t = window.setTimeout(() => setSubmitted(false), 1600);
    return () => window.clearTimeout(t);
  }, [submitted]);

  useEffect(() => {
    if (!shaking) return;
    const t = window.setTimeout(() => setShaking(false), 500);
    return () => window.clearTimeout(t);
  }, [shaking]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (readOnlyTrigger && onFocusExpand) {
      onFocusExpand();
      return;
    }
    triggerHaptic(10);
    if (matchCount === 0) {
      setShaking(true);
    } else {
      setSubmitted(true);
    }
    onSubmit?.();
  };

  const showBubble = value.trim().length > 0 && !submitted && !readOnlyTrigger;
  const bubbleText =
    matchCount === 0
      ? 'No pals here yet'
      : cityLabel && cityLabel !== 'All'
        ? `${matchCount} ${matchCount === 1 ? 'pal' : 'pals'} found in ${cityLabel}`
        : `${matchCount} ${matchCount === 1 ? 'match' : 'matches'}`;

  return (
    <div className={`relative w-full ${className}`}>
      {/* Top bump chip showing live matches */}
      <AnimatePresence>
        {showBubble && (
          <motion.div
            key={matchCount === 0 ? 'zero' : 'count'}
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.85 }}
            animate={reducedMotion ? { opacity: 1 } : { opacity: 1, y: -12, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.85 }}
            transition={SPRING_BOUNCE}
            aria-live="polite"
            className={`pointer-events-none absolute -top-6 right-4 z-20 rounded-full px-3 py-1 text-[11px] font-bold shadow-md border backdrop-blur-md ${
              matchCount === 0
                ? 'bg-rose-500/90 text-white border-rose-300/60'
                : 'bg-indigo-600 text-white border-indigo-300/60'
            }`}
          >
            {bubbleText}
          </motion.div>
        )}
      </AnimatePresence>

      <motion.form
        layoutId={layoutId}
        onSubmit={handleSubmit}
        animate={
          shaking && !reducedMotion
            ? { x: [0, -7, 7, -5, 5, 0] }
            : { x: 0 }
        }
        transition={shaking ? { duration: 0.42 } : SPRING_BOUNCE}
        className={`relative flex items-center gap-2 min-h-[50px] px-4 rounded-full glass-panel border transition-colors ${
          submitted
            ? 'border-emerald-400/80 bg-emerald-500/15'
            : shaking
              ? 'border-rose-400/80 bg-rose-500/10'
              : 'border-white/60 dark:border-white/15 focus-within:border-[#7C5CFF]/70 focus-within:ring-2 focus-within:ring-[#7C5CFF]/25'
        }`}
      >
        <Search className="w-4 h-4 text-[#7C5CFF] dark:text-[#b9aaff] shrink-0" />

        {readOnlyTrigger ? (
          <button
            type="button"
            onClick={onFocusExpand}
            aria-label={ariaLabel}
            className="flex-1 text-left text-sm text-slate-600 dark:text-slate-300 py-2 cursor-pointer truncate focus-visible:outline-none"
          >
            {value || placeholder}
          </button>
        ) : (
          <input
            type="search"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            aria-label={ariaLabel}
            className="flex-1 min-w-0 bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 py-2 focus:outline-none"
          />
        )}

        {value && !readOnlyTrigger && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => onChange('')}
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        <AnimatePresence mode="wait" initial={false}>
          {submitted ? (
            <motion.span
              key="found"
              initial={{ scale: 0.7, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.7, opacity: 0 }}
              transition={SPRING_BOUNCE}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-emerald-600 text-white text-xs font-extrabold whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" />
              {matchCount} found
            </motion.span>
          ) : readOnlyTrigger ? (
            <span
              key="go"
              className="px-3 py-1.5 rounded-full bg-[#7C5CFF]/15 text-[#5b3fe0] dark:text-[#c7bcff] text-xs font-bold whitespace-nowrap"
            >
              Where to?
            </span>
          ) : null}
        </AnimatePresence>
      </motion.form>
    </div>
  );
}
