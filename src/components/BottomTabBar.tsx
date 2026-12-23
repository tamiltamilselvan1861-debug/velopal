import { motion } from 'framer-motion';
import {
  CalendarCheck,
  ChatCircleDots,
  House,
  MagnifyingGlass,
  User,
} from '@phosphor-icons/react';
import { useState } from 'react';
import type { TabId } from '../types/velopal';
import { triggerHaptic, useLiquidEffects } from './glass';

interface BottomTabBarProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  pendingBookingCount: number;
}

const TABS: { id: TabId; label: string; icon: typeof House }[] = [
  { id: 'home', label: 'Home', icon: House },
  { id: 'search', label: 'Search', icon: MagnifyingGlass },
  { id: 'bookings', label: 'Bookings', icon: CalendarCheck },
  { id: 'chat', label: 'Chat', icon: ChatCircleDots },
  { id: 'profile', label: 'Profile', icon: User },
];

export function BottomTabBar({ activeTab, onSelectTab, pendingBookingCount }: BottomTabBarProps) {
  const { reducedMotion } = useLiquidEffects();
  const [stretchKey, setStretchKey] = useState(0);

  const handleTap = (id: TabId) => {
    if (id !== activeTab) {
      setStretchKey((k) => k + 1);
    }
    triggerHaptic(8);
    onSelectTab(id);
  };

  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-3 left-3.5 right-3.5 z-40 pb-safe"
    >
      <div className="glass-tab-capsule rounded-full p-1.5 relative">
        <div className="relative z-10 grid grid-cols-5 items-center">
          {TABS.map(({ id, label, icon: Icon }) => {
            const isActive = activeTab === id;
            return (
              <motion.button
                key={id}
                type="button"
                onClick={() => handleTap(id)}
                whileTap={reducedMotion ? undefined : { scale: 0.92 }}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center min-h-[52px] rounded-full transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 ${
                  isActive
                    ? 'text-[#0b1024] dark:text-white'
                    : 'text-slate-700 dark:text-white/65 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                {isActive && (
                  <motion.div
                    layoutId="activeTabGlassLens"
                    transition={
                      reducedMotion
                        ? { duration: 0.14 }
                        : { type: 'spring', stiffness: 420, damping: 28, mass: 0.78 }
                    }
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full pointer-events-none overflow-hidden"
                  >
                    <motion.div
                      key={stretchKey}
                      initial={reducedMotion ? false : { scaleX: 1.24, scaleY: 0.88 }}
                      animate={{ scaleX: 1, scaleY: 1 }}
                      transition={
                        reducedMotion
                          ? { duration: 0.12 }
                          : { type: 'spring', stiffness: 360, damping: 22 }
                      }
                      className="w-full h-full rounded-full bg-white/75 dark:bg-white/24 border border-white/85 dark:border-white/55 shadow-[0_8px_24px_-6px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.9),inset_0_-1px_0_rgba(255,255,255,0.3)]"
                    />
                  </motion.div>
                )}

                <motion.span
                  animate={
                    reducedMotion
                      ? undefined
                      : isActive
                        ? { scale: 1.14, y: -1 }
                        : { scale: 1, y: 0 }
                  }
                  transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                  className="relative z-10"
                >
                  <Icon className="w-[21px] h-[21px]" weight={isActive ? 'fill' : 'duotone'} />
                </motion.span>
                <span className="relative z-10 text-[10px] font-bold mt-0.5 leading-none whitespace-nowrap">
                  {label}
                </span>
                {id === 'bookings' && pendingBookingCount > 0 ? (
                  <span
                    aria-label={`${pendingBookingCount} active bookings`}
                    className="absolute top-1 right-2 z-20 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[10px] font-extrabold flex items-center justify-center tabular-nums shadow-sm border border-white/80"
                  >
                    {pendingBookingCount}
                  </span>
                ) : null}
              </motion.button>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
