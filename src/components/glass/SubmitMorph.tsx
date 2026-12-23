import { AnimatePresence, motion } from 'framer-motion';
import { Check, Loader2, X } from 'lucide-react';
import { type ReactNode } from 'react';
import { DropletBurst, SPRING_BOUNCE, useLiquidEffects } from './glassMotion';

export type SubmitMorphStatus = 'idle' | 'loading' | 'success' | 'error';

export interface SubmitMorphProps {
  status: SubmitMorphStatus;
  idleLabel: string;
  loadingLabel?: string;
  successLabel: string;
  errorLabel?: string;
  icon?: ReactNode;
  onClick?: () => void;
  type?: 'button' | 'submit';
  disabled?: boolean;
  className?: string;
  variant?: 'primary' | 'emerald' | 'indigo';
  testId?: string;
  ariaLabel?: string;
}

export function SubmitMorph({
  status,
  idleLabel,
  loadingLabel,
  successLabel,
  errorLabel = 'Please try again',
  icon,
  onClick,
  type = 'button',
  disabled = false,
  className = '',
  variant = 'primary',
  testId,
  ariaLabel,
}: SubmitMorphProps) {
  const { reducedMotion } = useLiquidEffects();
  const isBusy = status === 'loading';
  const isSuccess = status === 'success';
  const isError = status === 'error';

  const bgClass = isSuccess
    ? 'bg-emerald-600 text-white border-emerald-400/60 shadow-lg shadow-emerald-500/30'
    : isError
      ? 'bg-rose-600 text-white border-rose-400/60 shadow-lg shadow-rose-500/30'
      : variant === 'emerald'
        ? 'bg-gradient-to-r from-emerald-600 to-teal-500 text-white border-emerald-300/40 shadow-lg'
        : variant === 'indigo'
          ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white border-indigo-300/40 shadow-lg'
          : 'btn-gradient';

  return (
    <div className={`relative flex justify-center w-full ${className}`}>
      <motion.button
        type={type}
        data-testid={testId}
        disabled={disabled || isBusy}
        onClick={onClick}
        aria-label={ariaLabel || (isSuccess ? successLabel : isError ? errorLabel : idleLabel)}
        aria-busy={isBusy}
        whileTap={!disabled && !isBusy && !reducedMotion ? { scale: 0.96 } : undefined}
        animate={
          reducedMotion
            ? { opacity: 1 }
            : isBusy
              ? { width: '56px', borderRadius: '9999px' }
              : isError
                ? { width: '100%', x: [0, -7, 7, -4, 4, 0] }
                : { width: '100%', x: 0 }
        }
        transition={isError ? { duration: 0.42 } : SPRING_BOUNCE}
        style={{ minHeight: '48px' }}
        className={`relative inline-flex items-center justify-center rounded-full border font-extrabold text-sm px-5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C5CFF] focus-visible:ring-offset-2 ${bgClass}`}
      >
        <AnimatePresence mode="wait" initial={false}>
          {isBusy ? (
            <motion.span
              key="loading"
              initial={{ opacity: 0, scale: 0.7 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.7 }}
              transition={SPRING_BOUNCE}
              className="inline-flex items-center justify-center"
              title={loadingLabel || 'Working…'}
            >
              <Loader2 className="w-5 h-5 animate-spin" />
              <span className="sr-only">{loadingLabel || 'Working…'}</span>
            </motion.span>
          ) : isSuccess ? (
            <motion.span
              key="success"
              initial={{ opacity: 0, scale: 0.75 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={SPRING_BOUNCE}
              className="inline-flex items-center gap-2 whitespace-nowrap truncate"
            >
              <Check className="w-4 h-4 shrink-0" />
              <span className="truncate">{successLabel}</span>
            </motion.span>
          ) : isError ? (
            <motion.span
              key="error"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={SPRING_BOUNCE}
              className="inline-flex items-center gap-2 whitespace-nowrap truncate"
            >
              <X className="w-4 h-4 shrink-0" />
              <span className="truncate">{errorLabel}</span>
            </motion.span>
          ) : (
            <motion.span
              key="idle"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="inline-flex items-center gap-2 whitespace-nowrap truncate"
            >
              {icon}
              <span className="truncate">{idleLabel}</span>
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>

      <DropletBurst active={isSuccess} color="#10b981" />
    </div>
  );
}
