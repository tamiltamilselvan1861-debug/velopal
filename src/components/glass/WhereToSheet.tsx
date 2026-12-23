import { AnimatePresence, motion } from 'framer-motion';
import { MapPin, Sparkles, X } from 'lucide-react';
import { CITIES, PLATONIC_ACTIVITIES } from '../../config/appConfig';
import { SPRING_BOUNCE, SPRING_SOFT, useLiquidEffects } from './glassMotion';
import { LiveSearchPill } from './LiveSearchPill';

export interface WhereToSheetProps {
  open: boolean;
  onClose: () => void;
  query: string;
  onQueryChange: (q: string) => void;
  selectedCity: string;
  onSelectCity: (city: string) => void;
  onSelectActivity: (activity: string) => void;
  matchCount: number;
  onSubmitSearch: () => void;
}

export function WhereToSheet({
  open,
  onClose,
  query,
  onQueryChange,
  selectedCity,
  onSelectCity,
  onSelectActivity,
  matchCount,
  onSubmitSearch,
}: WhereToSheetProps) {
  const { reducedMotion } = useLiquidEffects();

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="where-to-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[20px] flex items-start md:items-center justify-center p-4 pt-8 md:p-6 overflow-y-auto"
          onClick={onClose}
        >
          <motion.div
            key="where-to-panel"
            layoutId="vp-where-to-sheet"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -24, scale: 0.94 }}
            animate={reducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -18, scale: 0.95 }}
            transition={SPRING_SOFT}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Where to search"
            className="w-full max-w-lg rounded-[30px] glass-panel-strong border border-white/70 dark:border-white/20 p-5 md:p-6 shadow-2xl space-y-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                Where to?
              </h2>
              <motion.button
                type="button"
                aria-label="Close search sheet"
                onClick={onClose}
                initial={reducedMotion ? false : { rotate: -90, opacity: 0 }}
                animate={{ rotate: 0, opacity: 1 }}
                exit={reducedMotion ? undefined : { rotate: 90, opacity: 0 }}
                transition={SPRING_BOUNCE}
                className="w-11 h-11 rounded-full glass-panel border border-white/60 dark:border-white/20 flex items-center justify-center text-slate-800 dark:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </motion.button>
            </div>

            <LiveSearchPill
              value={query}
              onChange={onQueryChange}
              matchCount={matchCount}
              cityLabel={selectedCity}
              placeholder="Search name, activity, or hangout…"
              onSubmit={() => {
                onSubmitSearch();
                onClose();
              }}
            />

            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                <MapPin className="w-3.5 h-3.5 text-[#7C5CFF]" />
                Tamil Nadu Cities
              </div>
              <div className="flex flex-wrap gap-2">
                {['All', ...CITIES].map((city, idx) => {
                  const active = selectedCity === city;
                  return (
                    <motion.button
                      key={city}
                      type="button"
                      initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: reducedMotion ? 0 : idx * 0.025, ...SPRING_BOUNCE }}
                      whileTap={reducedMotion ? undefined : { scale: 0.95 }}
                      onClick={() => {
                        onSelectCity(city);
                        onSubmitSearch();
                        onClose();
                      }}
                      className={`min-h-[44px] px-4 rounded-full text-xs font-bold border cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#7C5CFF] text-white border-[#7C5CFF] shadow-md'
                          : 'bg-white/65 dark:bg-white/10 border-white/60 dark:border-white/15 text-slate-800 dark:text-slate-100 hover:bg-white/85 dark:hover:bg-white/15'
                      }`}
                    >
                      {city === 'All' ? 'All Cities' : city}
                    </motion.button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                <Sparkles className="w-3.5 h-3.5 text-[#FF4D8D]" />
                Popular Activities
              </div>
              <div className="flex flex-wrap gap-2">
                {PLATONIC_ACTIVITIES.map((act, idx) => (
                  <motion.button
                    key={act}
                    type="button"
                    initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: reducedMotion ? 0 : 0.08 + idx * 0.03, ...SPRING_BOUNCE }}
                    whileTap={reducedMotion ? undefined : { scale: 0.95 }}
                    onClick={() => {
                      onSelectActivity(act);
                      onClose();
                    }}
                    className="min-h-[44px] px-4 rounded-full text-xs font-bold bg-white/65 dark:bg-white/10 border border-white/60 dark:border-white/15 text-slate-800 dark:text-slate-100 hover:bg-[#7C5CFF]/15 hover:border-[#7C5CFF]/40 cursor-pointer"
                  >
                    {act}
                  </motion.button>
                ))}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
