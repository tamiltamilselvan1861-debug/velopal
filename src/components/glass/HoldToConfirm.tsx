import { AnimatePresence, motion } from 'framer-motion';
import { Check } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { DropletBurst, SPRING_BOUNCE, triggerHaptic, useLiquidEffects } from './glassMotion';

export interface HoldToConfirmProps {
  label: string;
  holdingLabel?: string;
  successLabel: string;
  durationMs?: number;
  icon?: ReactNode;
  onConfirm: () => void | Promise<void>;
  disabled?: boolean;
  className?: string;
  keyboardAltLabel?: string;
  immediateResetMs?: number;
  testId?: string;
  ariaLabel?: string;
  size?: 'sm' | 'md' | 'lg';
}

export function HoldToConfirm({
  label,
  holdingLabel = 'Keep holding…',
  successLabel,
  durationMs = 1400,
  icon,
  onConfirm,
  disabled = false,
  className = '',
  keyboardAltLabel,
  immediateResetMs = 2000,
  testId,
  ariaLabel,
  size = 'md',
}: HoldToConfirmProps) {
  const { fullEffects, reducedMotion } = useLiquidEffects();
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0);
  const [confirmed, setConfirmed] = useState(false);

  const rafRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const firedRef = useRef(false);
  const hapticStepRef = useRef(0);
  const resetTimerRef = useRef<number | null>(null);

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const triggerConfirm = useCallback(() => {
    if (firedRef.current || disabled) return;
    firedRef.current = true;
    stopLoop();
    setHolding(false);
    setProgress(100);
    setConfirmed(true);
    triggerHaptic([16, 30, 16]);
    // Fire immediately with zero extra delay (critical for SOS!)
    void onConfirm();
    if (resetTimerRef.current) window.clearTimeout(resetTimerRef.current);
    if (immediateResetMs > 0) {
      resetTimerRef.current = window.setTimeout(() => {
        setConfirmed(false);
        setProgress(0);
        firedRef.current = false;
      }, immediateResetMs);
    }
  }, [disabled, immediateResetMs, onConfirm, stopLoop]);

  const startHold = useCallback(() => {
    if (disabled || confirmed || firedRef.current) return;
    stopLoop();
    setHolding(true);
    hapticStepRef.current = 0;
    startTimeRef.current = performance.now();
    triggerHaptic(8);

    const tick = (now: number) => {
      const elapsed = now - startTimeRef.current;
      const pct = Math.min(100, (elapsed / Math.max(200, durationMs)) * 100);
      setProgress(pct);

      const step = Math.floor(pct / 25);
      if (step > hapticStepRef.current && step < 4) {
        hapticStepRef.current = step;
        triggerHaptic(6);
      }

      if (pct >= 100) {
        triggerConfirm();
        return;
      }
      rafRef.current = window.requestAnimationFrame(tick);
    };
    rafRef.current = window.requestAnimationFrame(tick);
  }, [confirmed, disabled, durationMs, stopLoop, triggerConfirm]);

  const cancelHold = useCallback(() => {
    if (firedRef.current) return;
    stopLoop();
    setHolding(false);
    setProgress(0);
  }, [stopLoop]);

  useEffect(() => {
    return () => {
      stopLoop();
      if (resetTimerRef.current) window.clearTimeout(resetTimerRef.current);
    };
  }, [stopLoop]);

  const sizeClass =
    size === 'sm'
      ? 'min-h-[44px] px-4 py-2 text-xs'
      : size === 'lg'
        ? 'min-h-[54px] px-6 py-3.5 text-base'
        : 'min-h-[48px] px-5 py-2.5 text-sm';

  return (
    <div className={`relative w-full ${className}`}>
      <motion.button
        type="button"
        data-testid={testId}
        disabled={disabled}
        aria-label={ariaLabel || `${label} (press and hold)`}
        aria-pressed={holding || confirmed}
        onPointerDown={(e) => {
          if (e.button !== 0 && e.pointerType === 'mouse') return;
          startHold();
        }}
        onPointerUp={cancelHold}
        onPointerLeave={cancelHold}
        onPointerCancel={cancelHold}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            if (!e.repeat) startHold();
          }
        }}
        onKeyUp={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            cancelHold();
          }
        }}
        animate={
          reducedMotion
            ? undefined
            : {
                scale: confirmed ? 1 : holding ? 1.025 : 1,
              }
        }
        transition={SPRING_BOUNCE}
        className={`relative w-full overflow-hidden rounded-full border font-extrabold select-none touch-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed ${sizeClass} ${
          confirmed
            ? 'border-rose-500 text-white shadow-lg shadow-rose-500/30'
            : 'border-rose-400/50 bg-rose-500/15 dark:bg-rose-500/20 backdrop-blur-md text-rose-800 dark:text-rose-100'
        }`}
      >
        {/* Liquid shape fill layer ONLY — gooey filter never touches text */}
        <span
          aria-hidden="true"
          style={fullEffects ? { filter: 'url(#vp-gooey)' } : undefined}
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-full"
        >
          <span
            style={{
              width: `${confirmed ? 100 : progress}%`,
              transition: holding ? 'none' : 'width 320ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            className="absolute inset-y-0 left-0 bg-gradient-to-r from-rose-600 via-red-500 to-rose-500 rounded-full"
          />
          {fullEffects && holding && progress > 2 && progress < 98 && (
            <span
              style={{
                left: `calc(${progress}% - 14px)`,
              }}
              className="absolute top-1/2 -translate-y-1/2 w-8 h-[135%] rounded-full bg-red-500"
            />
          )}
        </span>

        {/* Crisp foreground text & icons */}
        <span className="relative z-10 flex items-center justify-center gap-2">
          <AnimatePresence mode="wait" initial={false}>
            {confirmed ? (
              <motion.span
                key="done"
                initial={{ scale: 0.7, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={SPRING_BOUNCE}
                className="inline-flex items-center gap-2 text-white"
              >
                <Check className="w-4 h-4 shrink-0" />
                <span>{successLabel}</span>
              </motion.span>
            ) : (
              <motion.span
                key="idle"
                initial={false}
                animate={{ opacity: 1 }}
                className={`inline-flex items-center gap-2 ${
                  progress > 45 ? 'text-white' : 'text-rose-800 dark:text-rose-100'
                } transition-colors duration-150`}
              >
                {icon}
                <span>{holding ? holdingLabel : label}</span>
                {(holding || progress > 0) && (
                  <span className="tabular-nums font-mono text-xs px-1.5 py-0.5 rounded-full bg-black/15 text-white">
                    {Math.round(progress)}%
                  </span>
                )}
              </motion.span>
            )}
          </AnimatePresence>
        </span>
      </motion.button>

      {/* Non-gesture keyboard/screen-reader alternative */}
      {keyboardAltLabel && !disabled && !confirmed && (
        <button
          type="button"
          onClick={triggerConfirm}
          className="sr-only focus:not-sr-only focus:mt-2 focus:inline-flex focus:min-h-[44px] focus:items-center focus:px-4 focus:rounded-full focus:bg-rose-600 focus:text-white focus:text-xs focus:font-bold"
        >
          {keyboardAltLabel}
        </button>
      )}

      <DropletBurst active={confirmed} color="#f43f5e" />
    </div>
  );
}
