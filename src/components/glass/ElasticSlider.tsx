import { AnimatePresence, motion } from 'framer-motion';
import { type ChangeEvent, useEffect, useState } from 'react';
import { DropletBurst, SPRING_BOUNCE, triggerHaptic, useLiquidEffects } from './glassMotion';

export interface ElasticSliderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  label?: string;
  formatValue: (val: number) => string;
  onChange: (val: number) => void;
  ariaLabel?: string;
  className?: string;
  id?: string;
}

export function ElasticSlider({
  value,
  min,
  max,
  step = 1,
  label,
  formatValue,
  onChange,
  ariaLabel,
  className = '',
  id,
}: ElasticSliderProps) {
  const { fullEffects, reducedMotion } = useLiquidEffects();
  const [dragging, setDragging] = useState(false);
  const [hitMaxBurst, setHitMaxBurst] = useState(false);
  const safeMax = Math.max(min + step, max);
  const clamped = Math.min(safeMax, Math.max(min, value));
  const pct = ((clamped - min) / (safeMax - min)) * 100;
  const isMax = clamped >= safeMax;

  useEffect(() => {
    if (isMax && dragging) {
      setHitMaxBurst(true);
      triggerHaptic(10);
      const t = window.setTimeout(() => setHitMaxBurst(false), 600);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [isMax, dragging]);

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const next = Number(e.target.value);
    onChange(next);
    if (next >= safeMax) {
      triggerHaptic(10);
      setHitMaxBurst(true);
      window.setTimeout(() => setHitMaxBurst(false), 600);
    }
  };

  // Rubber stretch factor biased toward the thumb edge
  const stretchScale = dragging && !reducedMotion ? 1.03 : 1;
  const stretchOrigin = pct < 50 ? '100% 50%' : '0% 50%';

  return (
    <div className={`w-full select-none ${className}`}>
      <div className="flex items-center justify-between gap-2 mb-2">
        {label ? (
          <label htmlFor={id} className="text-xs font-bold text-slate-700 dark:text-slate-200">
            {label}
          </label>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-1.5">
          <AnimatePresence>
            {isMax && (
              <motion.span
                key="max-chip"
                initial={{ scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.6, opacity: 0 }}
                transition={SPRING_BOUNCE}
                className="px-2 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-extrabold uppercase tracking-wide shadow-sm"
              >
                Max
              </motion.span>
            )}
          </AnimatePresence>
          <span className="px-2.5 py-0.5 rounded-full bg-white/75 dark:bg-white/10 border border-white/60 dark:border-white/15 text-xs font-extrabold text-slate-900 dark:text-white tabular-nums">
            {formatValue(clamped)}
          </span>
        </div>
      </div>

      <div className="relative min-h-[44px] flex items-center">
        {/* Elastic track visual layer */}
        <motion.div
          animate={{ scaleX: stretchScale }}
          transition={SPRING_BOUNCE}
          style={{ transformOrigin: stretchOrigin }}
          className="relative w-full h-3.5 rounded-full bg-white/55 dark:bg-white/12 border border-white/60 dark:border-white/15 shadow-inner overflow-visible"
        >
          {/* Filled liquid band */}
          <div
            style={{ width: `${pct}%` }}
            className="h-full rounded-full bg-gradient-to-r from-[#7C5CFF] via-[#6366f1] to-[#2DE2A6]"
          />

          {/* Rubber bulge & thumb */}
          <motion.div
            animate={
              reducedMotion
                ? undefined
                : {
                    scale: dragging ? 1.24 : 1,
                    scaleX: dragging ? 1.12 : 1,
                  }
            }
            transition={SPRING_BOUNCE}
            style={{ left: `calc(${pct}% - 14px)` }}
            className="pointer-events-none absolute top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-white dark:bg-slate-900 border-2 border-[#7C5CFF] shadow-lg flex items-center justify-center"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-gradient-to-br from-[#7C5CFF] to-[#2DE2A6]" />
            {fullEffects && isMax && (
              <DropletBurst active={hitMaxBurst} color="#7C5CFF" />
            )}
          </motion.div>
        </motion.div>

        {/* Native accessible range input on top */}
        <input
          id={id}
          type="range"
          min={min}
          max={safeMax}
          step={step}
          value={clamped}
          aria-label={ariaLabel || label || 'Adjust value'}
          onChange={handleChange}
          onPointerDown={() => setDragging(true)}
          onPointerUp={() => setDragging(false)}
          onPointerCancel={() => setDragging(false)}
          onBlur={() => setDragging(false)}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer focus-visible:opacity-100"
        />
      </div>

      <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
        <span>{formatValue(min)}</span>
        <span>{formatValue(safeMax)}</span>
      </div>
    </div>
  );
}
