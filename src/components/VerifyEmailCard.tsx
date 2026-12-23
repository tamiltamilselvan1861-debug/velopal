import { useState } from 'react';
import { LogIn, MailCheck, RefreshCw, Send } from 'lucide-react';
import { useCountdown, useTapGuard } from '../hooks/useRateLimitGuard';
import type { AuthStatus } from '../services/authStatus';
import { TOO_MANY_REQUESTS_DEFAULT_SECONDS } from '../utils/productionGuards';

interface VerifyEmailCardProps {
  email?: string | null;
  onResend: () => Promise<{ ok: boolean; error?: string; rateLimited?: boolean }>;
  onRefresh: () => Promise<AuthStatus>;
  onVerified?: (status: AuthStatus) => void;
  onSignInAnother?: () => void;
}

export function VerifyEmailCard({
  email,
  onResend,
  onRefresh,
  onVerified,
  onSignInAnother,
}: VerifyEmailCardProps) {
  const [resending, setResending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null);
  const rateLimitTimer = useCountdown(0);
  const tapGuard = useTapGuard(800);

  const handleResend = async () => {
    if (resending || refreshing || rateLimitTimer.isActive) return;
    if (!tapGuard.canProceed()) return;
    setFeedback(null);
    setResending(true);
    try {
      const res = await onResend();
      if (res.ok) {
        setFeedback({ tone: 'success', text: 'Verification email sent. Check your inbox and spam folder.' });
      } else if (res.rateLimited) {
        rateLimitTimer.start(TOO_MANY_REQUESTS_DEFAULT_SECONDS);
        setFeedback(null);
      } else {
        setFeedback({ tone: 'error', text: res.error || 'Could not send verification email.' });
      }
    } finally {
      setResending(false);
    }
  };

  const handleRefresh = async () => {
    if (refreshing || resending) return;
    if (!tapGuard.canProceed()) return;
    setFeedback(null);
    setRefreshing(true);
    try {
      const next = await onRefresh();
      if (next.code === 'authenticated' && next.isVerified) {
        setFeedback({ tone: 'success', text: 'Email verified! You can continue now.' });
        onVerified?.(next);
      } else if (next.code === 'session_expired') {
        setFeedback({ tone: 'error', text: 'Your session expired, please sign in again' });
        onVerified?.(next);
      } else {
        setFeedback({
          tone: 'info',
          text: 'Your email is not verified yet. Open the link we sent to your inbox, then tap refresh again.',
        });
      }
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="p-5 rounded-[24px] glass-subtle border border-white/25 space-y-4 text-center">
      <div className="w-14 h-14 mx-auto rounded-full bg-gradient-to-br from-[#7C5CFF] to-[#4DB8FF] flex items-center justify-center shadow-lg shadow-[#7C5CFF]/30">
        <MailCheck className="w-7 h-7 text-white" />
      </div>

      <div className="space-y-1.5">
        <h3 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
          Verify your email
        </h3>
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-w-sm mx-auto">
          Your email is not verified yet.
          {email ? (
            <>
              {' '}Please open the verification link sent to <strong className="text-slate-900 dark:text-white">{email}</strong>.
            </>
          ) : (
            ' Please open the verification link sent to your inbox to continue.'
          )}
        </p>
      </div>

      {rateLimitTimer.isActive && (
        <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-400/30 text-xs space-y-1">
          <p className="font-bold text-rose-600 dark:text-rose-300">
            Too many attempts. Try again in {rateLimitTimer.formatted}
          </p>
          <p className="text-[11px] text-slate-600 dark:text-slate-300">
            Use Google sign-in instead.
          </p>
        </div>
      )}

      {feedback && !rateLimitTimer.isActive && (
        <p
          className={`text-xs font-semibold ${
            feedback.tone === 'success'
              ? 'text-emerald-600 dark:text-emerald-300'
              : feedback.tone === 'error'
                ? 'text-rose-500 dark:text-rose-400'
                : 'text-amber-600 dark:text-amber-300'
          }`}
        >
          {feedback.text}
        </p>
      )}

      <div className="space-y-2">
        <button
          type="button"
          onClick={handleRefresh}
          disabled={refreshing || resending || tapGuard.isCoolingDown}
          className="btn-gradient-primary w-full min-h-[46px] text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? 'Checking verification…' : "I've verified, refresh"}
        </button>

        <button
          type="button"
          onClick={handleResend}
          disabled={resending || refreshing || rateLimitTimer.isActive || tapGuard.isCoolingDown}
          className="glass-btn w-full min-h-[44px] rounded-full glass-subtle text-slate-800 dark:text-slate-100 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
        >
          <Send className="w-3.5 h-3.5" />
          {rateLimitTimer.isActive
            ? `Try again in ${rateLimitTimer.formatted}`
            : resending
              ? 'Sending…'
              : 'Resend email'}
        </button>

        {onSignInAnother && (
          <button
            type="button"
            onClick={onSignInAnother}
            className="w-full py-2 text-xs font-semibold text-[#7C5CFF] dark:text-[#d1c7ff] flex items-center justify-center gap-1.5 cursor-pointer hover:underline"
          >
            <LogIn className="w-3.5 h-3.5" />
            Sign in with a different account
          </button>
        )}
      </div>
    </div>
  );
}
