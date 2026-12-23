import { useEffect, useMemo, useState } from 'react';
import {
  ArrowCounterClockwise,
  BellRinging,
  Check,
  Heart,
  MapPin,
  SlidersHorizontal,
} from '@phosphor-icons/react';
import { CITIES, PLATONIC_ACTIVITIES, WEEKDAYS, getDistrictForCity } from '../config/appConfig';
import { useVeloPal } from '../context/VeloPalContext';
import type { CompanionFilters, CompanionProfile } from '../types/velopal';
import { filterCompanions, formatCurrencyINR } from '../utils/velopalLogic';
import { CompanionCard } from './CompanionCard';
import { EmptyStateDoodle } from './EmptyStateDoodle';
import { ElasticSlider, LiveSearchPill, WhereToSheet } from './glass';
import { GlassSkeletonGrid } from './GlassSkeletonGrid';
import { VenueMapPreview } from './VenueMapPreview';

interface SearchViewProps {
  initialActivity?: string;
  initialSavedOnly?: boolean;
  onSelectCompanion: (companion: CompanionProfile) => void;
}

export function SearchView({
  initialActivity = 'All',
  initialSavedOnly = false,
  onSelectCompanion,
}: SearchViewProps) {
  const {
    companions,
    companionsLoading,
    selectedCity,
    setSelectedCity,
    platformSettings,
    profile,
    bookmarkedIds,
    notifiedCities,
    subscribeCityAlert,
  } = useVeloPal();

  const [savedOnly, setSavedOnly] = useState(initialSavedOnly);
  const [searchInput, setSearchInput] = useState('');
  const [visibleCount, setVisibleCount] = useState(20);
  const [filters, setFilters] = useState<CompanionFilters>({
    query: '',
    city: selectedCity,
    activity: initialActivity || 'All',
    maxPrice: platformSettings.maxHourlyRate,
    minRating: 0,
    availabilityDay: 'All',
    verifiedOnly: false,
  });
  const [showFilters, setShowFilters] = useState(true);
  const [whereOpen, setWhereOpen] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFilters((prev) => (prev.query === searchInput ? prev : { ...prev, query: searchInput }));
      setVisibleCount(20);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    setSavedOnly(initialSavedOnly);
    setVisibleCount(20);
  }, [initialSavedOnly]);

  useEffect(() => {
    setFilters((prev) => ({ ...prev, city: selectedCity, activity: initialActivity || 'All' }));
    setVisibleCount(20);
  }, [selectedCity, initialActivity]);

  const blocked = useMemo(() => profile.blockedUserIds ?? [], [profile.blockedUserIds]);
  const savedCompanions = useMemo(
    () =>
      companions.filter(
        (c) =>
          bookmarkedIds.includes(c.id) &&
          c.approvalStatus === 'approved' &&
          !blocked.includes(c.ownerId) &&
          !blocked.includes(c.id)
      ),
    [companions, bookmarkedIds, blocked]
  );
  const results = useMemo(() => {
    if (savedOnly) {
      const q = filters.query.trim().toLowerCase();
      if (!q) return savedCompanions;
      return savedCompanions.filter((c) =>
        [c.name, c.city, c.district, c.area, ...c.activities, ...c.languages]
          .join(' ')
          .toLowerCase()
          .includes(q)
      );
    }
    return filterCompanions(companions, filters, blocked);
  }, [savedOnly, savedCompanions, companions, filters, blocked]);
  const isNotified = notifiedCities.includes(filters.city);
  const district = getDistrictForCity(filters.city);

  return (
    <div className="space-y-6 animate-spring-in pb-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-950 dark:text-white font-display flex items-center gap-2">
            {savedOnly ? (
              <>
                <Heart className="w-6 h-6 text-[#FF4D8D]" weight="fill" />
                <span>Saved favorites</span>
              </>
            ) : (
              <span>Find a pal in {filters.city}</span>
            )}
          </h1>
          <p className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 mt-1">
            {savedOnly
              ? `${savedCompanions.length} saved across Tamil Nadu`
              : `${district} District · Live approved & available partners only`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSavedOnly((v) => !v)}
            aria-pressed={savedOnly}
            data-testid="search-saved-toggle"
            className={`glass-btn px-4 min-h-[42px] rounded-full text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
              savedOnly
                ? 'btn-white-pill'
                : 'glass-tint-pink text-slate-950 dark:text-white'
            }`}
          >
            <Heart className={`w-4 h-4 ${savedOnly ? 'text-rose-500' : ''}`} weight={savedOnly || savedCompanions.length > 0 ? 'fill' : 'duotone'} />
            Saved ({savedCompanions.length})
          </button>
          {!savedOnly && (
            <button
              type="button"
              onClick={() => setShowFilters((p) => !p)}
              className="glass-tint-violet glass-btn px-4 min-h-[42px] rounded-full text-xs font-extrabold text-slate-950 dark:text-white inline-flex items-center gap-2 cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4" weight="duotone" />
              {showFilters ? 'Hide Filters' : 'Show Filters'}
            </button>
          )}
        </div>
      </div>

      {/* Filter Panel */}
      <div className="glass-panel rounded-[28px] p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2">
          <div className="flex-1 min-w-0">
            <LiveSearchPill
              value={searchInput}
              onChange={setSearchInput}
              matchCount={results.length}
              cityLabel={savedOnly ? undefined : filters.city}
              placeholder="Search by name, area, language, or activity…"
              ariaLabel="Search companions"
            />
          </div>
          {!savedOnly && (
            <button
              type="button"
              onClick={() => setWhereOpen(true)}
              aria-label="Choose city"
              className="min-h-[50px] px-3.5 rounded-full glass-panel border border-white/60 dark:border-white/20 text-xs font-extrabold text-slate-900 dark:text-white inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <MapPin className="w-4 h-4 text-[#FF4D8D]" weight="fill" />
              <span className="hidden sm:inline">{filters.city}</span>
            </button>
          )}
        </div>

        {!savedOnly && showFilters && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-1">
            <div>
              <label htmlFor="flt-city" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Tamil Nadu City
              </label>
              <select
                id="flt-city"
                value={filters.city}
                onChange={(e) => {
                  setSelectedCity(e.target.value);
                  setFilters((p) => ({ ...p, city: e.target.value }));
                }}
                className="glass-input w-full h-10 px-3 rounded-2xl text-xs font-semibold"
              >
                {CITIES.map((city) => (
                  <option key={city} value={city} className="bg-slate-900 text-white">{city}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="flt-activity" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Activity
              </label>
              <select
                id="flt-activity"
                value={filters.activity}
                onChange={(e) => setFilters((p) => ({ ...p, activity: e.target.value }))}
                className="glass-input w-full h-10 px-3 rounded-2xl text-xs font-semibold"
              >
                <option value="All" className="bg-slate-900 text-white">All Activities</option>
                {PLATONIC_ACTIVITIES.map((act) => (
                  <option key={act} value={act} className="bg-slate-900 text-white">{act}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="flt-day" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Availability
              </label>
              <select
                id="flt-day"
                value={filters.availabilityDay}
                onChange={(e) => setFilters((p) => ({ ...p, availabilityDay: e.target.value }))}
                className="glass-input w-full h-10 px-3 rounded-2xl text-xs font-semibold"
              >
                <option value="All" className="bg-slate-900 text-white">Any Day</option>
                {WEEKDAYS.map((day) => (
                  <option key={day} value={day} className="bg-slate-900 text-white">{day}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="flt-rating" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Min Rating
              </label>
              <select
                id="flt-rating"
                value={filters.minRating}
                onChange={(e) => setFilters((p) => ({ ...p, minRating: Number(e.target.value) }))}
                className="glass-input w-full h-10 px-3 rounded-2xl text-xs font-semibold"
              >
                <option value={0} className="bg-slate-900 text-white">Any rating</option>
                <option value={4} className="bg-slate-900 text-white">4.0+ stars</option>
                <option value={4.5} className="bg-slate-900 text-white">4.5+ stars</option>
                <option value={4.8} className="bg-slate-900 text-white">4.8+ stars</option>
              </select>
            </div>

            <div>
              <ElasticSlider
                id="flt-price"
                label="Max Price"
                min={platformSettings.minHourlyRate}
                max={platformSettings.maxHourlyRate}
                step={50}
                value={filters.maxPrice}
                formatValue={(v) => `${formatCurrencyINR(v)}/hr`}
                onChange={(v) => setFilters((p) => ({ ...p, maxPrice: v }))}
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-900/10 dark:border-white/10 text-xs">
          <div className="flex items-center gap-4">
            {!savedOnly && (
              <label className="inline-flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100 cursor-pointer">
                <input
                  type="checkbox"
                  checked={filters.verifiedOnly}
                  onChange={(e) => setFilters((p) => ({ ...p, verifiedOnly: e.target.checked }))}
                  className="w-4 h-4 accent-[#2DE2A6]"
                />
                Verified only
              </label>
            )}
            <span className="font-bold text-slate-600 dark:text-slate-300 tabular-nums">
              {results.length} {savedOnly ? 'saved' : 'available'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              setSearchInput('');
              setVisibleCount(20);
              if (savedOnly) {
                setFilters((p) => ({ ...p, query: '' }));
                return;
              }
              setFilters({
                query: '',
                city: selectedCity,
                activity: 'All',
                maxPrice: platformSettings.maxHourlyRate,
                minRating: 0,
                availabilityDay: 'All',
                verifiedOnly: false,
              });
            }}
            className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white font-bold cursor-pointer"
          >
            <ArrowCounterClockwise className="w-3.5 h-3.5" weight="bold" />
            Reset
          </button>
        </div>
      </div>

      {/* Interactive Safe Public Venue Map Preview */}
      {!savedOnly && <VenueMapPreview city={filters.city} heightClass="h-52" />}

      {/* Results / Loading / Empty */}
      {companionsLoading ? (
        <GlassSkeletonGrid count={6} />
      ) : results.length === 0 ? (
        savedOnly ? (
          <div className="relative glass-tint-pink rounded-[30px] p-9 text-center space-y-4 overflow-hidden">
            <div className="relative z-10 flex justify-center">
              <div className="w-16 h-16 rounded-[22px] bg-gradient-to-br from-[#FF4D8D] to-[#7C5CFF] border-2 border-white/70 shadow-xl flex items-center justify-center text-white">
                <Heart className="w-8 h-8" weight="duotone" />
              </div>
            </div>
            <h2 className="relative z-10 font-display text-xl font-extrabold text-slate-950 dark:text-white">
              {filters.query.trim() ? 'No matching saved pals' : 'No saved favorites yet'}
            </h2>
            <p className="relative z-10 text-sm font-medium text-slate-700 dark:text-slate-200 max-w-md mx-auto">
              Tap the heart icon on any companion card to keep your favorite pals handy right here.
            </p>
            <div className="relative z-10">
              <button
                type="button"
                onClick={() => {
                  setFilters((p) => ({ ...p, query: '' }));
                  setSavedOnly(false);
                }}
                className="btn-gradient-primary px-6 min-h-[46px] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                Browse companions
              </button>
            </div>
          </div>
        ) : (
        <div className="relative glass-tint-sky rounded-[30px] p-9 text-center space-y-4 overflow-hidden">
          <EmptyStateDoodle className="w-56 h-28 absolute top-1 left-1/2 -translate-x-1/2 opacity-85" />
          <div className="relative z-10 flex justify-center">
            <div className="w-16 h-16 rounded-[22px] bg-gradient-to-br from-[#7C5CFF] via-[#FF4D8D] to-[#FFD93D] border-2 border-white/70 shadow-xl flex items-center justify-center text-white">
              <BellRinging className="w-8 h-8 animate-bell-ring" weight="duotone" />
            </div>
          </div>
          <h2 className="relative z-10 font-display text-xl font-extrabold text-slate-950 dark:text-white">
            No pals yet. Wait pannu!
          </h2>
          <p className="relative z-10 text-sm font-medium text-slate-700 dark:text-slate-200 max-w-md mx-auto">
            Try switching to another Tamil Nadu district or tap Notify me to hear when verified partners go live in {filters.city}.
          </p>
          <div className="relative z-10">
            {isNotified ? (
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-800 dark:text-[#2DE2A6]">
                <Check className="w-4 h-4" weight="bold" /> We will notify you for {filters.city}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => subscribeCityAlert(filters.city, profile.email)}
                className="btn-gradient-pop px-6 min-h-[46px] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <BellRinging className="w-4 h-4" weight="fill" />
                Notify me
              </button>
            )}
          </div>
        </div>
        )
      ) : (
        <div className="space-y-5">
          <div
            key={`${savedOnly ? 'saved' : filters.city}-${filters.activity}`}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5"
          >
            {results.slice(0, visibleCount).map((companion, idx) => (
              <CompanionCard
                key={companion.id}
                companion={companion}
                onSelect={onSelectCompanion}
                index={idx}
              />
            ))}
          </div>
          {results.length > visibleCount && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + 20)}
                className="glass-panel-strong min-h-[44px] px-6 rounded-full text-xs font-extrabold text-slate-900 dark:text-white cursor-pointer hover:-translate-y-0.5 transition-transform active:scale-95"
              >
                Load more ({results.length - visibleCount} remaining)
              </button>
            </div>
          )}
        </div>
      )}

      <WhereToSheet
        open={whereOpen}
        onClose={() => setWhereOpen(false)}
        query={searchInput}
        onQueryChange={setSearchInput}
        selectedCity={filters.city}
        onSelectCity={(city) => {
          if (city !== 'All') {
            setSelectedCity(city);
            setFilters((p) => ({ ...p, city }));
          }
        }}
        onSelectActivity={(act) => setFilters((p) => ({ ...p, activity: act }))}
        matchCount={results.length}
        onSubmitSearch={() => setFilters((p) => ({ ...p, query: searchInput }))}
      />
    </div>
  );
}
