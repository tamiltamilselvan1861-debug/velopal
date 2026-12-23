import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowSquareOut,
  BellRinging,
  CaretDown,
  Check,
  CheckCircle,
  Fire,
  HandWaving,
  Heart,
  MagnifyingGlass,
  MapPin,
  ShieldCheck,
  Sparkle,
  Star,
} from '@phosphor-icons/react';
import { Loader2 } from 'lucide-react';
import { CITIES, getDistrictForCity } from '../config/appConfig';
import { useVeloPal } from '../context/VeloPalContext';
import {
  getStandaloneAppUrl,
  isRunningInIframe,
  requestLocationPermissionTest,
  requestMediaTestAndRelease,
  useAppPermissions,
} from '../services/mediaPermissions';
import type { CompanionProfile } from '../types/velopal';
import {
  getCompanionAvatarUrl,
  getTopRatedInCity,
  shouldShowFirstLoginPermissionsCard,
  type PermissionErrorDetail,
} from '../utils/velopalLogic';
import { CompanionCard } from './CompanionCard';
import { ActivityIconTile, getActivityVisual } from './ActivityIconTile';
import { EmptyStateDoodle } from './EmptyStateDoodle';
import { LiveSearchPill, SPRING_BOUNCE, WhereToSheet, useLiquidEffects } from './glass';
import { GlassSkeletonGrid } from './GlassSkeletonGrid';
import { GreenVerifiedTick } from './GreenVerifiedTick';
import { PermissionStatusRow } from './PermissionPreCheckSheet';

const ACTIVITY_TILES: { key: string; label: string; match: string; subtitle: string }[] = [
  { key: 'coffee', label: 'Coffee', match: 'Coffee', subtitle: 'Cafe catchups' },
  { key: 'walks', label: 'Walks', match: 'Walk', subtitle: 'Beach & parks' },
  { key: 'movies', label: 'Movies', match: 'Movie', subtitle: 'FDFS squad' },
  { key: 'events', label: 'Events', match: 'Event', subtitle: 'Shows & gigs' },
  { key: 'language', label: 'Language', match: 'Language', subtitle: 'Chat practice' },
  { key: 'travel', label: 'Travel', match: 'Travel', subtitle: 'Day outings' },
];

const TICKER_ITEMS = [
  'VERIFIED PALS',
  'PUBLIC PLACES ONLY',
  'GOOD VIBES',
  'TAMIL NADU LIVE',
  '18+ STRICTLY PLATONIC',
  'ONE-TAP SOS',
];

interface HomeViewProps {
  onSelectActivity: (activity: string) => void;
  onSelectCompanion: (companion: CompanionProfile) => void;
  onExploreAll: () => void;
  onOpenSaved?: () => void;
  onOpenSos: () => void;
  onBecomePartner: () => void;
}

export function HomeView({
  onSelectCompanion,
  onExploreAll,
  onOpenSaved,
  onOpenSos,
  onBecomePartner,
}: HomeViewProps) {
  const {
    companions,
    companionsLoading,
    selectedCity,
    setSelectedCity,
    profile,
    bookmarkedIds,
    isAuthenticated,
    notifiedCities,
    subscribeCityAlert,
  } = useVeloPal();

  const { fullEffects, reducedMotion } = useLiquidEffects();
  const [activeActivity, setActiveActivity] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(20);
  const [showNotifyForm, setShowNotifyForm] = useState(false);
  const [notifyEmail, setNotifyEmail] = useState(profile.email || '');
  const [whereOpen, setWhereOpen] = useState(false);
  const [homeQuery, setHomeQuery] = useState('');
  const [pullDist, setPullDist] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const touchStartYRef = useRef<number | null>(null);

  const permDismissKey = `velopal_perm_setup_dismissed_v1_${profile.uid || 'user'}`;
  const [permDismissed, setPermDismissed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(permDismissKey) === '1';
    } catch {
      return false;
    }
  });
  const [requestingAllPerms, setRequestingAllPerms] = useState(false);
  const [firstLoginPermError, setFirstLoginPermError] = useState<PermissionErrorDetail | null>(null);
  const {
    states: permStates,
    querying: permQuerying,
    refresh: refreshPermissions,
    markState,
  } = useAppPermissions(['camera', 'microphone', 'geolocation']);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      setPermDismissed(window.localStorage.getItem(permDismissKey) === '1');
    } catch {
      setPermDismissed(false);
    }
  }, [permDismissKey]);

  const handleDismissPermsCard = () => {
    setPermDismissed(true);
    try {
      window.localStorage.setItem(permDismissKey, '1');
    } catch {
      // ignore storage errors
    }
  };

  const handleAllowAllPermissions = async () => {
    setFirstLoginPermError(null);
    setRequestingAllPerms(true);
    let lastError: PermissionErrorDetail | null = null;
    try {
      // 1. Camera (stop test tracks right away)
      const camRes = await requestMediaTestAndRelease({ video: true, audio: false });
      if (camRes.ok) {
        markState('camera', 'granted');
      } else {
        lastError = camRes.error;
        if (camRes.error.blocked) markState('camera', 'denied');
      }

      // 2. Microphone (stop test tracks right away)
      const micRes = await requestMediaTestAndRelease({ video: false, audio: true });
      if (micRes.ok) {
        markState('microphone', 'granted');
      } else {
        lastError = micRes.error;
        if (micRes.error.blocked) markState('microphone', 'denied');
      }

      // 3. Location
      const locRes = await requestLocationPermissionTest();
      if (locRes.ok) {
        markState('geolocation', 'granted');
      } else {
        lastError = locRes.error;
        if (locRes.error.blocked) markState('geolocation', 'denied');
      }

      await refreshPermissions();
      if (lastError) {
        setFirstLoginPermError(lastError);
      }
    } finally {
      setRequestingAllPerms(false);
    }
  };

  const showFirstLoginPermsCard =
    !permQuerying &&
    shouldShowFirstLoginPermissionsCard({
      isAuthenticated,
      dismissed: permDismissed,
      states: permStates,
    });
  const inIframe = isRunningInIframe();
  const standaloneUrl = getStandaloneAppUrl();

  const blocked = profile.blockedUserIds ?? [];
  const activeDistrict = getDistrictForCity(selectedCity);

  const firstName = useMemo(() => {
    if (!isAuthenticated || !profile.displayName) return 'machan';
    const cleaned = profile.displayName.trim().split(/\s+/)[0];
    if (!cleaned || cleaned.toLowerCase() === 'guest') return 'machan';
    return cleaned;
  }, [isAuthenticated, profile.displayName]);

  const cityCompanions = useMemo(
    () =>
      companions.filter(
        (c) =>
          c.approvalStatus === 'approved' &&
          c.isAvailable &&
          c.city === selectedCity &&
          !blocked.includes(c.ownerId)
      ),
    [companions, selectedCity, blocked]
  );

  const topRated = useMemo(
    () => getTopRatedInCity(cityCompanions, selectedCity, blocked, 8),
    [cityCompanions, selectedCity, blocked]
  );

  const filteredCompanions = useMemo(() => {
    if (!activeActivity) return cityCompanions;
    const chip = ACTIVITY_TILES.find((c) => c.key === activeActivity);
    if (!chip) return cityCompanions;
    const needle = chip.match.toLowerCase();
    return cityCompanions.filter((c) =>
      c.activities.some((a) => a.toLowerCase().includes(needle))
    );
  }, [cityCompanions, activeActivity]);

  const isNotified = notifiedCities.includes(selectedCity);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (window.scrollY <= 4 && !refreshing) {
      touchStartYRef.current = e.touches[0].clientY;
    }
  };
  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartYRef.current === null || refreshing) return;
    const dy = e.touches[0].clientY - touchStartYRef.current;
    if (dy > 0 && window.scrollY <= 4) {
      setPullDist(Math.min(72, dy * 0.45));
    }
  };
  const handleTouchEnd = () => {
    if (pullDist > 52 && !refreshing) {
      setRefreshing(true);
      setPullDist(46);
      void refreshPermissions().finally(() => {
        window.setTimeout(() => {
          setRefreshing(false);
          setPullDist(0);
        }, 650);
      });
    } else {
      setPullDist(0);
    }
    touchStartYRef.current = null;
  };

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className="space-y-5 sm:space-y-6 pb-24"
    >
      {/* Pull-to-refresh glass spinner */}
      {(pullDist > 6 || refreshing) && (
        <div
          style={{ height: refreshing ? 48 : pullDist }}
          className="flex items-center justify-center overflow-hidden transition-all"
        >
          <span className="w-10 h-10 rounded-full glass-panel-strong border border-white/70 flex items-center justify-center shadow-lg text-[#7C5CFF]">
            <Loader2 className={`w-5 h-5 ${refreshing ? 'animate-spin' : ''}`} />
          </span>
        </div>
      )}

      {/* Big Colored-Glass Greeting Hero Block */}
      <motion.section
        initial={reducedMotion ? false : { opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={SPRING_BOUNCE}
        className="glass-tint-violet rounded-[28px] p-5 sm:p-6 relative overflow-hidden space-y-4"
      >
        <div
          aria-hidden="true"
          className="absolute -top-10 -right-10 w-36 h-36 rounded-full bg-[#FF4D8D]/25 blur-2xl pointer-events-none"
        />
        <div
          aria-hidden="true"
          className="absolute -bottom-10 -left-8 w-32 h-32 rounded-full bg-[#FFD93D]/25 blur-2xl pointer-events-none"
        />

        <div className="relative z-10 flex items-center justify-between gap-2">
          <span className="sticker-tilt-l inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FFD93D] text-[#131325] text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider border border-white/75 shadow-sm whitespace-nowrap shrink-0">
            <Sparkle className="w-3 h-3 shrink-0" weight="fill" />
            Scene podalam?
          </span>

          <label className="relative inline-flex items-center shrink-0">
            <MapPin
              className="w-4 h-4 text-[#FF4D8D] absolute left-3 pointer-events-none z-10"
              weight="fill"
            />
            <select
              aria-label="Select Tamil Nadu city"
              value={selectedCity}
              onChange={(e) => {
                setSelectedCity(e.target.value);
                setActiveActivity(null);
              }}
              className="glass-panel-strong min-h-[40px] pl-8 pr-7 rounded-full text-xs sm:text-sm font-extrabold text-slate-950 dark:text-white cursor-pointer appearance-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFD93D]"
            >
              {CITIES.map((city) => (
                <option key={city} value={city} className="bg-slate-900 text-white">
                  {city}
                </option>
              ))}
            </select>
            <CaretDown
              className="w-3.5 h-3.5 text-slate-700 dark:text-slate-200 absolute right-2.5 pointer-events-none z-10"
              weight="bold"
            />
          </label>
        </div>

        <div className="relative z-10 space-y-1.5">
          <h1 className="font-display text-[1.85rem] sm:text-4xl font-extrabold text-slate-950 dark:text-white leading-[1.12] tracking-tight">
            Hey {firstName}, who&apos;s your pal today?{' '}
            <span className="inline-flex align-middle items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-gradient-to-br from-[#FF8A3D] to-[#FF4D8D] text-white border border-white/65 shadow-lg ml-0.5">
              <HandWaving className="w-5 h-5 sm:w-6 sm:h-6 animate-wave" weight="duotone" />
            </span>
          </h1>
          <p className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200">
            {selectedCity} · {activeDistrict} District · Strictly platonic public hangouts
          </p>
        </div>

        {/* LiveSearchPill opening "Where to?" sheet */}
        <div className="relative z-10 pt-1">
          <LiveSearchPill
            value={homeQuery}
            onChange={setHomeQuery}
            matchCount={filteredCompanions.length}
            cityLabel={selectedCity}
            placeholder={`Search pals in ${selectedCity} or pick a city…`}
            readOnlyTrigger
            layoutId="vp-where-to-sheet"
            onFocusExpand={() => setWhereOpen(true)}
          />
        </div>
      </motion.section>

      {/* One-Time First-Login Permissions Setup Card */}
      {showFirstLoginPermsCard && (
        <section
          aria-label="Set up permissions"
          data-testid="first-login-permissions-card"
          className="glass-panel-strong rounded-[26px] p-4 sm:p-5 space-y-3.5 border border-[#7C5CFF]/30"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#7C5CFF] to-[#FF4D8D] text-white flex items-center justify-center shadow-md shrink-0 border border-white/50">
                <ShieldCheck className="w-5 h-5" weight="duotone" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-sm sm:text-base font-extrabold text-slate-950 dark:text-white leading-tight">
                  Set up permissions
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                  Allow access once so ID checks, live meetup tracking, and SOS work smoothly.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleDismissPermsCard}
              className="text-xs font-bold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white px-2.5 py-1 rounded-full glass-subtle shrink-0 cursor-pointer"
            >
              Skip
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <PermissionStatusRow name="camera" state={permStates.camera} />
            <PermissionStatusRow name="microphone" state={permStates.microphone} />
            <PermissionStatusRow name="geolocation" state={permStates.geolocation} />
          </div>

          {firstLoginPermError && (
            <div
              role="alert"
              className="rounded-[14px] bg-amber-500/12 border border-amber-500/30 px-3 py-2 text-xs font-medium text-amber-800 dark:text-amber-200 leading-relaxed"
            >
              {firstLoginPermError.message}{' '}
              Tap the lock/settings icon in your address bar to set permissions to Allow, or tap Skip and grant them when needed.
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={requestingAllPerms}
              onClick={handleAllowAllPermissions}
              className="btn-gradient-primary min-h-[44px] px-5 text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <CheckCircle className="w-4 h-4" weight="fill" />
              {requestingAllPerms ? 'Asking permissions...' : 'Allow all'}
            </button>

            {inIframe && firstLoginPermError && (
              <a
                href={standaloneUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="glass-btn min-h-[44px] px-4 rounded-full glass-tint-sky text-xs font-extrabold text-slate-950 dark:text-white inline-flex items-center gap-1.5"
              >
                <ArrowSquareOut className="w-4 h-4" weight="bold" />
                Open in a new tab
              </a>
            )}
          </div>
        </section>
      )}

      {/* Scrolling Marquee Ticker Strip */}
      <div
        aria-label="Platform highlights"
        className="glass-tint-pink rounded-full py-2 overflow-hidden border border-white/35"
      >
        <div className="animate-marquee items-center gap-6">
          {[...TICKER_ITEMS, ...TICKER_ITEMS].map((item, idx) => (
            <span
              key={`${item}-${idx}`}
              className="inline-flex items-center gap-2.5 text-[11px] font-extrabold tracking-[0.14em] text-slate-950 dark:text-white whitespace-nowrap shrink-0"
            >
              <Sparkle className="w-3 h-3 text-[#FFD93D]" weight="fill" />
              {item}
            </span>
          ))}
        </div>
      </div>

      {/* Story Row — shown only when city has real approved & available partners */}
      {topRated.length > 0 && (
        <section aria-label="Top rated this week" className="space-y-2.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center justify-center w-7 h-7 rounded-xl bg-gradient-to-br from-[#FF8A3D] to-[#FF4D8D] text-white border border-white/50 shadow-sm">
              <Fire className="w-4 h-4" weight="fill" />
            </span>
            <h2 className="font-display text-base font-extrabold text-slate-950 dark:text-white">
              Top rated this week
            </h2>
          </div>
          <div className="flex gap-3.5 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1">
            {topRated.map((comp, idx) => {
              const initials = comp.name
                .split(' ')
                .map((p) => p[0])
                .join('')
                .slice(0, 2)
                .toUpperCase();
              return (
                <motion.div
                  key={comp.id}
                  role="button"
                  tabIndex={0}
                  initial={reducedMotion ? false : { opacity: 0, x: 18 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: reducedMotion ? 0 : idx * 0.045, ...SPRING_BOUNCE }}
                  whileTap={reducedMotion ? undefined : { scale: 0.94 }}
                  onClick={() => onSelectCompanion(comp)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectCompanion(comp);
                    }
                  }}
                  className="flex flex-col items-center gap-1.5 shrink-0 w-[70px] cursor-pointer group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFD93D] rounded-2xl"
                >
                  <div className="story-ring p-[2.5px] rounded-full relative shadow-md shadow-[#7C5CFF]/30">
                    <div className="w-[58px] h-[58px] rounded-full overflow-hidden bg-slate-900 ring-2 ring-white/90 dark:ring-[#0c0a1a]">
                      {getCompanionAvatarUrl(comp) ? (
                        <img
                          src={getCompanionAvatarUrl(comp)}
                          alt={comp.name}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover object-top"
                        />
                      ) : (
                        <div
                          className={`w-full h-full bg-gradient-to-br ${comp.avatarGradient} flex items-center justify-center text-white text-sm font-extrabold`}
                        >
                          {initials}
                        </div>
                      )}
                    </div>
                    {comp.approvalStatus === 'approved' && (
                      <span className="absolute -bottom-0.5 -right-0.5 rounded-full bg-white dark:bg-[#080914] p-0.5 shadow-sm">
                        <GreenVerifiedTick verified size="sm" />
                      </span>
                    )}
                  </div>
                  <div className="w-full text-center">
                    <div className="text-[11px] font-extrabold text-slate-900 dark:text-white truncate leading-tight">
                      {comp.name.split(' ')[0]}
                    </div>
                    <div className="text-[10px] font-bold text-slate-600 dark:text-slate-300 inline-flex items-center gap-0.5 tabular-nums">
                      <Star className="w-2.5 h-2.5 text-[#FFD93D]" weight="fill" />
                      {comp.reviewCount > 0 ? comp.rating.toFixed(1) : 'New'}
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </section>
      )}

      {/* Clear-Glass Segmented Activity Track (sliding white selected pill) + 3×2 Vibe Tiles */}
      <section aria-label="Filter by activity" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg font-extrabold text-slate-950 dark:text-white">
            Pick your vibe
          </h2>
          <div className="glass-segmented-track p-1 rounded-full flex items-center gap-0.5 overflow-x-auto no-scrollbar max-w-[68%]">
            {[{ key: 'all', label: 'All' }, ...ACTIVITY_TILES.map((t) => ({ key: t.key, label: t.label }))].map((seg) => {
              const selected = seg.key === 'all' ? activeActivity === null : activeActivity === seg.key;
              return (
                <button
                  key={seg.key}
                  type="button"
                  onClick={() => setActiveActivity(seg.key === 'all' ? null : seg.key)}
                  aria-pressed={selected}
                  className={`relative px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    selected
                      ? 'text-[#0b1024]'
                      : 'text-slate-700 dark:text-white/75 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  {selected && (
                    <motion.span
                      layoutId="homeSegmentedWhitePill"
                      transition={reducedMotion ? { duration: 0.12 } : SPRING_BOUNCE}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-full bg-white shadow-md shadow-black/15"
                    />
                  )}
                  <span className="relative z-10">{seg.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
          {ACTIVITY_TILES.map((chip) => {
            const active = activeActivity === chip.key;
            const visual = getActivityVisual(chip.label);
            return (
              <motion.button
                key={chip.key}
                type="button"
                whileTap={reducedMotion ? undefined : { scale: 0.95 }}
                onClick={() => setActiveActivity(active ? null : chip.key)}
                aria-pressed={active}
                className={`relative ${visual.cardTint} rounded-[24px] p-3 text-left flex flex-col gap-2 cursor-pointer overflow-hidden ${
                  active ? 'shadow-xl ring-2 ring-white/85' : 'opacity-95 hover:opacity-100'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="homeActiveVibePill"
                    transition={reducedMotion ? { duration: 0.1 } : SPRING_BOUNCE}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-[24px] bg-white/18"
                  />
                )}
                <div className="relative z-10 flex flex-col gap-2">
                  <ActivityIconTile activity={chip.label} size="sm" />
                  <div className="min-w-0">
                    <div className="font-display text-xs sm:text-sm font-extrabold text-slate-950 dark:text-white truncate">
                      {chip.label}
                    </div>
                    <div className="text-[10px] font-semibold text-slate-700 dark:text-white/75 truncate">
                      {chip.subtitle}
                    </div>
                  </div>
                </div>
              </motion.button>
            );
          })}
        </div>
      </section>

      {/* Companion Feed */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-lg sm:text-xl font-extrabold text-slate-950 dark:text-white">
            {activeActivity
              ? `${ACTIVITY_TILES.find((c) => c.key === activeActivity)?.label} in ${selectedCity}`
              : `Live in ${selectedCity}`}
          </h2>
          <div className="flex items-center gap-2 shrink-0">
            {onOpenSaved && (
              <button
                type="button"
                onClick={onOpenSaved}
                data-testid="home-saved-btn"
                className="glass-subtle min-h-[38px] px-3.5 rounded-full text-xs font-extrabold text-[#FF4D8D] dark:text-[#FF8BB4] cursor-pointer whitespace-nowrap inline-flex items-center gap-1"
              >
                <Heart
                  className="w-3.5 h-3.5"
                  weight={bookmarkedIds.length > 0 ? 'fill' : 'duotone'}
                />
                Saved ({companions.filter((c) => bookmarkedIds.includes(c.id) && c.approvalStatus === 'approved' && !blocked.includes(c.ownerId)).length})
              </button>
            )}
            <button
              type="button"
              onClick={onExploreAll}
              className="glass-subtle min-h-[38px] px-3.5 rounded-full text-xs font-extrabold text-[#7C5CFF] dark:text-[#FFD93D] cursor-pointer whitespace-nowrap inline-flex items-center gap-1"
            >
              <MagnifyingGlass className="w-3.5 h-3.5" weight="bold" />
              Filters
            </button>
          </div>
        </div>

        {companionsLoading ? (
          <GlassSkeletonGrid count={6} />
        ) : filteredCompanions.length === 0 ? (
          <div className="relative glass-tint-sky rounded-[30px] p-7 sm:p-10 text-center space-y-4 overflow-hidden">
            <EmptyStateDoodle className="w-60 h-32 absolute top-1 left-1/2 -translate-x-1/2 opacity-90" />

            <div className="relative z-10 flex justify-center">
              <div className="w-20 h-20 rounded-[26px] bg-gradient-to-br from-[#7C5CFF] via-[#FF4D8D] to-[#FFD93D] border-2 border-white/70 shadow-2xl shadow-[#7C5CFF]/40 flex items-center justify-center">
                {activeActivity ? (
                  <MagnifyingGlass className="w-10 h-10 text-white" weight="duotone" />
                ) : (
                  <BellRinging className="w-10 h-10 text-white animate-bell-ring" weight="duotone" />
                )}
              </div>
            </div>

            <div className="relative z-10 space-y-2">
              <h3 className="font-display text-xl sm:text-2xl font-extrabold text-slate-950 dark:text-white leading-tight">
                {activeActivity
                  ? `No ${ACTIVITY_TILES.find((c) => c.key === activeActivity)?.label.toLowerCase()} pals yet. Wait pannu!`
                  : 'No pals yet. Wait pannu!'}
              </h3>
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200 max-w-md mx-auto leading-relaxed">
                {activeActivity
                  ? 'Try clearing the vibe filter or pick another Tamil Nadu district.'
                  : `Be the first to know when someone goes live in ${selectedCity} (${activeDistrict} District).`}
              </p>
            </div>

            <div className="relative z-10 pt-1">
              {activeActivity ? (
                <button
                  type="button"
                  onClick={() => setActiveActivity(null)}
                  className="btn-gradient-primary min-h-[48px] px-7 text-sm font-extrabold cursor-pointer"
                >
                  Show all vibes
                </button>
              ) : isNotified ? (
                <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#2DE2A6]/25 border border-[#2DE2A6]/50 text-sm font-extrabold text-emerald-900 dark:text-[#2DE2A6]">
                  <Check className="w-4 h-4" weight="bold" />
                  You&apos;re on the {selectedCity} notify list!
                </div>
              ) : !showNotifyForm ? (
                <button
                  type="button"
                  onClick={() => setShowNotifyForm(true)}
                  className="btn-gradient-pop min-h-[48px] px-7 text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer"
                >
                  <BellRinging className="w-4 h-4" weight="fill" />
                  Notify me
                </button>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    subscribeCityAlert(selectedCity, notifyEmail);
                  }}
                  className="flex flex-wrap items-center justify-center gap-2.5 max-w-md mx-auto"
                >
                  <input
                    type="email"
                    value={notifyEmail}
                    onChange={(e) => setNotifyEmail(e.target.value)}
                    placeholder="Your email (optional)"
                    aria-label="Email for city alert"
                    className="glass-input h-12 px-4 rounded-full text-sm flex-1 min-w-[200px]"
                  />
                  <button
                    type="submit"
                    className="btn-gradient-pop min-h-[48px] px-6 text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <BellRinging className="w-4 h-4" weight="fill" />
                    Notify me
                  </button>
                </form>
              )}
            </div>

            <div className="relative z-10">
              <button
                type="button"
                onClick={onBecomePartner}
                className="text-xs font-extrabold text-[#7C5CFF] dark:text-[#FFD93D] hover:underline cursor-pointer min-h-[40px] inline-flex items-center"
              >
                Become the first verified partner in {selectedCity}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4" style={fullEffects ? { perspective: 1200 } : undefined}>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={`${selectedCity}-${activeActivity ?? 'all'}`}
                initial={
                  fullEffects
                    ? { rotateY: -90, opacity: 0.2 }
                    : { opacity: 0 }
                }
                animate={
                  fullEffects
                    ? { rotateY: 0, opacity: 1 }
                    : { opacity: 1 }
                }
                exit={
                  fullEffects
                    ? { rotateY: 90, opacity: 0.2 }
                    : { opacity: 0 }
                }
                transition={{ duration: fullEffects ? 0.24 : 0.16, ease: [0.22, 1, 0.36, 1] }}
                style={fullEffects ? { transformStyle: 'preserve-3d' } : undefined}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5"
              >
                {filteredCompanions.slice(0, visibleCount).map((companion, idx) => (
                  <CompanionCard
                    key={companion.id}
                    companion={companion}
                    onSelect={onSelectCompanion}
                    index={idx}
                  />
                ))}
              </motion.div>
            </AnimatePresence>
            {filteredCompanions.length > visibleCount && (
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={() => setVisibleCount((c) => c + 20)}
                  className="glass-panel-strong min-h-[44px] px-6 rounded-full text-xs font-extrabold text-slate-900 dark:text-white cursor-pointer hover:-translate-y-0.5 transition-transform active:scale-95"
                >
                  Load more ({filteredCompanions.length - visibleCount} remaining)
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Compact Safety Footer Card */}
      <section className="glass-tint-mint rounded-[26px] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#2DE2A6] to-[#4DB8FF] border border-white/60 shadow-lg flex items-center justify-center shrink-0 text-white">
            <ShieldCheck className="w-6 h-6" weight="duotone" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-sm font-extrabold text-slate-950 dark:text-white">
              Safe &amp; strictly platonic
            </h3>
            <p className="text-xs font-medium text-slate-700 dark:text-slate-200 leading-relaxed mt-0.5">
              Live video ID checks, public venues only, UPI verification, and one-tap SOS.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenSos}
          className="sos-glass-btn min-h-[44px] px-4 rounded-full text-white text-xs font-extrabold cursor-pointer shrink-0"
        >
          Safety Center
        </button>
      </section>

      <WhereToSheet
        open={whereOpen}
        onClose={() => setWhereOpen(false)}
        query={homeQuery}
        onQueryChange={setHomeQuery}
        selectedCity={selectedCity}
        onSelectCity={(city) => {
          if (city !== 'All') setSelectedCity(city);
          setActiveActivity(null);
        }}
        onSelectActivity={(act) => {
          const matched = ACTIVITY_TILES.find((t) =>
            act.toLowerCase().includes(t.match.toLowerCase())
          );
          if (matched) setActiveActivity(matched.key);
          else onExploreAll();
        }}
        matchCount={filteredCompanions.length}
        onSubmitSearch={onExploreAll}
      />
    </div>
  );
}
