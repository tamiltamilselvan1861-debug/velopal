import { useState } from 'react';
import { HandWaving, ShieldCheck } from '@phosphor-icons/react';
import { useCountdown, useTapGuard } from '../hooks/useRateLimitGuard';
import {
  TOO_MANY_REQUESTS_DEFAULT_SECONDS,
  isTooManyRequestsError,
} from '../utils/productionGuards';
import { VeloPalLogo } from './VeloPalLogo';

interface FirstRunLoginScreenProps {
  onContinueGoogle: () => Promise<void>;
  onContinueGuest: () => void;
}

export function FirstRunLoginScreen({
  onContinueGoogle,
  onContinueGuest,
}: FirstRunLoginScreenProps) {
  const [busy, setBusy] = useState(false);
  const rateLimitTimer = useCountdown(0);
  const tapGuard = useTapGuard(800);

  const handleGoogle = async () => {
    if (busy || rateLimitTimer.isActive) return;
    if (!tapGuard.canProceed()) return;
    setBusy(true);
    try {
      await onContinueGoogle();
    } catch (err) {
      if (isTooManyRequestsError(err)) {
        rateLimitTimer.start(TOO_MANY_REQUESTS_DEFAULT_SECONDS);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[85] flex flex-col items-center justify-center p-4 sm:p-6 pb-safe overflow-y-auto">
      <div className="relative glass-panel-strong glass-tilt-surface rounded-[36px] w-full max-w-md p-7 sm:p-9 text-center space-y-6 animate-glass-modal-enter overflow-hidden my-auto">
        <div
          aria-hidden="true"
          className="grain-overlay pointer-events-none absolute inset-0 opacity-[0.04]"
        />

        <div className="relative z-10 flex flex-col items-center gap-4">
          <VeloPalLogo size="xl" showWordmark={false} />
          <h1 className="text-[1.85rem] sm:text-4xl font-extrabold tracking-tight text-slate-950 dark:text-white font-display leading-tight">
            Let&apos;s find your pal{' '}
            <span className="inline-flex align-middle items-center justify-center w-9 h-9 rounded-full bg-white/25 dark:bg-white/12 border border-white/45 shadow-md ml-0.5 -mt-1">
              <HandWaving className="w-5 h-5 text-amber-400 animate-wave" weight="duotone" />
            </span>
          </h1>
          <p className="text-sm text-slate-700 dark:text-white/80 max-w-xs leading-relaxed font-medium">
            Friendly hangouts in public places across Tamil Nadu. Zero awkwardness, verified real people.
          </p>
        </div>

        <div className="relative z-10 space-y-3">
          <button
            type="button"
            disabled={busy || rateLimitTimer.isActive || tapGuard.isCoolingDown}
            onClick={handleGoogle}
            className="btn-white-pill w-full min-h-[54px] px-6 text-base font-extrabold flex items-center justify-center gap-3 cursor-pointer disabled:opacity-60"
          >
            <span
              aria-hidden="true"
              className="w-6 h-6 rounded-full bg-slate-900/8 text-[#0b1024] text-xs font-extrabold flex items-center justify-center"
            >
              G
            </span>
            {rateLimitTimer.isActive
              ? `Try again in ${rateLimitTimer.formatted}`
              : busy
                ? 'Opening Google...'
                : 'Continue with Google'}
          </button>

          {rateLimitTimer.isActive && (
            <p className="text-xs font-semibold text-rose-500 dark:text-rose-300">
              Too many attempts. Try again in {rateLimitTimer.formatted}. Use Google sign-in instead.
            </p>
          )}

          <button
            type="button"
            onClick={onContinueGuest}
            className="w-full min-h-[44px] rounded-full glass-subtle text-xs sm:text-sm font-bold text-slate-900 dark:text-white/90 hover:bg-white/30 dark:hover:bg-white/16 cursor-pointer transition-transform active:scale-95"
          >
            Browse cities first
          </button>
        </div>

        {/* Dark glass card for 18+ strictly platonic safety note */}
        <div className="relative z-10 glass-dark-note rounded-[22px] p-3.5 text-left flex items-start gap-3">
          <span className="w-9 h-9 rounded-full bg-emerald-500/22 border border-emerald-300/45 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4 text-[#34e8ad]" weight="fill" />
          </span>
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-white leading-tight">
              18+ strictly platonic
            </div>
            <p className="text-[11px] text-white/75 leading-relaxed mt-0.5">
              Verified companions for public-place hangouts only. Zero tolerance for unsafe conduct.
            </p>
          </div>
        </div>
      </div>

      {/* Subtle Bottom Attribution */}
      <p
        className="mt-5 mb-2 text-[11.5px] tracking-[0.5px] text-slate-700/80 dark:text-white/65 text-center shrink-0"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <span className="font-light">Powered by </span>
        <span className="font-semibold text-slate-950 dark:text-white/95">Velo Agency</span>
      </p>
    </div>
  );
}
