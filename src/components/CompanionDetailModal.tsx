import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import {
  Calendar,
  Flag,
  Globe,
  Heart,
  MapPin,
  ShieldAlert,
  Star,
  X,
} from 'lucide-react';
import { WEEKDAYS } from '../config/appConfig';
import { useVeloPal } from '../context/VeloPalContext';
import type { CompanionProfile } from '../types/velopal';
import { formatCurrencyINR, getCompanionAvatarUrl } from '../utils/velopalLogic';
import {
  DropletBurst,
  SPRING_BOUNCE,
  SPRING_SOFT,
  ShareBloom,
  StepperButton,
  triggerHaptic,
  useLiquidEffects,
} from './glass';
import { GreenVerifiedTick } from './GreenVerifiedTick';
import { VenueMapPreview } from './VenueMapPreview';

interface CompanionDetailModalProps {
  companion: CompanionProfile | null;
  onClose: () => void;
  onBook: (companion: CompanionProfile) => void;
}

export function CompanionDetailModal({ companion, onClose, onBook }: CompanionDetailModalProps) {
  const {
    reviews,
    submitSafetyReport,
    blockUser,
    bookmarkedIds,
    toggleBookmark,
    loadCompanionFullPhoto,
  } = useVeloPal();
  const { reducedMotion } = useLiquidEffects();
  const [imgFailed, setImgFailed] = useState(false);
  const [fullPhotoUrl, setFullPhotoUrl] = useState<string | null>(null);
  const [bookmarkBurst, setBookmarkBurst] = useState(0);
  const [reporting, setReporting] = useState(false);
  const [reportReason, setReportReason] = useState('Non-platonic request');
  const [reportDetails, setReportDetails] = useState('');

  useEffect(() => {
    setImgFailed(false);
    setFullPhotoUrl(null);
    if (!companion || !companion.hasFullPhotoDoc) return;
    let active = true;
    void loadCompanionFullPhoto(companion.id).then((url) => {
      if (active && url) setFullPhotoUrl(url);
    });
    return () => {
      active = false;
    };
  }, [companion?.id, companion?.hasFullPhotoDoc, loadCompanionFullPhoto]);

  if (!companion) return null;

  const isBookmarked = bookmarkedIds.includes(companion.id);
  const hasValidAge = typeof companion.age === 'number' && companion.age >= 18;
  const companionReviews = reviews.filter((r) => r.companionId === companion.id);
  const initials = companion.name
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const locationText = companion.area
    ? `${companion.area}, ${companion.city} (${companion.district})`
    : `${companion.city} (${companion.district})`;

  const shareUrl = `${window.location.origin}${window.location.pathname}?companion=${encodeURIComponent(companion.id)}`;
  const shareText = `Sharing ${companion.name}'s verified strictly platonic VeloPal profile in ${locationText} (${formatCurrencyINR(companion.hourlyRate)}/hr) for safety.`;

  const handleReportSubmit = async () => {
    if (!reportDetails.trim()) return;
    await submitSafetyReport(companion.ownerId, companion.name, reportReason, reportDetails);
    setReporting(false);
    setReportDetails('');
  };

  return (
    <AnimatePresence>
      <motion.div
        key="comp-detail-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.22 }}
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-labelledby="companion-detail-title"
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/65 backdrop-blur-md"
      >
        <motion.div
          key="comp-detail-sheet"
          initial={reducedMotion ? { opacity: 0 } : { y: 40, opacity: 0, scale: 0.96 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={reducedMotion ? { opacity: 0 } : { y: 50, opacity: 0, scale: 0.96 }}
          transition={SPRING_SOFT}
          drag={reducedMotion ? false : 'y'}
          dragConstraints={{ top: 0, bottom: 260 }}
          dragElastic={{ top: 0, bottom: 0.4 }}
          onDragEnd={(_, info) => {
            if (info.offset.y > 110 || info.velocity.y > 500) {
              onClose();
            }
          }}
          onClick={(e) => e.stopPropagation()}
          className="glass-panel-strong rounded-t-[32px] sm:rounded-[32px] w-full max-w-2xl max-h-[94vh] flex flex-col overflow-hidden"
        >
          <div className="glass-drag-handle sm:hidden my-2 shrink-0 cursor-grab active:cursor-grabbing" aria-hidden="true" />
          {/* Scrollable body */}
          <div className="overflow-y-auto flex-1">
            <div className="relative px-4 pt-5 pb-4 sm:px-6 sm:pt-6">
              <div className="glass-tint-sky rounded-[32px] p-4 sm:p-5 relative overflow-hidden">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-12 -right-12 w-40 h-40 rounded-full bg-cyan-400/25 blur-2xl"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-12 -left-10 w-36 h-36 rounded-full bg-indigo-500/25 blur-2xl"
                />

                <div className="relative z-10 flex items-center justify-end gap-2 mb-2">
                  <div className="relative">
                    <motion.button
                      type="button"
                      whileTap={reducedMotion ? undefined : { scale: 0.88 }}
                      onClick={() => {
                        triggerHaptic(10);
                        setBookmarkBurst((k) => k + 1);
                        toggleBookmark(companion.id, companion.name);
                      }}
                      aria-label={isBookmarked ? `Remove ${companion.name} from favorites` : `Save ${companion.name} to favorites`}
                      aria-pressed={isBookmarked}
                      className={`glass-bookmark-btn relative w-11 h-11 rounded-full border flex items-center justify-center cursor-pointer ${
                        isBookmarked
                          ? 'bg-rose-500/85 border-white/80 text-white shadow-md shadow-rose-500/40'
                          : 'glass-icon-circle text-slate-900 dark:text-white'
                      }`}
                    >
                      {bookmarkBurst > 0 && (
                        <span
                          key={bookmarkBurst}
                          aria-hidden="true"
                          className="absolute inset-0 rounded-full pointer-events-none animate-bookmark-ring border border-white/70"
                        />
                      )}
                      <Heart
                        key={isBookmarked ? `md-on-${bookmarkBurst}` : `md-off-${bookmarkBurst}`}
                        className={`w-[18px] h-[18px] ${isBookmarked ? 'fill-current' : ''} ${
                          bookmarkBurst > 0 ? 'animate-bookmark-pop' : ''
                        }`}
                      />
                    </motion.button>
                    <DropletBurst active={bookmarkBurst > 0 && isBookmarked} color="#fb7185" />
                  </div>
                  <motion.button
                    type="button"
                    whileTap={reducedMotion ? undefined : { scale: 0.9 }}
                    transition={SPRING_BOUNCE}
                    onClick={onClose}
                    aria-label="Close companion profile"
                    className="w-11 h-11 rounded-full glass-icon-circle text-slate-900 dark:text-white flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </motion.button>
                </div>

                {/* Round face photo + name + verified tick */}
                <div className="relative z-10 flex flex-col sm:flex-row items-center sm:items-center gap-4 text-center sm:text-left">
                  <div className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-full p-1 bg-white/35 border border-white/70 shadow-[0_14px_34px_-10px_rgba(0,0,0,0.42)] shrink-0">
                    {(fullPhotoUrl || companion.thumbnailUrl || getCompanionAvatarUrl(companion)) && !imgFailed ? (
                      <motion.img
                        layoutId={reducedMotion ? undefined : `comp-photo-${companion.id}`}
                        src={fullPhotoUrl || getCompanionAvatarUrl(companion) || companion.thumbnailUrl}
                        alt={companion.name}
                        referrerPolicy="no-referrer"
                        onError={() => setImgFailed(true)}
                        className="w-full h-full rounded-full object-cover object-top"
                      />
                    ) : (
                      <motion.div
                        layoutId={reducedMotion ? undefined : `comp-photo-${companion.id}`}
                        className={`w-full h-full rounded-full bg-gradient-to-br ${companion.avatarGradient} flex items-center justify-center text-white font-display text-3xl font-extrabold`}
                      >
                        {initials}
                      </motion.div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center justify-center sm:justify-start gap-2">
                      <motion.h2
                        layoutId={reducedMotion ? undefined : `comp-name-${companion.id}`}
                        id="companion-detail-title"
                        className="font-display text-2xl sm:text-3xl font-extrabold text-slate-950 dark:text-white truncate"
                      >
                        {companion.name}
                        {hasValidAge && (
                          <span className="font-semibold text-slate-700 dark:text-white/80">, {companion.age}</span>
                        )}
                      </motion.h2>
                      <GreenVerifiedTick
                        verified={companion.approvalStatus === 'approved'}
                        size="lg"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-xs text-slate-700 dark:text-white/85">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/35 dark:bg-white/12 border border-white/40 dark:border-white/20">
                        <MapPin className="w-3.5 h-3.5 shrink-0 text-sky-600 dark:text-sky-300" />
                        {locationText}
                      </span>
                      <motion.span
                        layoutId={reducedMotion ? undefined : `comp-price-${companion.id}`}
                        className="px-3 py-1 rounded-full bg-white text-[#0b1024] font-display text-xs font-extrabold tabular-nums shadow-sm"
                      >
                        {formatCurrencyINR(companion.hourlyRate)}/hr
                      </motion.span>
                    </div>
                  </div>
                </div>

                {/* Stats Row of 3 Glass Tiles */}
                <div className="relative z-10 grid grid-cols-3 gap-2.5 mt-4">
                  <div className="rounded-[20px] bg-white/28 dark:bg-white/10 border border-white/45 dark:border-white/20 py-2.5 px-2 text-center shadow-inner">
                    <div className="font-dot-num text-xl font-bold text-slate-950 dark:text-white leading-none">
                      {companion.reviewCount}
                    </div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-700 dark:text-white/70 mt-1">
                      Reviews
                    </div>
                  </div>
                  <div className="rounded-[20px] bg-white/28 dark:bg-white/10 border border-white/45 dark:border-white/20 py-2.5 px-2 text-center shadow-inner">
                    <div className="font-dot-num text-xl font-bold text-slate-950 dark:text-white leading-none inline-flex items-center gap-1">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      {companion.reviewCount > 0 ? companion.rating.toFixed(1) : 'New'}
                    </div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-700 dark:text-white/70 mt-1">
                      Rating
                    </div>
                  </div>
                  <div className="rounded-[20px] bg-white/28 dark:bg-white/10 border border-white/45 dark:border-white/20 py-2.5 px-2 text-center shadow-inner">
                    <div className="font-dot-num text-xl font-bold text-slate-950 dark:text-white leading-none">
                      {Math.max(companion.reviewCount, 1)}+
                    </div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-700 dark:text-white/70 mt-1">
                      Bookings
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-4 sm:p-6 space-y-5">
              {/* Safety Share Banner with ShareBloom */}
              <div className="flex items-center justify-between gap-3 p-3.5 rounded-[22px] glass-tint-violet">
                <div className="text-xs text-slate-800 dark:text-slate-100 leading-snug">
                  <strong className="text-slate-950 dark:text-white">Share for safety:</strong> Send this verified profile to a trusted friend before your meetup.
                </div>
                <ShareBloom
                  title={`${companion.name} — Verified on VeloPal`}
                  text={shareText}
                  url={shareUrl}
                  label="Share"
                  size="sm"
                />
              </div>

            <div>
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white mb-1.5">About</h3>
              <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">{companion.bio}</p>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 pt-3 border-t border-slate-900/10 dark:border-white/10">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400 mb-2">
                  <Globe className="w-3.5 h-3.5" />
                  Languages
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(companion.languages.length > 0 ? companion.languages : ['Not specified']).map((lang) => (
                    <span key={lang} className="px-3 py-1 rounded-full glass-subtle text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {lang}
                    </span>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-2">
                  Activities offered
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(companion.activities.length > 0 ? companion.activities : ['Coffee & Chat']).map((act) => (
                    <span key={act} className="px-3 py-1 rounded-full glass-subtle text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {act}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {companion.interests.length > 0 && (
              <div>
                <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-2">Interests</div>
                <p className="text-sm text-slate-700 dark:text-slate-200">
                  {companion.interests.join(' · ')}
                </p>
              </div>
            )}

            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400 mb-2">
                <Calendar className="w-3.5 h-3.5" />
                Weekly availability
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {WEEKDAYS.map((day) => {
                  const available = companion.availabilityDays.includes(day);
                  return (
                    <div
                      key={day}
                      className={`py-2 rounded-xl text-center text-xs font-bold ${
                        available
                          ? 'bg-gradient-to-br from-[#7C5CFF]/25 to-[#FF4FA3]/20 text-[#4d32d1] dark:text-[#e6e0ff] border border-[#7C5CFF]/30'
                          : 'text-slate-400 dark:text-slate-500 bg-slate-900/5 dark:bg-white/5'
                      }`}
                    >
                      {day}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="p-3.5 rounded-[20px] glass-subtle text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
              <strong>Public places only:</strong> All first bookings happen at a named café, park, gallery, mall, or public venue. Strictly platonic.
            </div>

            <VenueMapPreview
              city={companion.city}
              heightClass="h-48"
              compact
              title={`Verified Public Venues near ${companion.area || companion.city}`}
            />

            <div className="space-y-2.5 pt-2 border-t border-slate-900/10 dark:border-white/10">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Reviews ({companionReviews.length})
              </h3>
              {companionReviews.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">No reviews yet — be the first after your meetup!</p>
              ) : (
                companionReviews.map((rev) => (
                  <div key={rev.id} className="py-2.5 border-b last:border-b-0 border-slate-900/8 dark:border-white/8">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-bold text-slate-900 dark:text-white">{rev.authorName}</span>
                      <span className="inline-flex items-center gap-1 tabular-nums text-slate-700 dark:text-slate-200 font-semibold">
                        <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                        {rev.rating}.0
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{rev.comment}</p>
                  </div>
                ))
              )}
            </div>

            {reporting && (
              <div className="p-4 rounded-[20px] glass-subtle space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-bold text-rose-600 dark:text-rose-400">
                  <ShieldAlert className="w-4 h-4" />
                  Report {companion.name}
                </div>
                <select
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  aria-label="Report reason"
                  className="glass-input w-full h-11 px-3 rounded-xl text-xs"
                >
                  <option>Non-platonic request</option>
                  <option>Requested private meeting place</option>
                  <option>Off-platform payment or contact</option>
                  <option>Harassment or unsafe behavior</option>
                </select>
                <textarea
                  rows={2}
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                  placeholder="Share brief details for the safety team..."
                  className="glass-input w-full p-2.5 rounded-xl text-xs"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleReportSubmit}
                    className="min-h-[40px] px-4 rounded-full bg-rose-600 text-white text-xs font-bold cursor-pointer"
                  >
                    Submit Report
                  </button>
                  <button
                    type="button"
                    onClick={() => setReporting(false)}
                    className="min-h-[40px] px-4 rounded-full glass-subtle text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center gap-4 pt-2 pb-2">
              <button
                type="button"
                onClick={() => setReporting((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 cursor-pointer min-h-[40px]"
              >
                <Flag className="w-3.5 h-3.5" />
                Report
              </button>
              <button
                type="button"
                onClick={() => {
                  blockUser(companion.ownerId, companion.name);
                  onClose();
                }}
                className="text-xs font-semibold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer min-h-[40px]"
              >
                Block user
              </button>
            </div>
          </div>
        </div>

          {/* Sticky Book now bar with StepperButton */}
          <div className="shrink-0 glass-panel-strong border-t border-slate-900/10 dark:border-white/15 px-4 sm:px-6 py-3.5 pb-safe">
            <StepperButton
              companionName={companion.name}
              hourlyRate={companion.hourlyRate}
              onConfirm={async () => {
                window.setTimeout(() => onBook(companion), 650);
              }}
            />
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
