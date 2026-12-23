import { motion } from 'framer-motion';
import { memo, useState } from 'react';
import { ArrowUpRight, Heart, MapPin, ShieldCheck, Star, Trophy } from '@phosphor-icons/react';
import { useVeloPal } from '../context/VeloPalContext';
import type { CompanionProfile } from '../types/velopal';
import {
  formatCurrencyINR,
  getCompanionAvatarUrl,
  getCompanionCardBadges,
} from '../utils/velopalLogic';
import { DropletBurst, SPRING_BOUNCE, triggerHaptic, useLiquidEffects } from './glass';
import { GreenVerifiedTick } from './GreenVerifiedTick';

interface CompanionCardProps {
  companion: CompanionProfile;
  onSelect: (companion: CompanionProfile) => void;
  index?: number;
}

export const CompanionCard = memo(function CompanionCard({ companion, onSelect, index = 0 }: CompanionCardProps) {
  const { bookmarkedIds, toggleBookmark } = useVeloPal();
  const { fullEffects, reducedMotion } = useLiquidEffects();
  const [imgFailed, setImgFailed] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [burstKey, setBurstKey] = useState(0);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  const isBookmarked = bookmarkedIds.includes(companion.id);

  const initials = companion.name
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const locationLabel = companion.area
    ? `${companion.area}, ${companion.city}`
    : companion.city || companion.district;

  const hasValidAge = typeof companion.age === 'number' && companion.age >= 18;
  const { hasBackgroundCheck, topRatedActivity } = getCompanionCardBadges(companion);
  const staggerClass = `stagger-${Math.min(Math.max(index, 0), 11)}`;

  const handleBookmarkClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    triggerHaptic(10);
    setBurstKey((k) => k + 1);
    toggleBookmark(companion.id, companion.name);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!fullEffects || reducedMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -ny * 5, ry: nx * 6 });
  };

  const handlePointerLeave = () => {
    if (tilt.rx !== 0 || tilt.ry !== 0) setTilt({ rx: 0, ry: 0 });
  };

  return (
    <motion.div
      className={`animate-glass-card-enter ${staggerClass} h-full`}
      whileTap={reducedMotion ? undefined : { scale: 0.965 }}
      transition={SPRING_BOUNCE}
    >
      <article
        className="group glass-companion-card relative rounded-[32px] h-full flex flex-col cursor-pointer select-none border border-white/45 dark:border-white/22 shadow-[0_22px_50px_-16px_rgba(10,16,38,0.48),inset_0_1px_0_rgba(255,255,255,0.55)] overflow-hidden"
        style={
          fullEffects && !reducedMotion && (tilt.rx !== 0 || tilt.ry !== 0)
            ? {
                transform: `perspective(900px) rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg) translateY(-4px)`,
              }
            : undefined
        }
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onClick={() => onSelect(companion)}
      >
        <div className="relative overflow-hidden aspect-[4/5] w-full flex flex-col justify-end">
          {/* Full-bleed portrait photo or gradient fallback */}
          {(companion.thumbnailUrl || getCompanionAvatarUrl(companion)) && !imgFailed ? (
            <motion.img
              layoutId={reducedMotion ? undefined : `comp-photo-${companion.id}`}
              src={companion.thumbnailUrl || getCompanionAvatarUrl(companion)}
              alt={`${companion.name}, verified partner in ${locationLabel}`}
              referrerPolicy="no-referrer"
              decoding="async"
              onLoad={() => setImgLoaded(true)}
              onError={() => setImgFailed(true)}
              style={
                fullEffects
                  ? {
                      filter: imgLoaded ? 'blur(0px)' : 'blur(12px)',
                      transition: 'filter 420ms cubic-bezier(0.22, 1, 0.36, 1), transform 650ms cubic-bezier(0.22, 1, 0.36, 1)',
                    }
                  : undefined
              }
              className="absolute inset-0 w-full h-full object-cover object-top group-hover:scale-[1.05]"
              loading="lazy"
            />
          ) : (
            <motion.div
              layoutId={reducedMotion ? undefined : `comp-photo-${companion.id}`}
              className={`absolute inset-0 w-full h-full bg-gradient-to-br ${companion.avatarGradient} flex flex-col items-center justify-center p-6 text-white transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.05]`}
            >
              <span className="font-display text-5xl font-extrabold tracking-tight">
                {initials}
              </span>
            </motion.div>
          )}

          {/* Soft adaptive scrims for readability over bright photos */}
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/38 to-transparent pointer-events-none"
          />
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-black/78 via-black/32 to-transparent pointer-events-none"
          />

          {/* Top bar: Price glass chip (left) + Floating round clear-glass Heart (right) */}
          <div className="absolute top-3 left-3 right-3 z-20 flex items-center justify-between gap-2">
            <motion.span
              layoutId={reducedMotion ? undefined : `comp-price-${companion.id}`}
              className="px-3 py-1.5 rounded-full bg-white/22 backdrop-blur-md border border-white/50 text-white text-xs font-extrabold tabular-nums shadow-[0_6px_18px_-6px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.6)]"
            >
              {formatCurrencyINR(companion.hourlyRate)}/hr
            </motion.span>

            <div className="relative">
              <motion.button
                type="button"
                whileTap={reducedMotion ? undefined : { scale: 0.86 }}
                onClick={handleBookmarkClick}
                aria-label={isBookmarked ? `Remove ${companion.name} from favorites` : `Save ${companion.name} to favorites`}
                aria-pressed={isBookmarked}
                data-testid="companion-favorite-btn"
                className={`glass-bookmark-btn relative w-11 h-11 rounded-full border flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                  isBookmarked
                    ? 'bg-rose-500/82 backdrop-blur-md border-white/80 text-white shadow-lg shadow-rose-500/45'
                    : 'bg-black/28 backdrop-blur-md hover:bg-black/42 border-white/40 text-white'
                }`}
              >
                {burstKey > 0 && (
                  <span
                    key={burstKey}
                    aria-hidden="true"
                    className={`absolute inset-0 rounded-full pointer-events-none animate-bookmark-ring border-2 ${
                      isBookmarked ? 'border-rose-300' : 'border-white/70'
                    }`}
                  />
                )}
                <Heart
                  key={isBookmarked ? `bm-on-${burstKey}` : `bm-off-${burstKey}`}
                  weight={isBookmarked ? 'fill' : 'duotone'}
                  className={`w-[20px] h-[20px] ${burstKey > 0 ? 'animate-bookmark-pop' : ''}`}
                />
              </motion.button>
              <DropletBurst active={burstKey > 0 && isBookmarked} color="#fb7185" />
            </div>
          </div>

          {/* Floating Clear-Glass Bottom Info Panel */}
          <div className="relative z-10 m-2.5 p-3.5 rounded-[26px] bg-black/28 backdrop-blur-[14px] border border-white/32 shadow-[0_12px_30px_-10px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.52)] text-white space-y-2">
            {(hasBackgroundCheck || topRatedActivity) && (
              <div className="flex flex-wrap items-center gap-1.5" data-testid="companion-badges">
                {hasBackgroundCheck && (
                  <span
                    className="glass-chip-mint inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold tracking-wide whitespace-nowrap"
                    title="Background check verified by VeloPal"
                  >
                    <ShieldCheck className="w-3 h-3 text-[#34e8ad] shrink-0" weight="fill" />
                    Verified ✓
                  </span>
                )}
                {topRatedActivity && (
                  <span
                    className="glass-chip-amber inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold tracking-wide max-w-full"
                    title={`Top-rated in ${topRatedActivity}`}
                  >
                    <Trophy className="w-3 h-3 text-[#ffd93d] shrink-0" weight="fill" />
                    <span className="truncate max-w-[140px]">Top · {topRatedActivity}</span>
                  </span>
                )}
              </div>
            )}

            <div className="flex items-end justify-between gap-2.5">
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <motion.h3
                    layoutId={reducedMotion ? undefined : `comp-name-${companion.id}`}
                    className="font-display text-lg font-extrabold truncate leading-tight text-white drop-shadow-sm"
                  >
                    {companion.name}
                    {hasValidAge && (
                      <span className="font-semibold text-white/85">, {companion.age}</span>
                    )}
                  </motion.h3>
                  <GreenVerifiedTick
                    verified={companion.approvalStatus === 'approved'}
                    size="md"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/14 border border-white/25 text-[11px] font-semibold text-white/95">
                    <MapPin className="w-3 h-3 text-sky-300 shrink-0" weight="fill" />
                    <span className="truncate max-w-[120px]">{locationLabel}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/14 border border-white/25 text-[11px] font-bold tabular-nums text-white">
                    <Star className="w-3 h-3 text-[#ffd93d]" weight="fill" />
                    {companion.reviewCount > 0 ? companion.rating.toFixed(1) : 'New'}
                  </span>
                </div>
              </div>

              {/* Round clear-glass arrow action button */}
              <motion.button
                type="button"
                whileTap={reducedMotion ? undefined : { scale: 0.9 }}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect(companion);
                }}
                aria-label={`View and book ${companion.name}`}
                className="w-11 h-11 rounded-full bg-white/95 text-[#0b1024] border border-white shadow-[0_8px_20px_-6px_rgba(255,255,255,0.45)] flex items-center justify-center shrink-0 cursor-pointer transition-transform duration-200 group-hover:scale-105 group-hover:rotate-6"
              >
                <ArrowUpRight className="w-5 h-5" weight="bold" />
              </motion.button>
            </div>
          </div>
        </div>
      </article>
    </motion.div>
  );
});
