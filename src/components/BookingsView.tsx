import { useState } from 'react';
import {
  CalendarBlank,
  ChatCircleDots,
  Check,
  Flag,
  MagnifyingGlass,
  MapPin,
  NavigationArrow,
  QrCode,
  Star,
  Warning,
  X,
} from '@phosphor-icons/react';
import { useVeloPal } from '../context/VeloPalContext';
import type { Booking } from '../types/velopal';
import { calculateCancellationRefund } from '../utils/productionGuards';
import { formatCurrencyINR, getTrackingWindowState } from '../utils/velopalLogic';
import { ConfettiBurst } from './ConfettiBurst';
import { EmptyStateDoodle } from './EmptyStateDoodle';
import { LiquidCopy } from './glass';
import { GreenVerifiedTick } from './GreenVerifiedTick';
import { LiveTrackingModal } from './LiveTrackingModal';

interface BookingsViewProps {
  onOpenChat: (bookingId: string) => void;
  onOpenPayment: (booking: Booking) => void;
  onBrowse: () => void;
}

const STATUS_STYLES: Record<string, string> = {
  pending: 'text-amber-700 dark:text-[#FFD93D]',
  accepted: 'text-sky-700 dark:text-[#4DB8FF]',
  confirmed: 'text-emerald-700 dark:text-[#2DE2A6]',
  completed: 'text-slate-600 dark:text-slate-300',
  declined: 'text-rose-700 dark:text-rose-300',
  cancelled: 'text-rose-700 dark:text-rose-300',
};

export function BookingsView({ onOpenChat, onOpenPayment, onBrowse }: BookingsViewProps) {
  const {
    bookings,
    companions,
    reviews,
    profile,
    isAuthenticated,
    updateBookingStatus,
    cancelBookingWithRefund,
    submitSafetyReport,
    submitReview,
  } = useVeloPal();
  const [viewMode, setViewMode] = useState<'all' | 'active' | 'completed'>('all');
  const [reviewBooking, setReviewBooking] = useState<Booking | null>(null);
  const [trackingBooking, setTrackingBooking] = useState<Booking | null>(null);
  const [cancelBooking, setCancelBooking] = useState<Booking | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const [reportBooking, setReportBooking] = useState<Booking | null>(null);
  const [reportReason, setReportReason] = useState('Non-platonic request');
  const [reportDetails, setReportDetails] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);
  const [busyBookingId, setBusyBookingId] = useState<string | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [meetCompletedBurst, setMeetCompletedBurst] = useState(false);

  const filtered = bookings.filter((b) => {
    if (viewMode === 'active') return ['pending', 'accepted', 'confirmed'].includes(b.status);
    if (viewMode === 'completed') return ['completed', 'declined', 'cancelled'].includes(b.status);
    return true;
  });

  const hasReviewed = (bookingId: string) =>
    reviews.some((r) => r.bookingId === bookingId && r.authorId === profile.uid);

  const handleReviewSubmit = async () => {
    if (!reviewBooking || !reviewComment.trim()) return;
    await submitReview(reviewBooking, reviewRating, reviewComment);
    setReviewBooking(null);
    setReviewComment('');
    setReviewRating(5);
  };

  const handleConfirmCancel = async () => {
    if (!cancelBooking) return;
    setCancelError('');
    setCancelling(true);
    try {
      const isPartnerSide = cancelBooking.companionOwnerId === profile.uid;
      const res = await cancelBookingWithRefund(
        cancelBooking.id,
        cancelReason.trim() || 'Change of plans',
        isPartnerSide ? 'partner' : 'customer'
      );
      if (!res.ok) {
        setCancelError(res.error || 'Could not cancel booking right now.');
        return;
      }
      setCancelBooking(null);
      setCancelReason('');
    } finally {
      setCancelling(false);
    }
  };

  const handleReportSubmit = async () => {
    if (!reportBooking || !reportDetails.trim()) return;
    setSubmittingReport(true);
    try {
      const isPartnerSide = reportBooking.companionOwnerId === profile.uid;
      const targetUid = isPartnerSide ? reportBooking.customerId : reportBooking.companionOwnerId;
      const targetName = isPartnerSide ? reportBooking.customerName : reportBooking.companionName;
      await submitSafetyReport(targetUid, targetName, reportReason, reportDetails.trim(), reportBooking.id);
      setReportBooking(null);
      setReportDetails('');
    } finally {
      setSubmittingReport(false);
    }
  };

  return (
    <div className="space-y-6 animate-spring-in pb-6 relative">
      <ConfettiBurst active={meetCompletedBurst} />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-950 dark:text-white font-display">
            Bookings
          </h1>
          <p className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 mt-1">
            Real-time booking requests, UPI payment verification, and two-way reviews.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-full glass-panel">
          {(['all', 'active', 'completed'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setViewMode(tab)}
              className={`px-4 py-2 rounded-full text-xs font-extrabold capitalize cursor-pointer transition-all ${
                viewMode === tab
                  ? 'bg-gradient-to-r from-[#7C5CFF] to-[#FF4D8D] text-white shadow-md'
                  : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="relative glass-tint-pink rounded-[30px] p-9 sm:p-11 text-center space-y-4 overflow-hidden">
          <EmptyStateDoodle className="w-56 h-28 absolute top-2 left-1/2 -translate-x-1/2 opacity-85" />
          <div className="relative z-10 flex justify-center">
            <div className="w-20 h-20 rounded-[26px] bg-gradient-to-br from-[#FF4D8D] via-[#7C5CFF] to-[#4DB8FF] border-2 border-white/70 shadow-2xl shadow-[#FF4D8D]/35 flex items-center justify-center text-white">
              <MagnifyingGlass className="w-10 h-10" weight="duotone" />
            </div>
          </div>
          <h2 className="relative z-10 font-display text-xl sm:text-2xl font-extrabold text-slate-950 dark:text-white">
            No bookings yet. Go explore!
          </h2>
          <p className="relative z-10 text-sm font-medium text-slate-700 dark:text-slate-200 max-w-md mx-auto">
            {isAuthenticated
              ? 'When you book a verified pal or receive a partner request, it will pop up here live.'
              : 'Sign in and explore Tamil Nadu districts to start booking verified platonic pals.'}
          </p>
          <div className="relative z-10">
            <button
              type="button"
              onClick={onBrowse}
              className="btn-gradient-primary min-h-[48px] px-7 text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer"
            >
              <MagnifyingGlass className="w-4 h-4" weight="bold" />
              Go explore
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((booking, idx) => {
            const canChat = ['accepted', 'confirmed', 'completed'].includes(booking.status);
            const isPartnerSide = booking.companionOwnerId === profile.uid;
            const reviewed = hasReviewed(booking.id);
            const tint = idx % 2 === 0 ? 'glass-tint-violet' : 'glass-tint-sky';
            return (
              <article key={booking.id} className={`${tint} rounded-[26px] p-5 space-y-4`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold">
                      <span className={`capitalize ${STATUS_STYLES[booking.status] || ''}`}>
                        {booking.status}
                      </span>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span
                        className={
                          booking.paymentStatus === 'submitted'
                            ? 'text-amber-700 dark:text-[#FFD93D]'
                            : booking.paymentStatus === 'confirmed'
                              ? 'text-emerald-700 dark:text-[#2DE2A6]'
                              : booking.paymentStatus === 'rejected'
                                ? 'text-rose-700 dark:text-rose-300'
                                : 'text-slate-600 dark:text-slate-300'
                        }
                      >
                        {booking.paymentStatus === 'submitted'
                          ? 'Payment pending verification'
                          : booking.paymentStatus === 'confirmed'
                            ? 'Payment verified'
                            : booking.paymentStatus === 'rejected'
                              ? 'Payment rejected'
                              : 'Payment unpaid'}
                      </span>
                      {booking.utrNumber && (
                        <>
                          <span aria-hidden="true" className="text-slate-400">·</span>
                          <LiquidCopy value={booking.utrNumber} label="UTR" size="sm" />
                        </>
                      )}
                      <LiquidCopy
                        value={booking.id}
                        label="ID"
                        displayValue={`${booking.id.slice(0, 12)}…`}
                        size="sm"
                      />
                    </div>
                    <h2 className="font-display text-lg font-extrabold text-slate-950 dark:text-white flex items-center gap-1.5 flex-wrap">
                      <span>
                        {booking.activity} · {isPartnerSide ? booking.customerName : booking.companionName}
                      </span>
                      {!isPartnerSide && (
                        <GreenVerifiedTick
                          verified={companions.some(
                            (c) => c.id === booking.companionId && c.approvalStatus === 'approved'
                          )}
                          size="sm"
                        />
                      )}
                    </h2>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-slate-700 dark:text-slate-200">
                      <span className="inline-flex items-center gap-1">
                        <CalendarBlank className="w-3.5 h-3.5 text-[#7C5CFF] dark:text-[#FFD93D]" weight="duotone" />
                        {booking.date} at {booking.timeSlot} ({booking.durationHours}h)
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-[#FF4D8D]" weight="fill" />
                        {booking.meetingPlace} ({booking.companionDistrict})
                      </span>
                    </div>
                    {booking.paymentStatus === 'rejected' && booking.paymentRejectionReason && (
                      <p className="text-xs text-rose-700 dark:text-rose-300 font-semibold pt-0.5">
                        Reason: {booking.paymentRejectionReason}
                      </p>
                    )}
                    {booking.partnerUnavailableWarning && ['pending', 'accepted', 'confirmed'].includes(booking.status) && (
                      <div className="mt-2 rounded-2xl bg-amber-500/18 border border-amber-400/45 px-3 py-2 text-xs font-semibold text-amber-900 dark:text-amber-100 flex items-center gap-2">
                        <Warning className="w-4 h-4 shrink-0 text-amber-400" weight="fill" />
                        <span>Partner is currently unavailable. You can cancel anytime for a full refund request.</span>
                      </div>
                    )}
                    {booking.payoutFrozen && (
                      <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-rose-500/18 border border-rose-400/40 px-2.5 py-0.5 text-[11px] font-bold text-rose-700 dark:text-rose-200">
                        <Flag className="w-3 h-3" weight="fill" />
                        Dispute open · Partner payout frozen
                      </div>
                    )}
                    {booking.refundRequested && (
                      <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-cyan-500/18 border border-cyan-400/40 px-2.5 py-0.5 text-[11px] font-bold text-cyan-800 dark:text-cyan-200">
                        Refund requested
                      </div>
                    )}
                  </div>

                  <div className="text-right shrink-0">
                    <div className="inline-block px-3 py-1 rounded-full bg-[#FFD93D] text-[#131325] text-base font-extrabold tabular-nums border border-white/75 shadow-sm">
                      {formatCurrencyINR(isPartnerSide ? booking.companionPayout : booking.totalAmount)}
                    </div>
                    <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300 tabular-nums mt-1">
                      {isPartnerSide
                        ? `85% partner · 15% fee (${formatCurrencyINR(booking.commissionAmount)})`
                        : `15% fee ${formatCurrencyINR(booking.commissionAmount)} · 85% partner ${formatCurrencyINR(booking.companionPayout)}`}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-900/10 dark:border-white/10">
                  {booking.status === 'pending' && isPartnerSide && (
                    <>
                      <button
                        type="button"
                        disabled={busyBookingId === booking.id}
                        onClick={async () => {
                          setBusyBookingId(booking.id);
                          try {
                            await updateBookingStatus(booking.id, 'accepted');
                          } finally {
                            setBusyBookingId(null);
                          }
                        }}
                        className="glass-btn px-4 min-h-[42px] rounded-full bg-[#2DE2A6] text-[#131325] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        <Check className="w-3.5 h-3.5" weight="bold" /> Accept
                      </button>
                      <button
                        type="button"
                        disabled={busyBookingId === booking.id}
                        onClick={async () => {
                          setBusyBookingId(booking.id);
                          try {
                            await updateBookingStatus(booking.id, 'declined');
                          } finally {
                            setBusyBookingId(null);
                          }
                        }}
                        className="glass-btn px-4 min-h-[42px] rounded-full bg-rose-600 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        <X className="w-3.5 h-3.5" weight="bold" /> Decline
                      </button>
                    </>
                  )}

                  {!isPartnerSide &&
                    (booking.paymentStatus === 'unpaid' || booking.paymentStatus === 'rejected') &&
                    ['pending', 'accepted'].includes(booking.status) && (
                      <button
                        type="button"
                        onClick={() => onOpenPayment(booking)}
                        className="btn-gradient-primary px-5 min-h-[42px] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <QrCode className="w-3.5 h-3.5" weight="bold" />
                        {booking.paymentStatus === 'rejected' ? 'Resubmit UPI Proof' : 'Pay via UPI'}
                      </button>
                    )}

                  {booking.paymentScreenshotUrl && (
                    <a
                      href={booking.paymentScreenshotUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="glass-btn px-4 min-h-[42px] rounded-full glass-subtle text-xs font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5"
                    >
                      View Screenshot
                    </a>
                  )}

                  {canChat && (
                    <button
                      type="button"
                      onClick={() => onOpenChat(booking.id)}
                      className="glass-btn px-4 min-h-[42px] rounded-full glass-subtle text-xs font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ChatCircleDots className="w-3.5 h-3.5" weight="duotone" /> Open Chat
                    </button>
                  )}

                  {booking.status === 'confirmed' && (() => {
                    const win = getTrackingWindowState(booking);
                    return (
                      <button
                        type="button"
                        onClick={() => setTrackingBooking(booking)}
                        title={win.message}
                        className={`glass-btn px-4 min-h-[42px] rounded-full text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${
                          win.allowed
                            ? 'bg-gradient-to-r from-[#7C5CFF] to-[#06B6D4] text-white shadow'
                            : 'glass-subtle text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        <NavigationArrow className="w-3.5 h-3.5" weight="fill" />
                        {win.allowed ? 'Live Tracking' : 'Live Tracking (opens 30m prior)'}
                      </button>
                    );
                  })()}

                  {booking.status === 'confirmed' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await updateBookingStatus(booking.id, 'completed');
                        setMeetCompletedBurst(true);
                        window.setTimeout(() => setMeetCompletedBurst(false), 2600);
                      }}
                      className="glass-btn px-4 min-h-[42px] rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-extrabold cursor-pointer"
                    >
                      Mark Completed
                    </button>
                  )}

                  {booking.status === 'completed' && !reviewed && (
                    <button
                      type="button"
                      onClick={() => setReviewBooking(booking)}
                      className="btn-gradient-pop px-5 min-h-[42px] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Star className="w-3.5 h-3.5" weight="fill" /> Leave Review
                    </button>
                  )}

                  {reviewed && (
                    <span className="text-xs font-bold text-emerald-700 dark:text-[#2DE2A6]">
                      Review submitted
                    </span>
                  )}

                  {['pending', 'accepted', 'confirmed', 'completed'].includes(booking.status) && (
                    <button
                      type="button"
                      onClick={() => {
                        setReportReason('Non-platonic request');
                        setReportDetails('');
                        setReportBooking(booking);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-bold text-slate-600 hover:text-amber-500 dark:text-slate-300 cursor-pointer min-h-[38px]"
                    >
                      <Flag className="w-3.5 h-3.5" weight="duotone" />
                      Report a problem
                    </button>
                  )}

                  {['pending', 'accepted', 'confirmed'].includes(booking.status) && (
                    <button
                      type="button"
                      onClick={() => {
                        setCancelReason('');
                        setCancelError('');
                        setCancelBooking(booking);
                      }}
                      className="ml-auto text-xs font-bold text-rose-600 hover:text-rose-500 dark:text-rose-300 cursor-pointer min-h-[38px]"
                    >
                      Cancel booking
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {reviewBooking && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="review-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-md"
        >
          <div className="glass-panel-strong rounded-[28px] w-full max-w-md p-6 space-y-4 animate-spring-in">
            <h2 id="review-modal-title" className="font-display text-lg font-extrabold text-slate-950 dark:text-white">
              Rate {reviewBooking.customerId === profile.uid ? reviewBooking.companionName : reviewBooking.customerName}
            </h2>
            <div className="flex items-center gap-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setReviewRating(star)}
                  aria-label={`${star} stars`}
                  className="p-1 cursor-pointer"
                >
                  <Star
                    weight={star <= reviewRating ? 'fill' : 'duotone'}
                    className={`w-8 h-8 ${
                      star <= reviewRating
                        ? 'text-[#FFD93D]'
                        : 'text-slate-400 dark:text-slate-600'
                    }`}
                  />
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              placeholder="How was the conversation, punctuality, and public meetup?"
              className="glass-input w-full p-3.5 rounded-2xl text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReviewBooking(null)}
                className="px-4 py-2.5 rounded-full glass-subtle text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleReviewSubmit}
                className="btn-gradient-primary px-6 py-2.5 text-xs font-extrabold cursor-pointer"
              >
                Submit Review
              </button>
            </div>
          </div>
        </div>
      )}

      {cancelBooking && (() => {
        const isPartnerSide = cancelBooking.companionOwnerId === profile.uid;
        const preview = calculateCancellationRefund({
          booking: cancelBooking,
          cancelledBy: cancelBooking.partnerUnavailableWarning
            ? 'admin_safety'
            : isPartnerSide
              ? 'partner'
              : 'customer',
        });
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-modal-title"
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-md"
          >
            <div className="glass-panel-strong rounded-t-[32px] sm:rounded-[32px] w-full max-w-md p-6 space-y-4 animate-spring-in pb-safe">
              <div className="glass-drag-handle sm:hidden -mt-2 mb-1" aria-hidden="true" />
              <h2 id="cancel-modal-title" className="font-display text-lg font-extrabold text-slate-950 dark:text-white">
                Cancel booking?
              </h2>
              <div className="rounded-2xl glass-subtle p-3.5 text-xs space-y-1">
                <div className="font-bold text-slate-900 dark:text-white">
                  Policy refund estimate: {formatCurrencyINR(preview.refundAmount)} ({preview.refundPercent}%)
                </div>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  {preview.policyLabel}
                </p>
              </div>
              <textarea
                rows={2}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Reason for cancellation (optional)"
                className="glass-input w-full p-3 rounded-2xl text-sm"
              />
              {cancelError && (
                <p className="text-xs font-semibold text-rose-500">{cancelError}</p>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={() => setCancelBooking(null)}
                  className="px-4 py-2.5 rounded-full glass-subtle text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Keep booking
                </button>
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={handleConfirmCancel}
                  className="px-5 py-2.5 rounded-full bg-rose-600 text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
                >
                  {cancelling ? 'Cancelling...' : 'Confirm cancel'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {reportBooking && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-booking-modal-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-md"
        >
          <div className="glass-panel-strong rounded-t-[32px] sm:rounded-[32px] w-full max-w-md p-6 space-y-4 animate-spring-in pb-safe">
            <div className="glass-drag-handle sm:hidden -mt-2 mb-1" aria-hidden="true" />
            <h2 id="report-booking-modal-title" className="font-display text-lg font-extrabold text-slate-950 dark:text-white">
              Report a problem
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Opening a dispute freezes the partner payout for this booking until our safety team resolves it.
            </p>
            <select
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              aria-label="Issue reason"
              className="glass-input w-full h-11 px-3 rounded-2xl text-xs font-semibold"
            >
              <option value="Non-platonic request">Non-platonic request</option>
              <option value="No-show or late arrival">No-show or late arrival</option>
              <option value="Unsafe behavior or venue change">Unsafe behavior or venue change</option>
              <option value="Payment or refund issue">Payment or refund issue</option>
            </select>
            <textarea
              rows={3}
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
              placeholder="Describe what happened so our team can review fast..."
              className="glass-input w-full p-3 rounded-2xl text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={submittingReport}
                onClick={() => setReportBooking(null)}
                className="px-4 py-2.5 rounded-full glass-subtle text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                disabled={submittingReport || !reportDetails.trim()}
                onClick={handleReportSubmit}
                className="px-5 py-2.5 rounded-full bg-amber-500 text-slate-950 text-xs font-extrabold cursor-pointer disabled:opacity-60"
              >
                {submittingReport ? 'Submitting...' : 'Submit & freeze payout'}
              </button>
            </div>
          </div>
        </div>
      )}

      <LiveTrackingModal
        booking={trackingBooking}
        onClose={() => setTrackingBooking(null)}
      />
    </div>
  );
}
