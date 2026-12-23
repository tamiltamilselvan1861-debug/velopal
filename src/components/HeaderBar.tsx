import { Bell, ShieldWarning } from '@phosphor-icons/react';
import type { TabId } from '../types/velopal';
import { formatNotificationBadgeCount } from '../utils/velopalLogic';
import { VeloPalLogo } from './VeloPalLogo';

interface HeaderBarProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  isAuthenticated: boolean;
  userName: string;
  unreadNotificationCount: number;
  notificationsOpen?: boolean;
  onOpenNotifications: () => void;
  onOpenAuth: () => void;
  onOpenSos: () => void;
}

const NAV_ITEMS: { id: TabId; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'search', label: 'Search' },
  { id: 'bookings', label: 'Bookings' },
  { id: 'chat', label: 'Chat' },
  { id: 'profile', label: 'Profile' },
];

export function HeaderBar({
  activeTab,
  onSelectTab,
  isAuthenticated,
  userName,
  unreadNotificationCount,
  notificationsOpen = false,
  onOpenNotifications,
  onOpenAuth,
  onOpenSos,
}: HeaderBarProps) {
  const badgeLabel = formatNotificationBadgeCount(unreadNotificationCount);

  return (
    <header className="sticky top-0 z-30 h-16 md:h-[72px] px-4 md:px-6 flex items-center justify-center">
      <div className="glass-header-capsule w-full max-w-6xl h-[56px] md:h-[60px] px-2.5 md:px-4 rounded-full flex items-center justify-between gap-2 md:gap-4 flex-nowrap">
        {/* Zone 1: Official 36px logo tile + wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          aria-label="VeloPal Home"
          className="relative z-10 inline-flex items-center shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/80 rounded-full pr-1"
        >
          <VeloPalLogo size="sm" showWordmark />
        </button>

        {/* Zone 2: Desktop single-line nav links in subtle clear-glass track */}
        <nav aria-label="Main navigation" className="relative z-10 hidden md:flex items-center gap-1 p-1 rounded-full glass-segmented-track">
          {NAV_ITEMS.map((item) => {
            const active = !notificationsOpen && activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative px-4 py-1.5 rounded-full text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-all duration-200 ${
                  active
                    ? 'bg-white text-[#0b1024] font-extrabold shadow-md shadow-black/15'
                    : 'text-slate-800 dark:text-white/80 hover:text-slate-950 dark:hover:text-white hover:bg-white/20 dark:hover:bg-white/10'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Round clear-glass bell + round red clear-glass SOS button */}
        <div className="relative z-10 flex items-center gap-2 shrink-0 flex-nowrap">
          {isAuthenticated && (
            <button
              type="button"
              onClick={onOpenNotifications}
              aria-label={
                badgeLabel
                  ? `Open Notifications (${unreadNotificationCount} unread)`
                  : 'Open Notifications'
              }
              data-testid="header-notifications-btn"
              className={`relative overflow-visible w-[44px] h-[44px] rounded-full glass-icon-circle flex items-center justify-center shrink-0 cursor-pointer ${
                notificationsOpen
                  ? 'ring-2 ring-white/85 bg-white/40 dark:bg-white/24 text-[#0b1024] dark:text-white'
                  : 'text-slate-900 dark:text-white'
              }`}
            >
              <Bell
                className="w-5 h-5"
                weight={notificationsOpen || unreadNotificationCount > 0 ? 'fill' : 'duotone'}
              />
              {badgeLabel && (
                <span
                  data-testid="header-notifications-badge"
                  className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-extrabold leading-none flex items-center justify-center shadow-md border border-white/85 tabular-nums"
                >
                  {badgeLabel}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSos}
            aria-label="Open SOS Safety Center"
            title="SOS Safety"
            data-testid="header-sos-btn"
            className={`${
              isAuthenticated ? 'inline-flex' : 'inline-flex md:hidden'
            } sos-glass-btn w-[44px] h-[44px] rounded-full items-center justify-center text-white shrink-0 cursor-pointer`}
          >
            <ShieldWarning className="w-5 h-5" weight="fill" />
          </button>

          {!isAuthenticated && (
            <button
              type="button"
              onClick={onOpenAuth}
              className="hidden md:inline-flex btn-white-pill items-center justify-center h-[44px] px-5 text-xs font-extrabold whitespace-nowrap shrink-0 cursor-pointer"
              title={userName || 'Sign In'}
            >
              Sign In
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
