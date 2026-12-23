import { AnimatePresence, motion } from 'framer-motion';
import { Check, Copy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { DropletBurst, SPRING_BOUNCE, triggerHaptic, useLiquidEffects } from './glassMotion';

export interface LiquidCopyProps {
  value: string;
  displayValue?: string;
  label?: string;
  ariaLabel?: string;
  className?: string;
  size?: 'sm' | 'md';
  onCopied?: (value: string) => void;
}

export function LiquidCopy({
  value,
  displayValue,
  label,
  ariaLabel,
  className = '',
  size = 'md',
  onCopied,
}: LiquidCopyProps) {
  const { fullEffects, reducedMotion } = useLiquidEffects();
  const [copied, setCopied] = useState(false);
  const [rippleKey, setRippleKey] = useState(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = async () => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        // ignore fallback failure
      }
    }

    triggerHaptic(10);
    setRippleKey((k) => k + 1);
    setCopied(true);
    onCopied?.(value);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopied(false), 2000);
  };

  const sizeClass =
    size === 'sm'
      ? 'min-h-[44px] px-3 py-2 text-xs gap-1.5'
      : 'min-h-[44px] px-4 py-2.5 text-sm gap-2';

  return (
    <div className={`relative inline-flex max-w-full ${className}`}>
      {/* Floating "Copied" bubble */}
      <AnimatePresence>
        {copied && !reducedMotion && (
          <motion.span
            key="bubble"
            aria-hidden="true"
            initial={{ opacity: 0, y: 8, scale: 0.75 }}
            animate={{ opacity: 1, y: -34, scale: 1 }}
            exit={{ opacity: 0, y: -46, scale: 0.85 }}
            transition={SPRING_BOUNCE}
            className="pointer-events-none absolute left-1/2 -translate-x-1/2 top-0 z-30 rounded-full bg-indigo-600 text-white text-[11px] font-bold px-2.5 py-1 shadow-lg whitespace-nowrap"
          >
            Copied
          </motion.span>
        )}
      </AnimatePresence>

      <motion.button
        type="button"
        onClick={handleCopy}
        whileTap={reducedMotion ? undefined : { scale: 0.96 }}
        transition={SPRING_BOUNCE}
        aria-label={ariaLabel || `Copy ${label || value}`}
        aria-live="polite"
        className={`relative inline-flex items-center justify-between max-w-full overflow-hidden rounded-full border cursor-pointer font-semibold select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 transition-colors ${sizeClass} ${
          copied
            ? 'border-indigo-500/80 text-white shadow-md shadow-indigo-500/25'
            : 'border-white/50 dark:border-white/15 bg-white/65 dark:bg-white/10 backdrop-blur-md text-slate-900 dark:text-white hover:bg-white/80 dark:hover:bg-white/15'
        }`}
      >
        {/* Shape/liquid layer only (no text inside gooey filter) */}
        <motion.span
          aria-hidden="true"
          initial={false}
          animate={{
            scale: copied ? 1 : 0,
            opacity: copied ? 1 : 0,
          }}
          transition={SPRING_BOUNCE}
          style={fullEffects ? { filter: 'url(#vp-gooey)' } : undefined}
          className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-r from-indigo-600 to-violet-600 origin-center"
        />

        {/* Ripple pulse */}
        {fullEffects && rippleKey > 0 && (
          <motion.span
            key={rippleKey}
            aria-hidden="true"
            initial={{ scale: 0, opacity: 0.5 }}
            animate={{ scale: 2.6, opacity: 0 }}
            transition={{ duration: 0.45, ease: 'easeOut' }}
            className="pointer-events-none absolute left-1/2 top-1/2 w-12 h-12 -ml-6 -mt-6 rounded-full bg-indigo-400/50"
          />
        )}

        {/* Text & icon layer (kept sharp, never filtered) */}
        <span className="relative z-10 inline-flex items-center gap-2 min-w-0">
          {label && !copied && (
            <span className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-300 shrink-0">
              {label}
            </span>
          )}
          <span className="font-mono truncate">
            {copied ? 'Copied' : displayValue || value}
          </span>
          <AnimatePresence mode="wait" initial={false}>
            {copied ? (
              <motion.span
                key="check"
                initial={{ scale: 0.4, opacity: 0, rotate: -25 }}
                animate={{ scale: 1, opacity: 1, rotate: 0 }}
                exit={{ scale: 0.4, opacity: 0 }}
                transition={SPRING_BOUNCE}
                className="shrink-0"
              >
                <Check className="w-4 h-4" />
              </motion.span>
            ) : (
              <motion.span
                key="copy"
                initial={{ scale: 0.7, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.7, opacity: 0 }}
                transition={SPRING_BOUNCE}
                className="shrink-0 text-indigo-600 dark:text-indigo-300"
              >
                <Copy className="w-4 h-4" />
              </motion.span>
            )}
          </AnimatePresence>
        </span>
      </motion.button>

      <DropletBurst active={copied} color="#6366f1" />
    </div>
  );
}
