import { useEffect, useId, useState, type FormEvent } from 'react';
import type { ConfirmationResult } from 'firebase/auth';
import { Phone } from 'lucide-react';
import {
  clearInvisiblePhoneRecaptcha,
  confirmPhoneOtp,
  createInvisiblePhoneRecaptcha,
  sendPhoneOtp,
} from '../services/firebase';
import {
  TOO_MANY_REQUESTS_DEFAULT_SECONDS,
  isTooManyRequestsError,
} from '../utils/productionGuards';
import { useCountdown, useTapGuard } from '../hooks/useRateLimitGuard';

interface PhoneOtpSectionProps {
  onSuccess: () => void;
  onUseGoogle?: () => void;
  onAuthErrorCode?: (code: string | null) => void;
}

function normalizePhoneE164(raw: string): string | null {
  const cleaned = raw.replace(/[\s\-()]/g, '');
  if (/^\+[1-9]\d{7,14}$/.test(cleaned)) {
    return cleaned;
  }
  if (/^[6-9]\d{9}$/.test(cleaned)) {
    return `+91${cleaned}`;
  }
  return null;
}

export function PhoneOtpSection({
  onSuccess,
  onUseGoogle,
  onAuthErrorCode,
}: PhoneOtpSectionProps) {
  const rawId = useId();
  const recaptchaContainerId = `velopal-phone-recaptcha-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const [phoneInput, setPhoneInput] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const resendTimer = useCountdown(0);
  const rateLimitTimer = useCountdown(0);
  const tapGuard = useTapGuard(800);

  useEffect(() => {
    return () => {
      clearInvisiblePhoneRecaptcha();
    };
  }, []);

  const handleSendOtp = async (e?: FormEvent) => {
    e?.preventDefault();
    if (busy || rateLimitTimer.isActive || resendTimer.isActive) return;
    if (!tapGuard.canProceed()) return;

    setError('');
    const e164 = normalizePhoneE164(phoneInput);
    if (!e164) {
      setError('Enter a valid phone number (for example +919876543210 or a Firebase test number like +16505553434).');
      return;
    }

    setBusy(true);
    try {
      const verifier = createInvisiblePhoneRecaptcha(recaptchaContainerId);
      const result = await sendPhoneOtp(e164, verifier);
      setConfirmation(result);
      resendTimer.start(60);
      onAuthErrorCode?.(null);
    } catch (err) {
      clearInvisiblePhoneRecaptcha();
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : null;
      onAuthErrorCode?.(code);
      if (isTooManyRequestsError(err)) {
        rateLimitTimer.start(TOO_MANY_REQUESTS_DEFAULT_SECONDS);
        setError('');
      } else if (code === 'auth/invalid-phone-number') {
        setError('Invalid phone number. Include your country code (for example +919876543210).');
      } else if (code === 'auth/operation-not-allowed') {
        setError('Phone sign-in is not enabled in Firebase Console yet. Use Google sign-in instead.');
      } else {
        setError(err instanceof Error ? err.message : 'Could not send OTP. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    if (!confirmation || busy || rateLimitTimer.isActive) return;
    if (!tapGuard.canProceed()) return;

    setError('');
    if (!/^\d{6}$/.test(otpInput.trim())) {
      setError('Enter the 6-digit verification code.');
      return;
    }

    setBusy(true);
    try {
      await confirmPhoneOtp(confirmation, otpInput);
      onAuthErrorCode?.(null);
      onSuccess();
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : null;
      onAuthErrorCode?.(code);
      if (isTooManyRequestsError(err)) {
        rateLimitTimer.start(TOO_MANY_REQUESTS_DEFAULT_SECONDS);
        setError('');
      } else if (code === 'auth/invalid-verification-code') {
        setError('Incorrect OTP code. Please check the code and try again.');
      } else {
        setError(err instanceof Error ? err.message : 'Could not verify code.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-4 rounded-[20px] glass-subtle space-y-3">
      <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
        <Phone className="w-3.5 h-3.5 text-[#7C5CFF]" />
        <span>Phone / OTP sign-in</span>
      </div>

      {/* Invisible reCAPTCHA anchor */}
      <div id={recaptchaContainerId} className="hidden" aria-hidden="true" />

      {!confirmation ? (
        <form onSubmit={handleSendOtp} className="space-y-2.5">
          <input
            type="tel"
            value={phoneInput}
            onChange={(e) => setPhoneInput(e.target.value)}
            placeholder="+919876543210"
            className="glass-input w-full h-11 px-4 rounded-2xl text-sm"
            aria-label="Phone number"
          />
          <button
            type="submit"
            disabled={busy || rateLimitTimer.isActive || tapGuard.isCoolingDown}
            className="glass-btn w-full min-h-[44px] rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-extrabold cursor-pointer disabled:opacity-60"
          >
            {rateLimitTimer.isActive
              ? `Try again in ${rateLimitTimer.formatted}`
              : busy
                ? 'Sending OTP…'
                : 'Send OTP'}
          </button>
        </form>
      ) : (
        <form onSubmit={handleVerifyOtp} className="space-y-2.5">
          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            value={otpInput}
            onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="6-digit OTP"
            className="glass-input w-full h-11 px-4 rounded-2xl text-sm font-mono tracking-widest"
            aria-label="6-digit OTP code"
          />
          <button
            type="submit"
            disabled={busy || rateLimitTimer.isActive || tapGuard.isCoolingDown}
            className="btn-gradient-primary w-full min-h-[44px] text-xs font-extrabold cursor-pointer disabled:opacity-60"
          >
            {rateLimitTimer.isActive
              ? `Try again in ${rateLimitTimer.formatted}`
              : busy
                ? 'Verifying…'
                : 'Verify & Sign In'}
          </button>
          <div className="flex items-center justify-between text-[11px]">
            <button
              type="button"
              disabled={resendTimer.isActive || busy || rateLimitTimer.isActive}
              onClick={() => handleSendOtp()}
              className="font-bold text-[#7C5CFF] dark:text-[#d1c7ff] disabled:opacity-50 cursor-pointer"
            >
              {resendTimer.isActive ? `Resend OTP in ${resendTimer.formatted}` : 'Resend OTP'}
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmation(null);
                setOtpInput('');
                setError('');
              }}
              className="font-semibold text-slate-500 dark:text-slate-400 cursor-pointer"
            >
              Change number
            </button>
          </div>
        </form>
      )}

      {rateLimitTimer.isActive && (
        <div className="text-xs text-rose-500 dark:text-rose-400 space-y-1">
          <p className="font-semibold">
            Too many attempts. Try again in {rateLimitTimer.formatted}
          </p>
          <p className="text-[11px] text-slate-600 dark:text-slate-300">
            Use Google sign-in instead.
            {onUseGoogle && (
              <>
                {' '}
                <button
                  type="button"
                  onClick={onUseGoogle}
                  className="font-bold text-[#7C5CFF] dark:text-[#d1c7ff] underline cursor-pointer"
                >
                  Continue with Google
                </button>
              </>
            )}
          </p>
        </div>
      )}

      {error && !rateLimitTimer.isActive && (
        <p className="text-xs text-rose-500 dark:text-rose-400 leading-relaxed">{error}</p>
      )}
    </div>
  );
}
