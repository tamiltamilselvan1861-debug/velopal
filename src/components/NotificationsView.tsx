import { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  BellSlash,
  CalendarCheck,
  Check,
  CheckCircle,
  CurrencyInr,
  ShieldWarning,
  Trash,
  WarningCircle,
  XCircle,
} from '@phosphor-icons/react';
import { useVeloPal } from '../context/VeloPalContext';
import type { AppNotification } from '../types/velopal';
import {
  formatRelativeSecondsAgo,
  groupNotificationsByDate,
  resolveNotificationTarget,
  type NotificationTarget,
} from '../utils/velopalLogic';
import { HoldToConfirm } from './glass';

interface NotificationsViewProps {
  onBack: () => void;
  onNavigateTarget: (target: NotificationTarget) => void;
}

function formatNotificationTime(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return 'just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 24 * 60 * 60) {
    return formatRelativeSecondsAgo(iso);
  }
  return new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function getNotificationVisual(type: AppNotification['type']) {
  switch (type) {
    case 'kyc_approved':
      return {
        gradient: 'from-emerald-500 to-teal-400',
        shadow: 'shadow-emerald-500/25',
        Icon: CheckCircle,
      };
    case 'kyc_rejected':
    case 'kyc_revoked':
      return {
        gradient: 'from-rose-500 to-orange-400',
        shadow: 'shadow-rose-500/25',
        Icon: XCircle,
      };
    case 'payout_paid':
      return {
        gradient: 'from-violet-600 to-pink-500',
        shadow: 'shadow-violet-500/25',
        Icon: CurrencyInr,
      };
    case 'payment_submitted':
      return {
        gradient: 'from-cyan-500 to-blue-500',
        shadow: 'shadow-cyan-500/25',
        Icon: CurrencyInr,
      };
    case 'safety_alert':
      return {
        gradient: 'from-rose-600 to-pink-500',
        shadow: 'shadow-rose-500/30',
        Icon: ShieldWarning,
      };
    case 'info':
    default:
      return {
        gradient: 'from-indigo-500 to-sky-400',
        shadow: 'shadow-indigo-500/25',
        Icon: CalendarCheck,
      };
  }
}

export function NotificationsView({ onBack, onNavigateTarget }: NotificationsViewProps) {
  const {
    isAdmin,
    sosAlerts,
    notifications,
    unreadNotificationCount,
    markNotificationRead,
    markNotificationsRead,
    deleteNotifications,
  } = useVeloPal();

  const activeAdminSos = useMemo(
    () => (isAdmin ? sosAlerts.filter((a) => a.status === 'active') : []),
    [isAdmin, sosAlerts]
  );

  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [swipedId, setSwipedId] = useState<string | null>(null);
  const [confirmDeleteIds, setConfirmDeleteIds] = useState<string[] | null>(null);

  const swipeStartRef = useRef<{ id: string; x: number; y: number; moved: boolean } | null>(null);
  const suppressTapRef = useRef(false);

  const groups = useMemo(
    () => groupNotificationsByDate(notifications, filter),
    [notifications, filter]
  );

  const visibleIds = useMemo(
    () => groups.flatMap((g) => g.items.map((n) => n.id)),
    [groups]
  );

  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));

  const toggleSelectMode = () => {
    setSelecting((prev) => {
      const next = !prev;
      setSelectedIds([]);
      setSwipedId(null);
      return next;
    });
  };

  const toggleCardSelected = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(visibleIds);
    }
  };

  const handleBulkMarkRead = async () => {
    if (selectedIds.length === 0) return;
    await markNotificationsRead(selectedIds);
    setSelecting(false);
    setSelectedIds([]);
  };

  const handleConfirmDelete = () => {
    if (!confirmDeleteIds || confirmDeleteIds.length === 0) return;
    const ids = confirmDeleteIds;
    setConfirmDeleteIds(null);
    setSwipedId(null);
    setSelectedIds([]);
    setSelecting(false);
    deleteNotifications(ids);
  };

  const handleCardTap = async (notif: AppNotification) => {
    if (suppressTapRef.current) {
      suppressTapRef.current = false;
      return;
    }
    if (selecting) {
      toggleCardSelected(notif.id);
      return;
    }
    if (swipedId === notif.id) {
      setSwipedId(null);
      return;
    }
    if (!notif.read) {
      void markNotificationRead(notif.id);
    }
    onNavigateTarget(resolveNotificationTarget(notif));
  };

  const selectedCount = selectedIds.length;

  return (
    <div className="space-y-4 w-full pb-24 md:pb-10 animate-spring-in">
      {/* Top Bar: Back + Title + Select / Cancel */}
      <div className="glass-panel rounded-[22px] px-3.5 py-3 flex items-center justify-between gap-2 w-full">
        {!selecting ? (
          <>
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={onBack}
                aria-label="Back"
                className="w-10 h-10 rounded-[14px] glass-subtle flex items-center justify-center text-slate-800 dark:text-slate-100 shrink-0 cursor-pointer hover:bg-white/60 dark:hover:bg-white/10"
              >
                <ArrowLeft className="w-4 h-4" weight="bold" />
              </button>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white truncate">
                  Notifications
                </h1>
              </div>
            </div>

            <button
              type="button"
              onClick={toggleSelectMode}
              disabled={visibleIds.length === 0}
              className="glass-btn min-h-[38px] px-3.5 rounded-full glass-subtle text-xs font-bold text-[#7C5CFF] dark:text-[#c7bcff] disabled:opacity-45 shrink-0 cursor-pointer"
            >
              Select
            </button>
          </>
        ) : (
          <>
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={toggleSelectMode}
                className="glass-btn min-h-[38px] px-3 rounded-full glass-subtle text-xs font-bold text-slate-800 dark:text-slate-100 shrink-0 cursor-pointer"
              >
                Cancel
              </button>
              <span className="text-sm font-extrabold text-slate-900 dark:text-white tabular-nums truncate">
                {selectedCount} selected
              </span>
            </div>

            <button
              type="button"
              onClick={handleToggleSelectAll}
              className="glass-btn min-h-[38px] px-3.5 rounded-full glass-subtle text-xs font-bold text-[#7C5CFF] dark:text-[#c7bcff] shrink-0 cursor-pointer"
            >
              {allVisibleSelected ? 'Deselect all' : 'Select all'}
            </button>
          </>
        )}
      </div>

      {/* Filter Chips */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setFilter('all');
            setSelectedIds([]);
            setSwipedId(null);
          }}
          className={`min-h-[38px] px-4 rounded-full text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 ${
            filter === 'all'
              ? 'btn-gradient-primary'
              : 'glass-panel text-slate-700 dark:text-slate-200'
          }`}
        >
          All
          <span className="tabular-nums opacity-85">({notifications.length})</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setFilter('unread');
            setSelectedIds([]);
            setSwipedId(null);
          }}
          className={`min-h-[38px] px-4 rounded-full text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 ${
            filter === 'unread'
              ? 'btn-gradient-primary'
              : 'glass-panel text-slate-700 dark:text-slate-200'
          }`}
        >
          Unread
          {unreadNotificationCount > 0 && (
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums ${
                filter === 'unread'
                  ? 'bg-white/25 text-white'
                  : 'bg-blue-600 text-white'
              }`}
            >
              {unreadNotificationCount}
            </span>
          )}
        </button>
      </div>

      {/* Active Emergency SOS Section for Admin */}
      {isAdmin && activeAdminSos.length > 0 && (
        <section className="space-y-2.5 w-full">
          <div className="px-1 flex items-center justify-between">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-rose-600 dark:text-rose-400">
              Active Emergency SOS ({activeAdminSos.length})
            </h2>
          </div>
          {activeAdminSos.map((alert) => (
            <button
              key={`sos-${alert.id}`}
              type="button"
              onClick={() => {
                window.dispatchEvent(new CustomEvent('velopal:expand-sos'));
                onBack();
              }}
              className="w-full text-left rounded-[22px] p-4 bg-gradient-to-r from-rose-600/20 to-red-600/15 border-2 border-rose-500/50 flex items-center justify-between gap-3 cursor-pointer"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-[14px] bg-gradient-to-br from-rose-600 to-red-500 border border-white/60 shadow-md flex items-center justify-center text-white shrink-0 animate-pulse">
                  <ShieldWarning className="w-5 h-5" weight="duotone" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <div className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                    LIVE SOS: {alert.userName} ({alert.userRole})
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-200 truncate">
                    Phone: {alert.userPhone || alert.contactPhone || 'N/A'} ·{' '}
                    {formatNotificationTime(alert.createdAt)}
                  </p>
                </div>
              </div>
              <span className="px-3 py-1 rounded-full bg-rose-600 text-white text-[11px] font-extrabold shrink-0">
                Open Live Map
              </span>
            </button>
          ))}
        </section>
      )}

      {/* Empty State */}
      {groups.length === 0 && activeAdminSos.length === 0 ? (
        <section className="glass-panel rounded-[26px] p-8 sm:p-10 text-center space-y-4 w-full">
          <div className="w-16 h-16 mx-auto rounded-[22px] bg-gradient-to-br from-[#7C5CFF] via-[#B44CFF] to-[#FF4D8D] border border-white/60 shadow-lg shadow-[#7C5CFF]/30 flex items-center justify-center text-white">
            <BellSlash className="w-8 h-8" weight="duotone" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
              {filter === 'unread' ? 'No unread notifications' : "You're all caught up"}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-sm mx-auto leading-relaxed">
              {filter === 'unread'
                ? 'Everything in your inbox has been read.'
                : 'Partner verification updates, payment confirmations, and payout alerts appear here.'}
            </p>
          </div>
          {filter === 'unread' && notifications.length > 0 && (
            <button
              type="button"
              onClick={() => setFilter('all')}
              className="btn-gradient-primary min-h-[40px] px-5 text-xs font-extrabold cursor-pointer"
            >
              View all notifications
            </button>
          )}
        </section>
      ) : (
        <div className="space-y-5 w-full">
          {groups.map((group) => (
            <section key={group.bucket} className="space-y-2.5 w-full">
              <div className="px-1 flex items-center justify-between">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {group.bucket}
                </h2>
                <span className="text-[11px] font-semibold text-slate-400 tabular-nums">
                  {group.items.length}
                </span>
              </div>

              <div className="space-y-2.5 w-full">
                {group.items.map((notif) => {
                  const visual = getNotificationVisual(notif.type);
                  const Icon = visual.Icon;
                  const isSelected = selectedIds.includes(notif.id);
                  const isSwiped = !selecting && swipedId === notif.id;

                  return (
                    <div
                      key={notif.id}
                      className="relative overflow-hidden rounded-[22px] w-full"
                    >
                      {/* Swipe-Left Delete Reveal Action */}
                      {!selecting && (
                        <div className="absolute inset-y-0 right-0 w-[96px] flex items-center justify-end pr-2.5 bg-gradient-to-l from-rose-600/95 to-rose-500/85 rounded-[22px]">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteIds([notif.id]);
                            }}
                            aria-label={`Delete notification ${notif.title}`}
                            className="inline-flex flex-col items-center justify-center gap-1 px-3 py-2 text-white text-[11px] font-extrabold cursor-pointer"
                          >
                            <Trash className="w-4 h-4" weight="bold" />
                            Delete
                          </button>
                        </div>
                      )}

                      {/* Foreground Glass Notification Card */}
                      <div
                        style={{
                          transform: isSwiped ? 'translate3d(-96px, 0, 0)' : 'translate3d(0, 0, 0)',
                        }}
                        onPointerDown={(e) => {
                          if (selecting) return;
                          swipeStartRef.current = {
                            id: notif.id,
                            x: e.clientX,
                            y: e.clientY,
                            moved: false,
                          };
                        }}
                        onPointerMove={(e) => {
                          const start = swipeStartRef.current;
                          if (!start || start.id !== notif.id || selecting) return;
                          const dx = e.clientX - start.x;
                          const dy = Math.abs(e.clientY - start.y);
                          if (Math.abs(dx) > 12 && Math.abs(dx) > dy) {
                            start.moved = true;
                          }
                          if (dx < -48 && dy < 40) {
                            suppressTapRef.current = true;
                            setSwipedId(notif.id);
                          } else if (dx > 36 && dy < 40 && swipedId === notif.id) {
                            suppressTapRef.current = true;
                            setSwipedId(null);
                          }
                        }}
                        onPointerUp={() => {
                          swipeStartRef.current = null;
                        }}
                        onPointerCancel={() => {
                          swipeStartRef.current = null;
                        }}
                        className={`relative z-10 transition-transform duration-200 ease-out touch-pan-y rounded-[22px] ${
                          notif.read
                            ? 'glass-panel'
                            : 'glass-panel-strong !border-blue-500/45 dark:!border-blue-400/45'
                        }`}
                      >
                        <div className="p-4 flex items-start gap-3">
                          {selecting && (
                            <button
                              type="button"
                              role="checkbox"
                              aria-checked={isSelected}
                              aria-label={`Select ${notif.title}`}
                              onClick={() => toggleCardSelected(notif.id)}
                              className={`mt-1 w-6 h-6 rounded-[8px] border-2 flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                                isSelected
                                  ? 'bg-[#7C5CFF] border-[#7C5CFF] text-white'
                                  : 'border-slate-400/70 dark:border-slate-500 bg-white/50 dark:bg-white/5'
                              }`}
                            >
                              {isSelected && <Check className="w-3.5 h-3.5" weight="bold" />}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => void handleCardTap(notif)}
                            className="flex-1 min-w-0 flex items-start gap-3 text-left cursor-pointer"
                          >
                            <div
                              className={`w-10 h-10 rounded-[14px] bg-gradient-to-br ${visual.gradient} ${visual.shadow} border border-white/60 shadow-md flex items-center justify-center text-white shrink-0`}
                            >
                              <Icon className="w-5 h-5" weight="duotone" />
                            </div>

                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  {!notif.read && (
                                    <span
                                      aria-label="Unread"
                                      className="w-2.5 h-2.5 rounded-full bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.7)] shrink-0"
                                    />
                                  )}
                                  <span
                                    className={`text-sm truncate ${
                                      notif.read
                                        ? 'font-bold text-slate-800 dark:text-slate-100'
                                        : 'font-extrabold text-slate-950 dark:text-white'
                                    }`}
                                  >
                                    {notif.title}
                                  </span>
                                </div>
                                <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-400 shrink-0 tabular-nums pt-0.5">
                                  {formatNotificationTime(notif.createdAt)}
                                </span>
                              </div>

                              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                                {notif.message}
                              </p>

                              {notif.reason && (
                                <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-300">
                                  Note: {notif.reason}
                                </p>
                              )}
                            </div>
                          </button>

                          {!selecting && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDeleteIds([notif.id]);
                              }}
                              aria-label={`Delete ${notif.title}`}
                              className="w-8 h-8 rounded-[10px] glass-subtle flex items-center justify-center text-slate-400 hover:text-rose-600 dark:hover:text-rose-300 shrink-0 cursor-pointer"
                            >
                              <Trash className="w-3.5 h-3.5" weight="bold" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Selection Mode Bottom Floating Glass Action Bar */}
      {selecting && (
        <div className="fixed bottom-24 md:bottom-6 left-4 right-4 max-w-xl mx-auto z-40 glass-panel-strong rounded-[22px] p-3 flex items-center justify-between gap-2.5 shadow-xl animate-spring-in">
          <button
            type="button"
            disabled={selectedCount === 0}
            onClick={() => void handleBulkMarkRead()}
            className="glass-btn flex-1 min-h-[42px] px-4 rounded-[14px] glass-subtle text-xs font-extrabold text-slate-900 dark:text-white inline-flex items-center justify-center gap-1.5 disabled:opacity-45 cursor-pointer"
          >
            <Bell className="w-4 h-4 text-[#7C5CFF] dark:text-[#c7bcff]" weight="duotone" />
            Mark as read
          </button>

          <button
            type="button"
            disabled={selectedCount === 0}
            onClick={() => setConfirmDeleteIds(selectedIds)}
            className="glass-btn flex-1 min-h-[42px] px-4 rounded-[14px] bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 disabled:opacity-45 cursor-pointer"
          >
            <Trash className="w-4 h-4" weight="bold" />
            Delete ({selectedCount})
          </button>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {confirmDeleteIds && confirmDeleteIds.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-delete-notifs-title"
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-sm flex items-center justify-center p-4 animate-backdrop-fade"
        >
          <div className="glass-panel-strong rounded-[26px] p-5 max-w-sm w-full space-y-4 shadow-2xl animate-glass-modal-enter">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-[14px] bg-gradient-to-br from-rose-500 to-orange-400 border border-white/55 flex items-center justify-center text-white shrink-0">
                <WarningCircle className="w-5 h-5" weight="duotone" />
              </div>
              <div className="space-y-1">
                <h3
                  id="confirm-delete-notifs-title"
                  className="text-base font-extrabold text-slate-900 dark:text-white"
                >
                  {confirmDeleteIds.length === 1
                    ? 'Delete notification?'
                    : `Delete ${confirmDeleteIds.length} notifications?`}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  You will have 5 seconds to undo before it is permanently removed.
                </p>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteIds(null)}
                className="glass-btn min-h-[44px] px-4 rounded-full glass-subtle text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer shrink-0"
              >
                Cancel
              </button>
              <HoldToConfirm
                size="sm"
                durationMs={1200}
                icon={<Trash className="w-4 h-4 shrink-0" weight="bold" />}
                label={
                  confirmDeleteIds.length === 1
                    ? 'Hold to delete'
                    : `Hold to delete (${confirmDeleteIds.length})`
                }
                holdingLabel="Keep holding…"
                successLabel="Deleted"
                keyboardAltLabel="Confirm delete notifications"
                onConfirm={handleConfirmDelete}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
