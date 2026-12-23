import { useReducedMotion } from 'framer-motion';
import { motion } from 'framer-motion';
import { useMemo } from 'react';
import { useVeloPal } from '../../context/VeloPalContext';
import { isLowEndDevice } from '../../utils/productionGuards';

export const SPRING_BOUNCE = { type: 'spring' as const, stiffness: 420, damping: 24, mass: 0.85 };
export const SPRING_SNAPPY = { type: 'spring' as const, stiffness: 480, damping: 32, mass: 0.8 };
export const SPRING_SOFT = { type: 'spring' as const, stiffness: 300, damping: 28, mass: 1 };

export function useLiquidEffects(): {
  fullEffects: boolean;
  reducedMotion: boolean;
  lowEnd: boolean;
} {
  const { reduceEffects } = useVeloPal();
  const osReduced = Boolean(useReducedMotion());
  const lowEnd = useMemo(() => isLowEndDevice(), []);
  return {
    fullEffects: !reduceEffects && !osReduced && !lowEnd,
    reducedMotion: osReduced || reduceEffects,
    lowEnd,
  };
}

export function triggerHaptic(pattern: number | number[] = 10): void {
  if (typeof navigator === 'undefined') return;
  try {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore browsers that block vibration
  }
}

const DROPLETS = [
  { x: -24, y: -22, size: 6, delay: 0 },
  { x: 22, y: -24, size: 7, delay: 0.03 },
  { x: -30, y: 8, size: 5, delay: 0.05 },
  { x: 28, y: 10, size: 5, delay: 0.02 },
  { x: 0, y: -30, size: 6, delay: 0.04 },
];

export function DropletBurst({
  active,
  color = '#6366f1',
  className = '',
}: {
  active: boolean;
  color?: string;
  className?: string;
}) {
  const { fullEffects } = useLiquidEffects();
  if (!active || !fullEffects) return null;

  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 flex items-center justify-center overflow-visible z-20 ${className}`}
    >
      {DROPLETS.map((d, idx) => (
        <motion.span
          key={idx}
          initial={{ x: 0, y: 0, scale: 0.3, opacity: 0.95 }}
          animate={{ x: d.x, y: d.y, scale: [0.3, 1.15, 0], opacity: [0.95, 0.9, 0] }}
          transition={{ duration: 0.52, delay: d.delay, ease: [0.22, 1, 0.36, 1] }}
          style={{
            width: d.size,
            height: d.size,
            backgroundColor: color,
          }}
          className="absolute rounded-full shadow-sm"
        />
      ))}
    </span>
  );
}
