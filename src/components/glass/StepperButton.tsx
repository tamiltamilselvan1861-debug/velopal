import { AnimatePresence, motion } from 'framer-motion';
import { Check, Minus, Plus } from 'lucide-react';
import { useState } from 'react';
import { APP_CONFIG } from '../../config/appConfig';
import { DropletBurst, SPRING_BOUNCE, triggerHaptic, useLiquidEffects } from './glassMotion';

export interface StepperButtonProps {
  companionName: string;
  hourlyRate: number;
  minHours?: number;
  maxHours?: number;
  onConfirm: (hours: number) => void | Promise<void>;
  disabled?: boolean;
  className?: string;
}

export function StepperButton({
  companionName,
  hourlyRate,
  minHours = 1,
  maxHours = 6,
  onConfirm,
  disabled = false,
  className = '',
}: StepperButtonProps) {
  const { reducedMotion } = useLiquidEffects();
  const [expanded, setExpanded] = useState(false);
  const [hours, setHours] = useState(minHours);
  const [deltaTick, setDeltaTick] = useState<{ id: number; text: string } | null>(null);
  const [sent, setSent] = useState(false);

  const subtotal = Math.round(hourlyRate * hours);
  const platformFee = Math.round(subtotal * APP_CONFIG.platformCommissionRate);
  const total = subtotal;

  const adjust = (delta: number) => {
    const next = Math.min(maxHours, Math.max(minHours, hours + delta));
    if (next === hours) return;
    setHours(next);
    triggerHaptic(8);
    setDeltaTick({ id: Date.now(), text: delta > 0 ? '+1' : '-1' });
  };

  const handleConfirm = async () => {
    if (disabled || sent) return;
    triggerHaptic([12, 20, 12]);
    setSent(true);
    await onConfirm(hours);
    window.setTimeout(() => {
      setSent(false);
      setExpanded(false);
    }, 1800);
  };

  return (
    <div className={`relative w-full ${className}`}>
      {/* Floating +1 / -1 indicator */}
      <AnimatePresence>
        {deltaTick && !reducedMotion && (
          <motion.span
            key={deltaTick.id}
            initial={{ opacity: 0, y: 0, scale: 0.7 }}
            animate={{ opacity: 1, y: -32, scale: 1.1 }}
            exit={{ opacity: 0, y: -48 }}
            transition={{ duration: 0.45 }}
            className="pointer-events-none absolute right-14 -top-2 z-30 rounded-full bg-indigo-600 text-white text-[11px] font-extrabold px-2 py-0.5 shadow-md"
          >
            {deltaTick.text}
          </motion.span>
        )}
      </AnimatePresence>

      <AnimatePresence mode="wait" initial={false}>
        {sent ? (
          <motion.div
            key="sent"
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            transition={SPRING_BOUNCE}
            className="min-h-[50px] w-full rounded-full bg-emerald-600 text-white px-5 flex items-center justify-center gap-2 text-sm font-extrabold shadow-lg"
          >
            <Check className="w-4 h-4 shrink-0" />
            <span className="truncate">Request sent to {companionName}</span>
          </motion.div>
        ) : !expanded ? (
          <motion.div
            key="collapsed"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={SPRING_BOUNCE}
            className="flex items-center gap-2 w-full"
          >
            <motion.button
              type="button"
              disabled={disabled}
              whileTap={reducedMotion ? undefined : { scale: 0.96 }}
              onClick={() => handleConfirm()}
              className="flex-1 min-h-[50px] px-5 btn-white-pill font-extrabold text-sm cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
            >
              Book {hours} hr · ₹{total.toLocaleString('en-IN')}
            </motion.button>
            <motion.button
              type="button"
              disabled={disabled}
              whileTap={reducedMotion ? undefined : { scale: 0.94 }}
              aria-label="Adjust booking hours"
              onClick={() => {
                triggerHaptic(8);
                setExpanded(true);
              }}
              className="min-w-[50px] min-h-[50px] rounded-full glass-icon-circle flex items-center justify-center text-slate-900 dark:text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
            >
              <Plus className="w-5 h-5" />
            </motion.button>
          </motion.div>
        ) : (
          <motion.div
            key="expanded"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={SPRING_BOUNCE}
            className="space-y-2 w-full"
          >
            <div className="flex items-center justify-between gap-2 min-h-[50px] p-1.5 rounded-full glass-panel-strong border border-[#7C5CFF]/40">
              <motion.button
                type="button"
                whileTap={reducedMotion ? undefined : { scale: 0.9 }}
                disabled={hours <= minHours}
                onClick={() => adjust(-1)}
                aria-label="Decrease hours"
                className="w-11 h-11 rounded-full bg-white/80 dark:bg-white/15 flex items-center justify-center text-slate-900 dark:text-white disabled:opacity-35 cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </motion.button>

              <button
                type="button"
                onClick={() => handleConfirm()}
                disabled={disabled}
                className="flex-1 text-center cursor-pointer py-1 focus-visible:outline-none"
              >
                <div className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center justify-center gap-1.5 tabular-nums">
                  <span>{hours} hr</span>
                  <span>·</span>
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.span
                      key={total}
                      initial={reducedMotion ? false : { y: -12, opacity: 0 }}
                      animate={{ y: 0, opacity: 1 }}
                      exit={reducedMotion ? undefined : { y: 12, opacity: 0 }}
                      transition={SPRING_BOUNCE}
                      className="text-[#6945f5] dark:text-[#c7bcff]"
                    >
                      ₹{total.toLocaleString('en-IN')}
                    </motion.span>
                  </AnimatePresence>
                </div>
                <div className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                  Tap to request · incl. 15% fee (₹{platformFee})
                </div>
              </button>

              <motion.button
                type="button"
                whileTap={reducedMotion ? undefined : { scale: 0.9 }}
                disabled={hours >= maxHours}
                onClick={() => adjust(1)}
                aria-label="Increase hours"
                className="w-11 h-11 rounded-full bg-indigo-600 text-white flex items-center justify-center disabled:opacity-35 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </motion.button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <DropletBurst active={sent} color="#10b981" />
    </div>
  );
}
