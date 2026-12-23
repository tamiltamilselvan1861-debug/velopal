import { useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { AdminDashboardView } from './components/AdminDashboardView';
import { AdminSosAlertBanner } from './components/AdminSosAlertBanner';
import { AuthModal } from './components/AuthModal';
import { BookingPaymentModal } from './components/BookingPaymentModal';
import { BottomTabBar } from './components/BottomTabBar';
import { BookingsView } from './components/BookingsView';
import { ChatView } from './components/ChatView';
import { CompanionDetailModal } from './components/CompanionDetailModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FirstRunLoginScreen } from './components/FirstRunLoginScreen';
import { HeaderBar } from './components/HeaderBar';
import { HomeView } from './components/HomeView';
import { LiquidBackground } from './components/LiquidBackground';
import { NotificationsView } from './components/NotificationsView';
import { OfflineBanner } from './components/OfflineBanner';
import { OnboardingFlow } from './components/OnboardingFlow';
import { OnboardingModal } from './components/OnboardingModal';
import { ProfileView } from './components/ProfileView';
import { SafetySosModal } from './components/SafetySosModal';
import { SearchView } from './components/SearchView';
import { SplashScreen } from './components/SplashScreen';
import { TripShareView } from './components/TripShareView';
import { VeloPalProvider, useVeloPal } from './context/VeloPalContext';
import type { AdminPageId, Booking, CompanionProfile, ProfileSubPage, TabId } from './types/velopal';
import {
  PARTNER_ONLY_SUBPAGES,
  resolveProfileSubPageAccess,
  type NotificationTarget,
} from './utils/velopalLogic';

const VALID_PROFILE_PAGES: ProfileSubPage[] = [
  'menu',
  'partner_dashboard',
  'wallet',
  'edit_listing',
  'id_verification',
  'terms',
  'emergency_contact',
];

function getRequestedProfilePage(): ProfileSubPage | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const qp = (params.get('page') || params.get('profile') || '').toLowerCase() as ProfileSubPage;
  if (VALID_PROFILE_PAGES.includes(qp) && qp !== 'menu') return qp;
  const hash = window.location.hash.replace(/^#/, '').toLowerCase() as ProfileSubPage;
  if (VALID_PROFILE_PAGES.includes(hash) && hash !== 'menu') return hash;
  return null;
}

function clearProfilePageUrl() {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  url.searchParams.delete('page');
  url.searchParams.delete('profile');
  const hash = url.hash.replace(/^#/, '').toLowerCase() as ProfileSubPage;
  if (VALID_PROFILE_PAGES.includes(hash)) {
    url.hash = '';
  }
  window.history.replaceState({}, '', url.pathname + url.search + url.hash);
}

function isAdminUrlRequested(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return (
    window.location.hash.toLowerCase() === '#admin' ||
    params.get('view') === 'admin' ||
    params.get('admin') === '1'
  );
}

function clearAdminUrl() {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  url.searchParams.delete('view');
  url.searchParams.delete('admin');
  if (url.hash.toLowerCase() === '#admin') {
    url.hash = '';
  }
  window.history.replaceState({}, '', url.pathname + url.search + url.hash);
}

function VeloPalShell() {
  const {
    profile,
    authReady,
    isAuthenticated,
    isAdmin,
    firstRunDone,
    completeFirstRun,
    signInGoogle,
    termsAccepted,
    acceptTermsAndAge,
    bookings,
    unreadNotificationCount,
    pendingDeleteUndo,
    undoDeleteNotifications,
    dismissUndoDelete,
    toasts,
    dismissToast,
    switchRole,
    effectivePartnerStatus,
    pushToast,
  } = useVeloPal();

  const isAutostart =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  const [splashDone, setSplashDone] = useState<boolean>(isAutostart);
  const [firstRunStep, setFirstRunStep] = useState<'onboarding' | 'login' | 'done'>(() =>
    isAutostart || firstRunDone ? 'done' : 'onboarding'
  );

  const [activeTab, setActiveTab] = useState<TabId>(() =>
    getRequestedProfilePage() ? 'profile' : 'home'
  );
  const [profileSubPage, setProfileSubPage] = useState<ProfileSubPage>('menu');
  const [showAdmin, setShowAdmin] = useState<boolean>(() => isAdminUrlRequested());
  const [adminInitialPage, setAdminInitialPage] = useState<AdminPageId>('catalog');
  const [showNotifications, setShowNotifications] = useState<boolean>(false);
  const [searchActivity, setSearchActivity] = useState('All');
  const [searchSavedOnly, setSearchSavedOnly] = useState(false);
  const [selectedCompanion, setSelectedCompanion] = useState<CompanionProfile | null>(null);
  const [bookingCompanion, setBookingCompanion] = useState<CompanionProfile | null>(null);
  const [paymentBooking, setPaymentBooking] = useState<Booking | null>(null);
  const [chatBookingId, setChatBookingId] = useState<string | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [sosOpen, setSosOpen] = useState(false);

  // Guard direct URL and back-navigation to partner sub-pages
  useEffect(() => {
    const syncProfileRoute = () => {
      const requested = getRequestedProfilePage();
      if (!requested) return;
      const access = resolveProfileSubPageAccess(requested, profile.role, effectivePartnerStatus);
      setActiveTab('profile');
      if (!access.allowed) {
        setProfileSubPage('menu');
        clearProfilePageUrl();
        if (authReady && access.message) pushToast(access.message, 'warning');
      } else {
        setProfileSubPage(requested);
      }
    };
    syncProfileRoute();
    window.addEventListener('hashchange', syncProfileRoute);
    window.addEventListener('popstate', syncProfileRoute);
    return () => {
      window.removeEventListener('hashchange', syncProfileRoute);
      window.removeEventListener('popstate', syncProfileRoute);
    };
  }, [authReady, profile.role, effectivePartnerStatus, pushToast]);

  // Immediately lock and redirect out of partner sub-pages if role switches or approval is revoked
  useEffect(() => {
    if (!PARTNER_ONLY_SUBPAGES.includes(profileSubPage)) return;
    const access = resolveProfileSubPageAccess(profileSubPage, profile.role, effectivePartnerStatus);
    if (!access.allowed) {
      setProfileSubPage('menu');
      clearProfilePageUrl();
    }
  }, [profileSubPage, profile.role, effectivePartnerStatus]);

  // Strict admin route guard: redirect non-admins immediately if they open #admin or ?view=admin
  useEffect(() => {
    const syncHash = () => {
      if (isAdminUrlRequested()) {
        if (isAdmin) {
          setShowAdmin(true);
        } else if (authReady) {
          setShowAdmin(false);
          clearAdminUrl();
          setActiveTab('home');
        }
      }
    };
    syncHash();
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, [authReady, isAdmin]);

  useEffect(() => {
    if (authReady && showAdmin && !isAdmin) {
      setShowAdmin(false);
      clearAdminUrl();
      setActiveTab('home');
    }
  }, [authReady, showAdmin, isAdmin]);

  const pendingBookingCount = bookings.filter((b) =>
    ['pending', 'accepted', 'confirmed'].includes(b.status)
  ).length;

  const handleSelectTab = (tab: TabId) => {
    setShowAdmin(false);
    setShowNotifications(false);
    clearAdminUrl();
    clearProfilePageUrl();
    if (tab === 'profile') setProfileSubPage('menu');
    if (tab === 'search') setSearchSavedOnly(false);
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenNotifications = () => {
    if (!isAuthenticated) {
      setAuthOpen(true);
      return;
    }
    setShowAdmin(false);
    clearAdminUrl();
    setShowNotifications(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigateNotificationTarget = (target: NotificationTarget) => {
    setShowNotifications(false);
    if (target.adminPage && isAdmin) {
      setAdminInitialPage(target.adminPage);
      setShowAdmin(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setShowAdmin(false);
    setAdminInitialPage('catalog');
    clearAdminUrl();
    if (target.openSos) {
      setSosOpen(true);
    }
    if (target.tab === 'profile' && target.profileSubPage) {
      const access = resolveProfileSubPageAccess(
        target.profileSubPage,
        profile.role,
        effectivePartnerStatus
      );
      setActiveTab('profile');
      setProfileSubPage(access.allowed ? target.profileSubPage : 'menu');
    } else {
      setActiveTab(target.tab);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBecomePartner = async () => {
    await switchRole('companion');
    setShowAdmin(false);
    setShowNotifications(false);
    clearAdminUrl();
    setProfileSubPage('id_verification');
    setActiveTab('profile');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const tripToken =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('trip')?.trim() || ''
      : '';

  if (tripToken) {
    return <TripShareView token={tripToken} />;
  }

  const inFirstRunFlow = !splashDone || (!firstRunDone && firstRunStep !== 'done');

  return (
    <div className="min-h-screen flex flex-col relative">
      <LiquidBackground />

      {!inFirstRunFlow && (
        <motion.div
          initial={{ scale: 0.92, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 280, damping: 28 }}
          className="flex-1 flex flex-col origin-center"
        >
          <div className="relative z-10 flex-1 flex flex-col">
            <HeaderBar
              activeTab={activeTab}
              onSelectTab={handleSelectTab}
              isAuthenticated={isAuthenticated}
              userName={profile.displayName}
              unreadNotificationCount={unreadNotificationCount}
              notificationsOpen={showNotifications}
              onOpenNotifications={handleOpenNotifications}
              onOpenAuth={() => setAuthOpen(true)}
              onOpenSos={() => setSosOpen(true)}
            />

            <OfflineBanner />

            <main className="flex-1 w-full max-w-6xl mx-auto px-4 md:px-6 pt-4 md:pt-6 pb-28 md:pb-12 overflow-x-clip">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={showNotifications ? 'notifications' : showAdmin ? `admin-${adminInitialPage}` : activeTab}
                  initial={{ opacity: 0, x: 14 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -14 }}
                  transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                >
              {showNotifications && isAuthenticated ? (
                <NotificationsView
                  onBack={() => setShowNotifications(false)}
                  onNavigateTarget={handleNavigateNotificationTarget}
                />
              ) : showAdmin && isAdmin ? (
                <AdminDashboardView
                  initialPage={adminInitialPage}
                  onBack={() => {
                    setShowAdmin(false);
                    setAdminInitialPage('catalog');
                    clearAdminUrl();
                  }}
                />
              ) : activeTab === 'home' ? (
                <HomeView
                  onSelectActivity={(act) => {
                    setSearchSavedOnly(false);
                    setSearchActivity(act);
                    handleSelectTab('search');
                  }}
                  onSelectCompanion={(c) => setSelectedCompanion(c)}
                  onExploreAll={() => {
                    setSearchSavedOnly(false);
                    handleSelectTab('search');
                  }}
                  onOpenSaved={() => {
                    setSearchSavedOnly(true);
                    setShowAdmin(false);
                    setShowNotifications(false);
                    setActiveTab('search');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onOpenSos={() => setSosOpen(true)}
                  onBecomePartner={handleBecomePartner}
                />
              ) : activeTab === 'search' ? (
                <SearchView
                  initialActivity={searchActivity}
                  initialSavedOnly={searchSavedOnly}
                  onSelectCompanion={(c) => setSelectedCompanion(c)}
                />
              ) : activeTab === 'bookings' ? (
                <BookingsView
                  onOpenChat={(id) => {
                    setChatBookingId(id);
                    handleSelectTab('chat');
                  }}
                  onOpenPayment={(b) => setPaymentBooking(b)}
                  onBrowse={() => handleSelectTab('search')}
                />
              ) : activeTab === 'chat' ? (
                <ChatView initialBookingId={chatBookingId} />
              ) : (
                <ProfileView
                  subPage={profileSubPage}
                  onChangeSubPage={(next) => {
                    setProfileSubPage(next);
                    if (typeof window !== 'undefined') {
                      const url = new URL(window.location.href);
                      if (next === 'menu') {
                        url.searchParams.delete('page');
                        url.hash = '';
                      } else {
                        url.searchParams.set('page', next);
                      }
                      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
                    }
                  }}
                  onOpenBookings={() => handleSelectTab('bookings')}
                  onOpenAuth={() => setAuthOpen(true)}
                  onOpenSos={() => setSosOpen(true)}
                  onOpenAdmin={() => {
                    if (!isAdmin) return;
                    setShowAdmin(true);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                />
              )}
                </motion.div>
              </AnimatePresence>
            </main>

            <footer className="hidden md:block w-full max-w-6xl mx-auto px-6 pb-8 text-xs text-slate-600 dark:text-slate-300">
              <div className="flex items-center justify-between border-t border-slate-900/10 dark:border-white/10 pt-5">
                <span>VeloPal Tamil Nadu · Strictly platonic companionship for adults (18+)</span>
                <span>Public meeting places only · 15% safety & platform fee</span>
              </div>
            </footer>
          </div>

          <BottomTabBar
            activeTab={activeTab}
            onSelectTab={handleSelectTab}
            pendingBookingCount={pendingBookingCount}
          />
        </motion.div>
      )}

      {/* First-Run Experience: Splash (~2s) -> 3 Swipeable Glass Cards -> Uncluttered Login */}
      {!splashDone && <SplashScreen onFinish={() => setSplashDone(true)} />}

      {splashDone && !firstRunDone && firstRunStep === 'onboarding' && (
        <OnboardingFlow
          onComplete={() => setFirstRunStep('login')}
          onSkip={() => setFirstRunStep('login')}
        />
      )}

      {splashDone && !firstRunDone && firstRunStep === 'login' && (
        <FirstRunLoginScreen
          onContinueGoogle={async () => {
            await signInGoogle('customer');
            acceptTermsAndAge();
            completeFirstRun();
            setFirstRunStep('done');
          }}
          onContinueGuest={() => {
            acceptTermsAndAge();
            completeFirstRun();
            setFirstRunStep('done');
          }}
        />
      )}

      {/* Modals */}
      <OnboardingModal
        open={splashDone && firstRunDone && !termsAccepted}
        onAccept={acceptTermsAndAge}
      />
      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} />
      <SafetySosModal open={sosOpen} onClose={() => setSosOpen(false)} />
      <AdminSosAlertBanner />

      <CompanionDetailModal
        companion={selectedCompanion}
        onClose={() => setSelectedCompanion(null)}
        onBook={(c) => {
          setSelectedCompanion(null);
          setBookingCompanion(c);
        }}
      />

      {(bookingCompanion || paymentBooking) && (
        <BookingPaymentModal
          companion={bookingCompanion}
          existingBooking={paymentBooking}
          onClose={() => {
            setBookingCompanion(null);
            setPaymentBooking(null);
          }}
          onDone={() => {
            setBookingCompanion(null);
            setPaymentBooking(null);
            handleSelectTab('bookings');
          }}
          onOpenAuth={() => setAuthOpen(true)}
        />
      )}

      {/* Toast & 5-Second Undo Delete Stack */}
      {(toasts.length > 0 || pendingDeleteUndo) && (
        <div
          aria-live="polite"
          className="fixed bottom-24 md:bottom-6 right-4 left-4 md:left-auto md:max-w-sm z-50 flex flex-col gap-2 pointer-events-none"
        >
          {pendingDeleteUndo && (
            <div
              role="status"
              data-testid="notification-undo-toast"
              className="pointer-events-auto glass-panel-strong rounded-[18px] px-4 py-3 text-xs font-semibold text-slate-900 dark:text-white flex items-center justify-between gap-3 animate-spring-in shadow-xl border border-[#7C5CFF]/35"
            >
              <span className="leading-snug">
                {pendingDeleteUndo.count === 1
                  ? 'Notification deleted'
                  : `${pendingDeleteUndo.count} notifications deleted`}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={undoDeleteNotifications}
                  className="px-2.5 py-1 rounded-full bg-[#7C5CFF] text-white text-[11px] font-extrabold cursor-pointer hover:bg-[#6945f5]"
                >
                  Undo
                </button>
                <button
                  type="button"
                  aria-label="Close undo bar"
                  onClick={dismissUndoDelete}
                  className="text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className="pointer-events-auto glass-panel-strong rounded-[18px] px-4 py-3 text-xs font-medium text-slate-900 dark:text-white flex items-center justify-between gap-3 animate-spring-in shadow-lg"
            >
              <span className="leading-snug">{toast.text}</span>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismissToast(toast.id)}
                className="text-slate-500 hover:text-slate-900 dark:hover:text-white shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        <VeloPalProvider>
          <VeloPalShell />
        </VeloPalProvider>
      </ErrorBoundary>
    </MotionConfig>
  );
}
