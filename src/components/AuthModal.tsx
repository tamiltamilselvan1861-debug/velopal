import { useState, type FormEvent } from 'react';
import { HandWaving, X } from '@phosphor-icons/react';
import { ENABLE_PHONE_LOGIN } from '../config/appConfig';
import { useVeloPal } from '../context/VeloPalContext';
import { useCountdown, useTapGuard } from '../hooks/useRateLimitGuard';
import type { UserRole } from '../types/velopal';
import {
  TOO_MANY_REQUESTS_DEFAULT_SECONDS,
  isTooManyRequestsError,
} from '../utils/productionGuards';
import { PhoneOtpSection } from './PhoneOtpSection';
import { VeloPalLogo } from './VeloPalLogo';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
}

export function AuthModal({ open, onClose }: AuthModalProps) {
  const { signInGoogle, loginEmail, registerEmail } = useVeloPal();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [role, setRole] = useState<UserRole>('customer');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const rateLimitTimer = useCountdown(0);
  const tapGuard = useTapGuard(800);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || rateLimitTimer.isActive) return;
    if (!tapGuard.canProceed()) return;
    setError('');
    if (!email.trim() || password.length < 6) {
      setError('Enter a valid email and a password of at least 6 characters.');
      return;
    }
    if (mode === 'signup' && !name.trim()) {
      setError('Please enter your full name.');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'login') {
        await loginEmail(email, password);
      } else {
        await registerEmail(name, email, password, role);
      }
      onClose();
    } catch (err) {
      if (isTooManyRequestsError(err)) {
        rateLimitTimer.start(TOO_MANY_REQUESTS_DEFAULT_SECONDS);
        setError('');
        return;
      }
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      setError(
        msg.includes('operation-not-allowed')
          ? 'Email/Password sign-in must be enabled in Firebase Console → Authentication → Sign-in method. You can use Google Sign-In right now.'
          : msg
      );
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    if (busy || rateLimitTimer.isActive) return;
    if (!tapGuard.canProceed()) return;
    setError('');
    setBusy(true);
    try {
      await signInGoogle(role);
      onClose();
    } catch (err) {
      if (isTooManyRequestsError(err)) {
        rateLimitTimer.start(TOO_MANY_REQUESTS_DEFAULT_SECONDS);
        setError('');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/50 backdrop-blur-md"
    >
      <div className="glass-panel-strong rounded-t-[30px] sm:rounded-[30px] w-full max-w-md p-6 sm:p-7 space-y-5 animate-spring-in max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-2.5">
            <VeloPalLogo size="md" showWordmark />
            <h2
              id="auth-modal-title"
              className="font-display text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2"
            >
              {mode === 'login' ? (
                <>
                  <span>Let&apos;s find your pal</span>
                  <span className="inline-flex items-center justify-center w-7 h-7 rounded-xl bg-gradient-to-br from-[#FF8A3D] to-[#FF4D8D] text-white border border-white/50">
                    <HandWaving className="w-4 h-4 animate-wave" weight="duotone" />
                  </span>
                </>
              ) : (
                'Create your account'
              )}
            </h2>
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              18+ · Strictly platonic community
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="w-10 h-10 rounded-full glass-subtle flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" weight="bold" />
          </button>
        </div>

        {/* Role Selector */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-[20px] glass-subtle">
          {(['customer', 'companion'] as UserRole[]).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRole(r)}
              className={`min-h-[42px] rounded-[16px] text-xs font-bold transition-all cursor-pointer ${
                role === r
                  ? 'bg-gradient-to-r from-[#7C5CFF] to-[#FF4D8D] text-white shadow-md'
                  : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              {r === 'customer' ? 'I am booking' : 'I am a companion'}
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={busy || rateLimitTimer.isActive || tapGuard.isCoolingDown}
          onClick={handleGoogle}
          className="glass-btn w-full min-h-[50px] rounded-full bg-white dark:bg-slate-100 text-slate-900 border border-slate-200/80 font-bold text-sm flex items-center justify-center gap-2.5 shadow-sm cursor-pointer disabled:opacity-60"
        >
          <span className="w-5 h-5 rounded-full bg-gradient-to-br from-[#4DB8FF] via-[#2DE2A6] to-[#FFD93D] text-white text-[11px] font-extrabold flex items-center justify-center">
            G
          </span>
          {rateLimitTimer.isActive ? `Try again in ${rateLimitTimer.formatted}` : 'Continue with Google'}
        </button>

        {ENABLE_PHONE_LOGIN && (
          <PhoneOtpSection
            onSuccess={onClose}
            onUseGoogle={handleGoogle}
          />
        )}

        <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
          <div className="h-px flex-1 bg-slate-900/10 dark:bg-white/10" />
          <span>or email</span>
          <div className="h-px flex-1 bg-slate-900/10 dark:bg-white/10" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === 'signup' && (
            <div>
              <label htmlFor="auth-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Full name
              </label>
              <input
                id="auth-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Aarav Sharma"
                className="glass-input w-full h-11 px-4 rounded-2xl text-sm"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
              Email address
            </label>
            <input
              id="auth-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="glass-input w-full h-11 px-4 rounded-2xl text-sm"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="glass-input w-full h-11 px-4 rounded-2xl text-sm"
            />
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

          {error && !rateLimitTimer.isActive && (
            <p className="text-xs text-rose-600 dark:text-rose-400 leading-relaxed">{error}</p>
          )}

          <button
            type="submit"
            disabled={busy || rateLimitTimer.isActive || tapGuard.isCoolingDown}
            className="btn-gradient-primary w-full min-h-[50px] text-sm font-extrabold cursor-pointer disabled:opacity-60"
          >
            {rateLimitTimer.isActive
              ? `Try again in ${rateLimitTimer.formatted}`
              : busy
                ? 'Please wait...'
                : mode === 'login'
                  ? 'Sign In'
                  : 'Create Account'}
          </button>
        </form>

        <div className="text-center">
          <button
            type="button"
            onClick={() => {
              setMode(mode === 'login' ? 'signup' : 'login');
              setError('');
            }}
            className="text-xs font-bold text-[#7C5CFF] dark:text-[#FFD93D] cursor-pointer hover:underline"
          >
            {mode === 'login' ? 'New here? Create an account' : 'Already have an account? Sign in'}
          </button>
        </div>

        <p className="text-center text-[11px] tracking-[0.5px] text-slate-500 dark:text-white/55 pt-1">
          <span className="font-light">Powered by </span>
          <span className="font-semibold text-slate-700 dark:text-white/85">Velo Agency</span>
        </p>
      </div>
    </div>
  );
}
