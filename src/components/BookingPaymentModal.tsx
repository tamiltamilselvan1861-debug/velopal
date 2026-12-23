import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ImagePlus,
  Loader2,
  LogIn,
  MapPin,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import { APP_CONFIG, PUBLIC_VENUE_SUGGESTIONS } from '../config/appConfig';
import { useVeloPal } from '../context/VeloPalContext';
import { useCountdown, useTapGuard } from '../hooks/useRateLimitGuard';
import { getAuthStatus, type AuthStatus } from '../services/authStatus';
import { getPaymentProvider } from '../services/paymentProvider';
import { launchRazorpayCheckout } from '../services/razorpayCheckout';
import type { Booking, CompanionProfile } from '../types/velopal';
import {
  TOO_MANY_REQUESTS_DEFAULT_SECONDS,
  isTooManyRequestsError,
} from '../utils/productionGuards';
import {
  calculateBookingPricing,
  formatCurrencyINR,
  validatePublicMeetingPlace,
  validateUploadFile,
} from '../utils/velopalLogic';
import { VerifyEmailCard } from './VerifyEmailCard';
import {
  ElasticSlider,
  LiquidCopy,
  SlideToConfirm,
  SubmitMorph,
  type SubmitMorphStatus,
} from './glass';

interface BookingPaymentModalProps {
  companion: CompanionProfile | null;
  existingBooking?: Booking | null;
  onClose: () => void;
  onDone: () => void;
  onOpenAuth?: () => void;
}

const TIME_SLOTS = ['09:00', '11:00', '14:00', '16:00', '17:30', '19:00'];
const WIZARD_STEPS = [
  { num: 1, label: 'Activity' },
  { num: 2, label: 'Date & time' },
  { num: 3, label: 'Place' },
  { num: 4, label: 'Pay' },
] as const;



export function BookingPaymentModal({
  companion,
  existingBooking,
  onClose,
  onDone,
  onOpenAuth,
}: BookingPaymentModalProps) {
  const {
    authReady,
    authStatus,
    profile,
    paymentConfig,
    createBooking,
    getLastBookingError,
    clearLastBookingError,
    submitBookingPayment,
    recordVerifiedRazorpayPayment,
    resendVerification,
    refreshEmailVerification,
  } = useVeloPal();

  const [wizardStep, setWizardStep] = useState<1 | 2 | 3 | 4 | 5>(existingBooking ? 4 : 1);
  const [activeBooking, setActiveBooking] = useState<Booking | null>(existingBooking ?? null);
  const [upiUri, setUpiUri] = useState<string>('');
  const [activeUpiId, setActiveUpiId] = useState(paymentConfig.upiId || APP_CONFIG.upi.id);
  const [activity, setActivity] = useState(companion?.activities[0] || 'Coffee & Chat');
  const [date, setDate] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 10));
  const [timeSlot, setTimeSlot] = useState('16:00');
  const [durationHours, setDurationHours] = useState(2);
  const [meetingPlace, setMeetingPlace] = useState(
    companion ? PUBLIC_VENUE_SUGGESTIONS[companion.city]?.[0] || '' : ''
  );
  const [platonicConfirmed, setPlatonicConfirmed] = useState(true);
  const [utrInput, setUtrInput] = useState('');
  const [screenshotFile, setScreenshotFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [razorpayBusy, setRazorpayBusy] = useState(false);
  const [razorpayResult, setRazorpayResult] = useState<{
    status: 'success' | 'failed';
    message: string;
    orderId?: string;
    paymentId?: string;
  } | null>(null);
  const [bookMorphStatus, setBookMorphStatus] = useState<SubmitMorphStatus>('idle');
  const [proofMorphStatus, setProofMorphStatus] = useState<SubmitMorphStatus>('idle');
  const [error, setError] = useState('');
  const [screenshotSoftWarning, setScreenshotSoftWarning] = useState(false);
  const [upiOpenedStep, setUpiOpenedStep] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(false);
  const [liveAuthStatus, setLiveAuthStatus] = useState<AuthStatus | null>(null);
  const rateLimitTimer = useCountdown(0);
  const tapGuard = useTapGuard(800);
  const utrInputRef = useRef<HTMLInputElement | null>(null);

  // Sync live Firebase Auth status once onAuthStateChanged finishes loading
  useEffect(() => {
    let active = true;
    setCheckingAuth(true);
    getAuthStatus({ waitForReady: true, verifyToken: true })
      .then((status) => {
        if (active) {
          setLiveAuthStatus(status);
        }
      })
      .finally(() => {
        if (active) setCheckingAuth(false);
      });
    return () => {
      active = false;
    };
  }, [authReady, authStatus.code, authStatus.user?.uid, authStatus.emailVerified, wizardStep]);

  const handleInitPayment = useCallback(
    async (booking: Booking) => {
      const provider = getPaymentProvider(booking.paymentProvider);
      const intent = await provider.createPaymentIntent({
        bookingId: booking.id,
        amount: booking.totalAmount,
        customerName: booking.customerName,
        description: `${booking.activity} with ${booking.companionName}`,
        upiIdOverride: paymentConfig.upiId,
        payeeNameOverride: paymentConfig.payeeName,
      });
      setUpiUri(intent.upiDeepLink);
      setActiveUpiId(intent.upiId);
      setActiveBooking(booking);
      setWizardStep(4);
    },
    [paymentConfig.upiId, paymentConfig.payeeName]
  );

  useEffect(() => {
    if (wizardStep === 4 && activeBooking) {
      handleInitPayment(activeBooking);
    }
  }, [wizardStep, activeBooking?.id, paymentConfig.upiId, handleInitPayment]);

  if (!companion && !existingBooking) return null;

  const rate = companion?.hourlyRate ?? existingBooking?.hourlyRate ?? 700;
  const pricing = calculateBookingPricing(rate, durationHours, APP_CONFIG.platformCommissionRate);
  const cityVenues = companion ? PUBLIC_VENUE_SUGGESTIONS[companion.city] || [] : [];
  const summaryPricing = activeBooking
    ? {
        totalAmount: activeBooking.totalAmount,
        commissionAmount: activeBooking.commissionAmount,
        companionPayout: activeBooking.companionPayout,
        hourlyRate: activeBooking.hourlyRate,
        durationHours: activeBooking.durationHours,
      }
    : pricing;

  const handleProceedToPay = async (e: FormEvent) => {
    e.preventDefault();
    if (!companion || submitting || rateLimitTimer.isActive) return;
    if (!tapGuard.canProceed()) return;
    setError('');
    clearLastBookingError();

    // Always wait for Firebase Auth state before checking or creating a booking
    setCheckingAuth(true);
    let checkedAuth: AuthStatus;
    try {
      checkedAuth = await getAuthStatus({ waitForReady: true, verifyToken: true });
      setLiveAuthStatus(checkedAuth);
    } finally {
      setCheckingAuth(false);
    }

    if (checkedAuth.code !== 'authenticated' || !checkedAuth.isSignedIn || !checkedAuth.isVerified) {
      setError(checkedAuth.reason || 'You are not signed in');
      return;
    }

    const venueCheck = validatePublicMeetingPlace(meetingPlace);
    if (!venueCheck.valid) {
      setError(venueCheck.error || 'Please choose a public meeting place.');
      return;
    }
    if (!platonicConfirmed) {
      setError('Please confirm that this booking is strictly platonic.');
      return;
    }
    setSubmitting(true);
    setBookMorphStatus('loading');
    try {
      const created = await createBooking({
        companion,
        activity,
        date,
        timeSlot,
        durationHours,
        meetingPlace,
        platonicConfirmed,
      });
      if (!created) {
        const reason = getLastBookingError() || 'Could not create booking. Please try again.';
        if (isTooManyRequestsError(reason)) {
          rateLimitTimer.start(TOO_MANY_REQUESTS_DEFAULT_SECONDS);
          setError('');
        } else {
          setError(reason);
        }
        setBookMorphStatus('error');
        window.setTimeout(() => setBookMorphStatus('idle'), 1600);
        return;
      }
      setBookMorphStatus('success');
      await new Promise((r) => window.setTimeout(r, 900));
      setBookMorphStatus('idle');
      await handleInitPayment(created);
    } catch (err) {
      if (isTooManyRequestsError(err)) {
        rateLimitTimer.start(TOO_MANY_REQUESTS_DEFAULT_SECONDS);
        setError('');
      } else {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Could not create booking. Please try again.';
        setError(msg);
      }
      setBookMorphStatus('error');
      window.setTimeout(() => setBookMorphStatus('idle'), 1600);
    } finally {
      setSubmitting(false);
    }
  };

  const handleScreenshotChange = (file: File | null) => {
    setError('');
    if (!file) {
      setScreenshotFile(null);
      return;
    }
    const check = validateUploadFile(file, 'image');
    if (!check.valid) {
      setError(check.error || 'Screenshot must be an image up to 5 MB.');
      setScreenshotFile(null);
      return;
    }
    setScreenshotFile(file);
  };

  const handlePaymentProofSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeBooking || submitting || rateLimitTimer.isActive) return;
    if (!tapGuard.canProceed()) return;
    setError('');
    setSubmitting(true);
    setProofMorphStatus('loading');
    try {
      const res = await submitBookingPayment(activeBooking.id, utrInput, screenshotFile);
      if (!res.ok) {
        const msg = res.error || 'Could not submit payment proof.';
        if (isTooManyRequestsError(msg)) {
          rateLimitTimer.start(TOO_MANY_REQUESTS_DEFAULT_SECONDS);
          setError('');
        } else {
          setError(msg);
        }
        setProofMorphStatus('error');
        window.setTimeout(() => setProofMorphStatus('idle'), 1600);
        return;
      }
      setProofMorphStatus('success');
      setScreenshotSoftWarning(Boolean(res.screenshotFailed));
      await new Promise((r) => window.setTimeout(r, 650));
      setProofMorphStatus('idle');
      setWizardStep(5);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRazorpayPayNow = async () => {
    if (!activeBooking || razorpayBusy || submitting) return;
    if (!tapGuard.canProceed()) return;
    setError('');
    setRazorpayResult(null);
    setRazorpayBusy(true);
    try {
      const outcome = await launchRazorpayCheckout({
        bookingId: activeBooking.id,
        amountInr: summaryPricing.totalAmount,
        description: `${activeBooking.activity} with ${activeBooking.companionName}`,
        prefill: {
          name: profile.displayName && profile.displayName !== 'Guest' ? profile.displayName : activeBooking.customerName,
          email: authStatus.user?.email || profile.email || '',
          contact: profile.phone || '',
        },
      });
      if (outcome.status === 'success') {
        const saved = await recordVerifiedRazorpayPayment(
          activeBooking.id,
          outcome.orderId,
          outcome.paymentId
        );
        setRazorpayResult({
          status: 'success',
          message: saved.ok
            ? 'Payment verified via Razorpay! Waiting for final admin confirmation.'
            : `Payment verified (${outcome.paymentId}). Note: ${saved.error || 'save pending.'}`,
          orderId: outcome.orderId,
          paymentId: outcome.paymentId,
        });
        setWizardStep(5);
      } else if (outcome.status === 'failed') {
        setRazorpayResult({
          status: 'failed',
          message: outcome.error,
        });
      }
    } finally {
      setRazorpayBusy(false);
    }
  };

  const handleSlideToPay = () => {
    if (upiUri) {
      const a = document.createElement('a');
      a.href = upiUri;
      a.click();
    }
    setUpiOpenedStep(true);
    window.setTimeout(() => {
      utrInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      utrInputRef.current?.focus();
    }, 550);
  };

  const progressPct = wizardStep >= 4 ? 100 : (wizardStep / 4) * 100;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="booking-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/65 backdrop-blur-md animate-backdrop-fade"
    >
      <div className="glass-panel-strong rounded-t-[32px] sm:rounded-[32px] w-full max-w-lg max-h-[93vh] overflow-y-auto p-4 sm:p-6 space-y-5 animate-glass-modal-enter pb-safe relative">
        <div className="glass-drag-handle sm:hidden" aria-hidden="true" />
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {wizardStep > 1 && wizardStep < 4 && (
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setWizardStep((prev) => (prev - 1) as 1 | 2 | 3);
                }}
                aria-label="Previous step"
                className="w-10 h-10 rounded-full glass-subtle flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div className="min-w-0">
              <h2 id="booking-modal-title" className="font-display text-xl font-extrabold text-slate-900 dark:text-white truncate flex items-center gap-2">
                {wizardStep === 5 ? (
                  <span>Payment submitted</span>
                ) : wizardStep === 4
                  ? 'Pay via UPI'
                  : `Book ${companion?.name.split(' ')[0]}`}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 truncate">
                {wizardStep === 5
                  ? 'Payment submitted. Waiting for admin approval.'
                  : wizardStep === 4
                    ? `Ref ${activeBooking?.id} · Payment pending verification`
                    : `Step ${wizardStep} of 4 · ${WIZARD_STEPS[wizardStep - 1].label}`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={wizardStep === 5 ? onDone : onClose}
            aria-label="Close booking dialog"
            className="w-10 h-10 rounded-full glass-subtle flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 4-Step Progress Bar */}
        {wizardStep <= 4 && (
          <div className="space-y-2">
            <div className="h-1.5 w-full rounded-full bg-slate-900/10 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#7C5CFF] to-[#FF4FA3] transition-transform duration-300 ease-out origin-left"
                style={{ transform: `scaleX(${progressPct / 100})` }}
              />
            </div>
            <div className="grid grid-cols-4 gap-1 text-center">
              {WIZARD_STEPS.map((s) => {
                const done = wizardStep > s.num;
                const active = wizardStep === s.num;
                return (
                  <span
                    key={s.num}
                    className={`text-[11px] font-bold truncate ${
                      active
                        ? 'text-[#7C5CFF] dark:text-[#d1c7ff]'
                        : done
                          ? 'text-emerald-600 dark:text-emerald-300'
                          : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {s.label}
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {/* Step 1: Activity */}
        {wizardStep === 1 && companion && (
          <div className="space-y-4">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              What vibe are you booking?
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              {(companion.activities.length > 0 ? companion.activities : ['Coffee & Chat']).map((act) => {
                const selected = activity === act;
                return (
                  <button
                    key={act}
                    type="button"
                    onClick={() => setActivity(act)}
                    className={`min-h-[52px] px-4 rounded-[20px] text-sm font-bold text-left transition-all active:scale-95 cursor-pointer ${
                      selected
                        ? 'btn-gradient-primary rounded-[20px]'
                        : 'glass-subtle text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    {act}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setWizardStep(2)}
              className="btn-gradient-primary w-full min-h-[50px] text-sm cursor-pointer"
            >
              Next: Date &amp; time
            </button>
          </div>
        )}

        {/* Step 2: Date & time */}
        {wizardStep === 2 && companion && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="bk-date" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                  Date
                </label>
                <input
                  id="bk-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="glass-input w-full h-12 px-3 rounded-[18px] text-sm"
                  required
                />
              </div>
              <div>
                <label htmlFor="bk-time" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                  Start time
                </label>
                <select
                  id="bk-time"
                  value={timeSlot}
                  onChange={(e) => setTimeSlot(e.target.value)}
                  className="glass-input w-full h-12 px-3 rounded-[18px] text-sm"
                >
                  {TIME_SLOTS.map((slot) => (
                    <option key={slot} value={slot} className="bg-slate-900 text-white">
                      {slot}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <ElasticSlider
              id="bk-duration"
              label="How long? (30-min steps)"
              min={0.5}
              max={6}
              step={0.5}
              value={durationHours}
              formatValue={(h) => (h === 1 ? '1 hr' : `${h} hrs`)}
              onChange={(h) => setDurationHours(h)}
            />

            {/* Friendly live price preview */}
            <div className="p-4 rounded-[22px] glass-subtle space-y-1.5 text-sm">
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>
                  {formatCurrencyINR(pricing.hourlyRate)} × {pricing.durationHours}h
                </span>
                <span className="tabular-nums font-bold text-slate-900 dark:text-white">
                  {formatCurrencyINR(pricing.totalAmount)}
                </span>
              </div>
              <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Platform fee (15% included)</span>
                <span className="tabular-nums font-semibold">{formatCurrencyINR(pricing.commissionAmount)}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setWizardStep(3)}
              className="btn-gradient-primary w-full min-h-[50px] text-sm cursor-pointer"
            >
              Next: Public place
            </button>
          </div>
        )}

        {/* Step 3: Place & Summary */}
        {wizardStep === 3 && companion && (() => {
          const effectiveAuth = liveAuthStatus ?? authStatus;
          const isAuthLoading = !authReady || checkingAuth || effectiveAuth.code === 'loading';

          if (isAuthLoading) {
            return (
              <div className="py-10 flex flex-col items-center justify-center gap-3 text-center">
                <Loader2 className="w-7 h-7 animate-spin text-[#7C5CFF]" />
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  Checking your sign-in status…
                </p>
              </div>
            );
          }

          if (effectiveAuth.code === 'email_unverified') {
            return (
              <VerifyEmailCard
                email={effectiveAuth.user?.email}
                onResend={resendVerification}
                onRefresh={refreshEmailVerification}
                onVerified={(next) => {
                  setLiveAuthStatus(next);
                  if (next.code === 'authenticated') {
                    setError('');
                  } else if (next.reason) {
                    setError(next.reason);
                  }
                }}
                onSignInAnother={onOpenAuth}
              />
            );
          }

          if (effectiveAuth.code === 'not_signed_in' || effectiveAuth.code === 'session_expired') {
            return (
              <div className="p-5 rounded-[24px] glass-subtle border border-white/25 space-y-4 text-center">
                <div className="w-14 h-14 mx-auto rounded-full bg-gradient-to-br from-[#FF6B6B] to-[#7C5CFF] flex items-center justify-center shadow-lg">
                  <LogIn className="w-6 h-6 text-white" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                    {effectiveAuth.reason || 'You are not signed in'}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 max-w-sm mx-auto leading-relaxed">
                    Sign in with Google or a verified email account to complete your booking request.
                  </p>
                </div>
                {onOpenAuth && (
                  <button
                    type="button"
                    onClick={onOpenAuth}
                    className="btn-gradient-primary w-full min-h-[48px] text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <LogIn className="w-4 h-4" />
                    Sign in
                  </button>
                )}
              </div>
            );
          }

          return (
            <form onSubmit={handleProceedToPay} className="space-y-4">
              <div>
                <label htmlFor="bk-venue" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                  Public meeting place
                </label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-[#7C5CFF] dark:text-[#c7bcff] absolute left-3.5 top-4" />
                  <input
                    id="bk-venue"
                    type="text"
                    value={meetingPlace}
                    onChange={(e) => setMeetingPlace(e.target.value)}
                    placeholder="e.g. Amethyst Café, Royapettah"
                    className="glass-input w-full h-12 pl-10 pr-3.5 rounded-[18px] text-sm"
                  />
                </div>
                {cityVenues.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {cityVenues.map((venue) => (
                      <button
                        key={venue}
                        type="button"
                        onClick={() => setMeetingPlace(venue)}
                        className="text-xs font-semibold px-3 py-1.5 rounded-full glass-subtle text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        {venue}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Friendly summary card with price, 15% platform fee, and total */}
              <div className="p-4 rounded-[22px] glass-subtle space-y-2 text-sm">
                <div className="font-display font-bold text-slate-900 dark:text-white text-sm">
                  Summary · {activity}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  {date} at {timeSlot} · {durationHours} {durationHours === 1 ? 'hr' : 'hrs'} with {companion.name}
                </div>
                <div className="h-px bg-slate-900/10 dark:bg-white/10 my-1" />
                <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
                  <span>Session price ({formatCurrencyINR(pricing.hourlyRate)} × {pricing.durationHours}h)</span>
                  <span className="tabular-nums font-semibold">{formatCurrencyINR(pricing.totalAmount)}</span>
                </div>
                <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Platform fee (15% included)</span>
                  <span className="tabular-nums font-semibold">{formatCurrencyINR(pricing.commissionAmount)}</span>
                </div>
                <div className="flex justify-between text-xs text-emerald-700 dark:text-emerald-300">
                  <span>Partner payout (85%)</span>
                  <span className="tabular-nums font-semibold">{formatCurrencyINR(pricing.companionPayout)}</span>
                </div>
                <div className="flex justify-between text-base font-extrabold text-slate-900 dark:text-white pt-1">
                  <span>Total</span>
                  <span className="tabular-nums">{formatCurrencyINR(pricing.totalAmount)}</span>
                </div>
              </div>

              <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={platonicConfirmed}
                  onChange={(e) => setPlatonicConfirmed(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#7C5CFF] shrink-0"
                />
                <span>I confirm this is a strictly platonic outing at a public place.</span>
              </label>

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
                <p className="text-xs text-rose-500 font-semibold">{error}</p>
              )}

              <SubmitMorph
                type="submit"
                status={bookMorphStatus}
                disabled={submitting || rateLimitTimer.isActive || tapGuard.isCoolingDown}
                idleLabel={
                  rateLimitTimer.isActive
                    ? `Try again in ${rateLimitTimer.formatted}`
                    : `Continue to Pay (${formatCurrencyINR(pricing.totalAmount)})`
                }
                loadingLabel="Sending request…"
                successLabel={`Request sent to ${companion.name.split(' ')[0]}!`}
                errorLabel="Could not create booking"
              />
            </form>
          );
        })()}

        {/* Step 4: Pay */}
        {wizardStep === 4 && (
          <div className="space-y-4">
            {/* Primary Online Checkout: Razorpay with Paytm (UPI & Wallet) prioritized */}
            <div className="p-4 rounded-[24px] glass-subtle border border-[#7C5CFF]/35 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-9 h-9 rounded-2xl bg-gradient-to-br from-[#00BAF2] to-[#002970] text-white flex items-center justify-center shrink-0">
                    <Wallet className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                      Paytm UPI &amp; Wallet
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                      Instant verified checkout via Razorpay
                    </div>
                  </div>
                </div>
                <span className="font-display text-base font-extrabold tabular-nums text-slate-900 dark:text-white shrink-0">
                  {formatCurrencyINR(summaryPricing.totalAmount)}
                </span>
              </div>

              {razorpayResult?.status === 'failed' && (
                <div className="p-2.5 rounded-xl bg-rose-500/12 border border-rose-400/35 text-xs text-rose-600 dark:text-rose-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{razorpayResult.message}</span>
                </div>
              )}

              <button
                type="button"
                disabled={razorpayBusy || submitting || tapGuard.isCoolingDown}
                onClick={handleRazorpayPayNow}
                className="btn-gradient-primary w-full min-h-[48px] text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {razorpayBusy ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Opening Razorpay…
                  </>
                ) : (
                  `Pay Now · ${formatCurrencyINR(summaryPricing.totalAmount)}`
                )}
              </button>
              <p className="text-[10.5px] text-center text-slate-500 dark:text-slate-400">
                Prioritizes Paytm UPI &amp; Paytm Wallet · Also supports other UPI apps, cards &amp; netbanking
              </p>
            </div>

            <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <div className="h-px flex-1 bg-slate-900/10 dark:bg-white/10" />
              <span>or pay via direct UPI QR</span>
              <div className="h-px flex-1 bg-slate-900/10 dark:bg-white/10" />
            </div>

            <div className="p-4 rounded-[24px] bg-white text-slate-900 flex flex-col items-center gap-3 shadow-inner">
              {upiUri && (
                <QRCodeSVG
                  value={upiUri}
                  size={168}
                  level="M"
                  includeMargin
                  aria-label="UPI Payment QR Code"
                />
              )}
              <div className="text-center">
                <div className="font-display text-xl font-extrabold tabular-nums">
                  {formatCurrencyINR(summaryPricing.totalAmount)}
                </div>
                <div className="text-[11px] text-slate-600">
                  Includes 15% platform fee ({formatCurrencyINR(summaryPricing.commissionAmount)}) · Partner gets {formatCurrencyINR(summaryPricing.companionPayout)}
                </div>
              </div>
            </div>

            <div className="space-y-2.5 p-3 rounded-[18px] glass-subtle text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-slate-600 dark:text-slate-300 font-semibold">Official VeloPal UPI ID</span>
                <LiquidCopy value={activeUpiId} size="sm" ariaLabel="Copy UPI ID" />
              </div>
              {activeBooking?.id && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-900/10 dark:border-white/10">
                  <span className="text-slate-600 dark:text-slate-300 font-semibold">Booking ID</span>
                  <LiquidCopy
                    value={activeBooking.id}
                    displayValue={`${activeBooking.id.slice(0, 14)}…`}
                    size="sm"
                    ariaLabel="Copy booking ID"
                  />
                </div>
              )}
            </div>

            <SlideToConfirm
              label={`Slide to pay ${formatCurrencyINR(summaryPricing.totalAmount)}`}
              releaseLabel="Release to open UPI app"
              successLabel="Opening your UPI app…"
              keyboardAltLabel={`Open UPI app to pay ${formatCurrencyINR(summaryPricing.totalAmount)}`}
              onConfirm={handleSlideToPay}
            />

            {upiOpenedStep && (
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 text-center">
                Opening your UPI app… Enter your 12-digit UTR below once you finish paying.
              </p>
            )}

            <form onSubmit={handlePaymentProofSubmit} className="space-y-3 pt-2 border-t border-slate-900/10 dark:border-white/10">
              <div>
                <label htmlFor="utr-input" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                  12-digit UTR number (duplicate UTRs blocked)
                </label>
                <input
                  ref={utrInputRef}
                  id="utr-input"
                  type="text"
                  inputMode="numeric"
                  maxLength={12}
                  value={utrInput}
                  onChange={(e) => setUtrInput(e.target.value.replace(/\D/g, '').slice(0, 12))}
                  placeholder="e.g. 435519820412"
                  className="glass-input w-full h-12 px-3.5 rounded-[18px] text-sm font-mono tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="pay-screenshot" className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                  <ImagePlus className="w-3.5 h-3.5" />
                  AND / OR upload payment screenshot (max 5 MB)
                </label>
                <input
                  id="pay-screenshot"
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleScreenshotChange(e.target.files?.[0] ?? null)}
                  className="block w-full text-xs text-slate-600 dark:text-slate-300 file:mr-3 file:py-2 file:px-3 file:rounded-full file:border-0 file:text-xs file:font-bold file:bg-[#7C5CFF]/15 file:text-[#7C5CFF] dark:file:bg-[#7C5CFF]/25 dark:file:text-[#dcd4ff]"
                />
                {screenshotFile && (
                  <p className="text-[11px] text-emerald-600 dark:text-emerald-300 mt-1 truncate">
                    Attached: {screenshotFile.name}
                  </p>
                )}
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
                <p className="text-xs text-rose-500 font-semibold">{error}</p>
              )}

              <div className="flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                <ShieldCheck className="w-4 h-4 text-[#7C5CFF] dark:text-[#c7bcff] shrink-0 mt-0.5" />
                <span>
                  Your booking stays <strong>Payment pending verification</strong> until the admin checks your UTR/screenshot and credits the partner wallet with 85%.
                </span>
              </div>

              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <span>Submission attempts</span>
                <span className="tabular-nums font-bold">
                  {activeBooking?.paymentAttempts ?? 0} / {APP_CONFIG.rateLimits.maxPaymentAttemptsPerBooking}
                </span>
              </div>

              <SubmitMorph
                type="submit"
                status={proofMorphStatus}
                disabled={
                  submitting ||
                  rateLimitTimer.isActive ||
                  tapGuard.isCoolingDown ||
                  (activeBooking?.paymentAttempts ?? 0) >= APP_CONFIG.rateLimits.maxPaymentAttemptsPerBooking
                }
                idleLabel={
                  rateLimitTimer.isActive
                    ? `Try again in ${rateLimitTimer.formatted}`
                    : (activeBooking?.paymentAttempts ?? 0) >= APP_CONFIG.rateLimits.maxPaymentAttemptsPerBooking
                      ? 'Max payment attempts reached'
                      : 'Submit Payment Proof'
                }
                loadingLabel="Submitting payment proof…"
                successLabel="Payment submitted"
                errorLabel="Please check your UTR"
              />
            </form>
          </div>
        )}

        {/* Step 5: Pending Verification Screen (No confetti here — confetti only after admin approval or completed meet) */}
        {wizardStep === 5 && (
          <div className="relative overflow-hidden py-8 text-center space-y-5">
            <div className="relative z-10 w-20 h-20 mx-auto rounded-full bg-gradient-to-br from-[#7C5CFF] to-[#4DB8FF] flex items-center justify-center shadow-xl shadow-[#7C5CFF]/35">
              <Check className="w-10 h-10 text-white" strokeWidth={3} />
            </div>

            <div className="relative z-10 space-y-2">
              <h3 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
                {razorpayResult?.status === 'success' ? 'Payment verified' : 'Payment submitted'}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 max-w-sm mx-auto leading-relaxed">
                {razorpayResult?.status === 'success'
                  ? razorpayResult.message
                  : (
                    <>
                      Payment submitted. Waiting for admin approval. Your booking for <strong>{activeBooking?.activity || activity}</strong> will be confirmed as soon as the admin verifies your payment.
                    </>
                  )}
              </p>
              {screenshotSoftWarning && (
                <p className="text-xs text-amber-600 dark:text-amber-300 max-w-sm mx-auto">
                  Note: Screenshot upload failed, but your UTR and payment details were sent to the admin.
                </p>
              )}
            </div>

            <div className="relative z-10 p-4 rounded-[22px] glass-subtle text-xs space-y-1 max-w-xs mx-auto">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Ref</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white truncate">{activeBooking?.id}</span>
              </div>
              {razorpayResult?.paymentId && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Payment ID</span>
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-300 truncate">
                    {razorpayResult.paymentId}
                  </span>
                </div>
              )}
              {razorpayResult?.orderId && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Order ID</span>
                  <span className="font-mono font-bold text-slate-700 dark:text-slate-200 truncate">
                    {razorpayResult.orderId}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Total paid</span>
                <span className="font-bold tabular-nums text-slate-900 dark:text-white">
                  {formatCurrencyINR(summaryPricing.totalAmount)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onDone}
              className="relative z-10 btn-gradient-primary w-full min-h-[50px] text-sm cursor-pointer"
            >
              View my bookings
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
