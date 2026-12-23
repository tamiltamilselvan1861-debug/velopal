import { AnimatePresence, motion, useMotionValue, useTransform } from 'framer-motion';
import { ArrowRight, Check } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DropletBurst, SPRING_BOUNCE, triggerHaptic, useLiquidEffects } from './glassMotion';

export interface SlideToConfirmProps {
  label: string;
  releaseLabel?: string;
  successLabel: string;
  onConfirm: () => void | Promise<void>;
  disabled?: boolean;
  className?: string;
  keyboardAltLabel?: string;
  testId?: string;
  ariaLabel?: string;
}

const PUCK_SIZE = 48;
const TRACK_PAD = 4;

export function SlideToConfirm({
  label,
  releaseLabel = 'Release to confirm',
  successLabel,
  onConfirm,
  disabled = false,
  className = '',
  keyboardAltLabel,
  testId,
  ariaLabel,
}: SlideToConfirmProps) {
  const { fullEffects, reducedMotion } = useLiquidEffects();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [maxDrag, setMaxDrag] = useState(220);
  const [nearEnd, setNearEnd] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const firedRef = useRef(false);

  const x = useMotionValue(0);
  const trailWidth = useTransform(x, (val) => Math.max(PUCK_SIZE, val + PUCK_SIZE));
  const bulgeX = useTransform(x, (val) => val + PUCK_SIZE - 12);
  const labelOpacity = useTransform(x, [0, maxDrag * 0.45], [1, 0]);
  const releaseOpacity = useTransform(x, [maxDrag * 0.65, maxDrag * 0.9], [0, 1]);
  const puckScale = useTransform(x, [0, maxDrag * 0.85, maxDrag], [1, 1.06, 1.12]);

  useEffect(() => {
    const measure = () => {
      if (!trackRef.current) return;
      const w = trackRef.current.clientWidth;
      setMaxDrag(Math.max(80, w - PUCK_SIZE - TRACK_PAD * 2));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const completeSlide = useCallback(() => {
    if (firedRef.current || disabled) return;
    firedRef.current = true;
    setConfirmed(true);
    setNearEnd(false);
    x.set(maxDrag);
    triggerHaptic([14, 24, 14]);
    void onConfirm();
  }, [disabled, maxDrag, onConfirm, x]);

  const handleDrag = () => {
    const ratio = maxDrag > 0 ? x.get() / maxDrag : 0;
    const isNear = ratio >= 0.82;
    if (isNear !== nearEnd) {
      setNearEnd(isNear);
      if (isNear) triggerHaptic(8);
    }
  };

  const handleDragEnd = () => {
    const ratio = maxDrag > 0 ? x.get() / maxDrag : 0;
    if (ratio >= 0.9) {
      completeSlide();
    } else {
      setNearEnd(false);
      x.set(0);
    }
  };

  return (
    <div className={`relative w-full ${className}`}>
      <div
        ref={trackRef}
        data-testid={testId}
        className={`relative h-[56px] w-full rounded-full border p-1 overflow-hidden select-none touch-pan-y ${
          confirmed
            ? 'border-emerald-500/80 bg-emerald-600 shadow-lg shadow-emerald-500/30'
            : 'border-emerald-400/50 bg-emerald-500/12 dark:bg-emerald-500/18 backdrop-blur-md'
        } ${disabled ? 'opacity-50 pointer-events-none' : ''}`}
      >
        {/* Liquid shape trail layer ONLY — gooey filter never touches text */}
        <span
          aria-hidden="true"
          style={fullEffects ? { filter: 'url(#vp-gooey)' } : undefined}
          className="pointer-events-none absolute inset-1 rounded-full overflow-hidden"
        >
          <motion.span
            style={{ width: confirmed ? '100%' : trailWidth }}
            className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-400"
          />
          {fullEffects && !confirmed && (
            <motion.span
              style={{ x: bulgeX }}
              className="absolute top-1/2 -translate-y-1/2 w-6 h-[128%] rounded-full bg-teal-400/95"
            />
          )}
        </span>

        {/* Center label */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-14 text-sm font-extrabold">
          <AnimatePresence mode="wait" initial={false}>
            {confirmed ? (
              <motion.span
                key="success"
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={SPRING_BOUNCE}
                className="inline-flex items-center gap-2 text-white"
              >
                <Check className="w-4 h-4 shrink-0" />
                <span>{successLabel}</span>
              </motion.span>
            ) : (
              <span className="relative w-full h-full flex items-center justify-center">
                <motion.span
                  style={reducedMotion ? undefined : { opacity: labelOpacity }}
                  className="text-emerald-900 dark:text-emerald-100 truncate"
                >
                  {label}
                </motion.span>
                <motion.span
                  style={{ opacity: reducedMotion ? (nearEnd ? 1 : 0) : releaseOpacity }}
                  className="absolute text-white truncate"
                >
                  {releaseLabel}
                </motion.span>
              </span>
            )}
          </AnimatePresence>
        </div>

        {/* Draggable puck */}
        {!confirmed && (
          <motion.div
            role="slider"
            tabIndex={disabled ? -1 : 0}
            aria-label={ariaLabel || label}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round((x.get() / Math.max(1, maxDrag)) * 100)}
            drag={disabled ? false : 'x'}
            dragConstraints={{ left: 0, right: maxDrag }}
            dragElastic={0.04}
            dragMomentum={false}
            onDrag={handleDrag}
            onDragEnd={handleDragEnd}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                completeSlide();
              }
            }}
            style={{
              x,
              scale: reducedMotion ? 1 : puckScale,
              width: PUCK_SIZE,
              height: PUCK_SIZE,
            }}
            transition={SPRING_BOUNCE}
            className="relative z-10 flex items-center justify-center rounded-full bg-white text-emerald-700 shadow-lg cursor-grab active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <ArrowRight className={`w-5 h-5 transition-transform ${nearEnd ? 'translate-x-0.5' : ''}`} />
          </motion.div>
        )}
      </div>

      {/* Non-gesture keyboard/accessibility alternative */}
      {!confirmed && !disabled && (
        <button
          type="button"
          onClick={completeSlide}
          className="sr-only focus:not-sr-only focus:mt-2 focus:inline-flex focus:min-h-[44px] focus:items-center focus:px-4 focus:rounded-full focus:bg-emerald-600 focus:text-white focus:text-xs focus:font-bold"
        >
          {keyboardAltLabel || label}
        </button>
      )}

      <DropletBurst active={confirmed} color="#10b981" />
    </div>
  );
}
