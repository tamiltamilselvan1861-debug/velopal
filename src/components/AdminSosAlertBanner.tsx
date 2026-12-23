import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Bell,
  CaretLeft,
  CaretRight,
  Check,
  Copy,
  MapPin,
  Minus,
  PhoneCall,
  ShieldWarning,
  SpeakerHigh,
  SpeakerSlash,
  Warning,
} from '@phosphor-icons/react';
import { useVeloPal } from '../context/VeloPalContext';
import {
  hasUnlockedAdminAlerts,
  playAdminSirenTone,
  showAdminSosBrowserNotification,
  unlockAdminEmergencyAlerts,
} from '../services/sosNotifier';
import type { LiveLocationDoc, SosAlert } from '../types/velopal';
import {
  formatRelativeSecondsAgo,
  formatTimeSinceLabel,
  isSosLocationStale,
  resolveUpiApprovalState,
} from '../utils/velopalLogic';
import { GreenVerifiedTick } from './GreenVerifiedTick';

export function AdminSosAlertBanner() {
  const {
    isAdmin,
    sosAlerts,
    adminUsers,
    bookings,
    adminLiveLocations,
    allPartnerPayouts,
    partnerKycList,
    adminUpdateSosStatus,
    pushToast,
  } = useVeloPal();

  const [muted, setMuted] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [alertsUnlocked, setAlertsUnlocked] = useState(() => hasUnlockedAdminAlerts());
  const [confirmResolveId, setConfirmResolveId] = useState<string | null>(null);
  const [resolveNote, setResolveNote] = useState('');
  const [resolving, setResolving] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const stopSirenRef = useRef<(() => void) | null>(null);
  const notifiedIdsRef = useRef<Set<string>>(new Set());

  const activeAlerts = useMemo(
    () => (isAdmin ? sosAlerts.filter((a) => a.status === 'active') : []),
    [isAdmin, sosAlerts]
  );
  const hasActive = activeAlerts.length > 0;

  useEffect(() => {
    if (activeIndex >= activeAlerts.length && activeAlerts.length > 0) {
      setActiveIndex(0);
    }
  }, [activeAlerts.length, activeIndex]);

  useEffect(() => {
    if (!hasActive || !isAdmin) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasActive, isAdmin]);

  useEffect(() => {
    const onExpand = () => setMinimized(false);
    window.addEventListener('velopal:expand-sos', onExpand);
    return () => window.removeEventListener('velopal:expand-sos', onExpand);
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    let newlyArrived = false;
    for (const alert of activeAlerts) {
      if (!notifiedIdsRef.current.has(alert.id)) {
        notifiedIdsRef.current.add(alert.id);
        newlyArrived = true;
        showAdminSosBrowserNotification(alert);
      }
    }
    if (newlyArrived) {
      setMinimized(false);
      setActiveIndex(0);
    }
  }, [activeAlerts, isAdmin]);

  useEffect(() => {
    if (!hasActive || muted) {
      if (stopSirenRef.current) {
        stopSirenRef.current();
        stopSirenRef.current = null;
      }
      return;
    }

    stopSirenRef.current = playAdminSirenTone();
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate([450, 200, 450, 200, 700]);
      } catch {
        // Ignore on unsupported desktop browsers
      }
    }

    return () => {
      if (stopSirenRef.current) {
        stopSirenRef.current();
        stopSirenRef.current = null;
      }
    };
  }, [hasActive, muted]);

  if (!isAdmin || !hasActive) return null;

  const primary = activeAlerts[Math.min(activeIndex, activeAlerts.length - 1)] || activeAlerts[0];
  const sosUser = adminUsers.find((u) => u.uid === primary.userId);
  const sosKyc = partnerKycList.find((k) => k.userId === primary.userId);
  const sosPayout = allPartnerPayouts[primary.userId] || null;
  const verifiedName = sosUser?.verifiedName || sosKyc?.verifiedName;
  const upiCheck = sosPayout
    ? resolveUpiApprovalState(sosPayout, verifiedName || primary.userName)
    : null;
  const linkedBooking = primary.bookingId
    ? bookings.find((b) => b.id === primary.bookingId)
    : undefined;
  const otherPartyLoc = primary.bookingId
    ? adminLiveLocations.find(
        (l) => l.bookingId === primary.bookingId && l.uid !== primary.userId
      )
    : undefined;

  const locationTimestamp = primary.locationUpdatedAt || primary.createdAt;
  const staleOrUnavailable =
    Boolean(primary.locationDenied) ||
    primary.latitude == null ||
    primary.longitude == null ||
    isSosLocationStale(primary.locationUpdatedAt, primary.createdAt, nowMs);

  const mapsLink =
    primary.latitude != null && primary.longitude != null
      ? `https://maps.google.com/?q=${primary.latitude},${primary.longitude}`
      : primary.mapsUrl;

  const handleUnlockAlerts = async () => {
    const res = await unlockAdminEmergencyAlerts();
    setAlertsUnlocked(true);
    pushToast(
      res.notificationPermission === 'granted'
        ? 'Emergency audio and desktop alerts enabled.'
        : 'Emergency audio siren enabled.',
      'success'
    );
  };

  const handleCopyLocation = async () => {
    if (!mapsLink) {
      pushToast('No live GPS link available yet.', 'warning');
      return;
    }
    try {
      await navigator.clipboard.writeText(mapsLink);
      pushToast('Live location link copied!', 'success');
    } catch {
      pushToast('Unable to copy automatically.', 'warning');
    }
  };

  const handleConfirmResolve = async () => {
    if (!confirmResolveId) return;
    setResolving(true);
    try {
      await adminUpdateSosStatus(confirmResolveId, 'resolved', resolveNote);
      setConfirmResolveId(null);
      setResolveNote('');
    } finally {
      setResolving(false);
    }
  };

  if (minimized) {
    return (
      <div className="fixed top-2 left-1/2 -translate-x-1/2 z-[100] w-[calc(100%-1.5rem)] max-w-2xl">
        <button
          type="button"
          onClick={() => setMinimized(false)}
          className="w-full rounded-[18px] bg-gradient-to-r from-rose-700 via-red-600 to-rose-700 border-2 border-white/60 text-white px-4 py-3 shadow-2xl flex items-center justify-between gap-3 cursor-pointer animate-pulse"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldWarning size={20} weight="fill" className="shrink-0" />
            <span className="text-xs sm:text-sm font-extrabold truncate">
              LIVE SOS ({activeAlerts.length}): {primary.userName} ·{' '}
              {formatTimeSinceLabel(primary.createdAt, nowMs)}
            </span>
          </div>
          <span className="text-[11px] font-extrabold bg-white text-rose-700 px-3 py-1 rounded-full shrink-0">
            Expand
          </span>
        </button>
      </div>
    );
  }

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="admin-sos-title"
      className="fixed inset-0 z-[100] bg-rose-950/78 backdrop-blur-[16px] text-white p-3 sm:p-6 flex items-start sm:items-center justify-center overflow-y-auto"
    >
      <div className="w-full max-w-2xl rounded-[32px] bg-gradient-to-br from-rose-600/72 via-red-700/78 to-rose-950/88 backdrop-blur-[18px] border border-rose-200/55 shadow-[0_28px_72px_-12px_rgba(225,29,72,0.68),inset_0_1px_0_rgba(255,255,255,0.55)] p-4 sm:p-6 space-y-4 animate-glass-modal-enter my-auto">
        {/* Header Bar */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-white/20 border border-white/35 flex items-center justify-center animate-pulse shrink-0">
              <ShieldWarning size={28} weight="fill" className="text-white" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="admin-sos-title" className="text-lg sm:text-2xl font-extrabold tracking-tight">
                  {activeAlerts.length > 1
                    ? `${activeAlerts.length} active emergencies`
                    : 'LIVE EMERGENCY SOS'}
                </h2>
                <span className="px-2.5 py-0.5 rounded-full bg-white text-rose-700 text-[11px] font-extrabold tabular-nums">
                  {formatTimeSinceLabel(primary.createdAt, nowMs)}
                </span>
              </div>
              <p className="text-xs text-rose-100/90 mt-0.5">
                Immediate safety intervention required
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!alertsUnlocked && (
              <button
                type="button"
                onClick={handleUnlockAlerts}
                className="min-h-[38px] px-3 rounded-xl bg-amber-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Bell size={14} weight="fill" />
                Enable emergency alerts
              </button>
            )}
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? 'Unmute siren' : 'Mute siren'}
              className="w-10 h-10 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
            >
              {muted ? <SpeakerSlash size={18} weight="bold" /> : <SpeakerHigh size={18} weight="bold" />}
            </button>
            <button
              type="button"
              onClick={() => setMinimized(true)}
              aria-label="Minimize SOS alert"
              className="min-h-[38px] px-3 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Minus size={14} weight="bold" />
              Minimize
            </button>
          </div>
        </div>

        {/* Multi-Alert Stack Switcher */}
        {activeAlerts.length > 1 && (
          <div className="rounded-2xl bg-black/30 border border-white/20 px-3 py-2 flex items-center justify-between gap-2 text-xs">
            <button
              type="button"
              onClick={() =>
                setActiveIndex((prev) => (prev - 1 + activeAlerts.length) % activeAlerts.length)
              }
              className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 inline-flex items-center gap-1 font-bold cursor-pointer"
            >
              <CaretLeft size={14} weight="bold" /> Prev
            </button>
            <span className="font-extrabold tabular-nums">
              Emergency {activeIndex + 1} of {activeAlerts.length} ({primary.userName})
            </span>
            <button
              type="button"
              onClick={() => setActiveIndex((prev) => (prev + 1) % activeAlerts.length)}
              className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 inline-flex items-center gap-1 font-bold cursor-pointer"
            >
              Next <CaretRight size={14} weight="bold" />
            </button>
          </div>
        )}

        {/* User Profile & Identity Block */}
        <div className="rounded-[20px] bg-black/30 border border-white/20 p-4 space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl overflow-hidden bg-white/20 border-2 border-white/60 flex items-center justify-center font-extrabold text-sm shrink-0">
              {primary.userPhotoUrl ? (
                <img
                  src={primary.userPhotoUrl}
                  alt={primary.userName}
                  className="w-full h-full object-cover object-top"
                />
              ) : (
                primary.userName.charAt(0).toUpperCase()
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-base font-extrabold flex items-center gap-1.5 flex-wrap">
                <span>{primary.userName}</span>
                <GreenVerifiedTick
                  verified={Boolean(primary.userVerified || sosUser?.partnerStatus === 'approved')}
                  size="md"
                />
                <span className="px-2 py-0.5 rounded-full bg-white/20 text-[10px] font-bold uppercase">
                  {primary.userRole}
                </span>
              </div>
              <div className="text-xs text-rose-100 mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">
                <span>Phone: {primary.userPhone || 'Not provided'}</span>
                <span>
                  Emergency Contact: <strong>{primary.contactName}</strong> ({primary.contactPhone || 'N/A'})
                </span>
              </div>
            </div>
          </div>

          {(verifiedName || sosPayout?.holderName) && (
            <div className="rounded-xl bg-black/25 px-3 py-2 text-xs flex flex-wrap items-center gap-2 border border-white/15">
              {verifiedName && (
                <span>
                  Verified ID name: <strong>{verifiedName}</strong>
                </span>
              )}
              {sosPayout?.holderName && (
                <span>
                  · UPI holder: <strong>{sosPayout.holderName}</strong>
                </span>
              )}
              {upiCheck?.match && sosPayout?.holderName && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                    upiCheck.match.status === 'match'
                      ? 'bg-emerald-500 text-white'
                      : upiCheck.match.status === 'partial'
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-rose-500 text-white'
                  }`}
                >
                  {upiCheck.match.status.toUpperCase()} {upiCheck.match.score}%
                </span>
              )}
            </div>
          )}

          {linkedBooking && (
            <div className="rounded-xl bg-black/25 px-3 py-2 text-xs space-y-0.5 border border-white/15">
              <div className="font-bold">
                Active Booking: {linkedBooking.id} · {linkedBooking.customerName} ↔ {linkedBooking.companionName}
              </div>
              <div className="text-rose-100">
                Venue: {linkedBooking.meetingPlace} ({linkedBooking.companionCity}) · {linkedBooking.date}{' '}
                {linkedBooking.timeSlot}
              </div>
              {otherPartyLoc && (
                <div className="text-emerald-300 font-semibold">
                  Other party live GPS ({otherPartyLoc.displayName}): updated{' '}
                  {formatRelativeSecondsAgo(otherPartyLoc.updatedAt)}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Live GPS Status & Leaflet Map */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold inline-flex items-center gap-1.5">
              <MapPin size={15} weight="fill" />
              Live GPS Location
            </span>
            <span className="text-rose-100 tabular-nums">
              Last updated {formatTimeSinceLabel(locationTimestamp, nowMs)}
            </span>
          </div>

          {staleOrUnavailable && (
            <div className="rounded-xl bg-amber-400/20 border border-amber-300/60 px-3 py-2 text-xs font-bold text-amber-100 flex items-center gap-2">
              <Warning size={16} weight="fill" className="text-amber-300 shrink-0" />
              <span>
                {primary.latitude == null || primary.longitude == null || primary.locationDenied
                  ? "User's location unavailable. Call the user now"
                  : "User's live location hasn't updated for over 60 seconds. Call the user now"}
              </span>
            </div>
          )}

          {primary.latitude != null && primary.longitude != null && (
            <SosLiveMap
              alert={primary}
              otherParty={otherPartyLoc}
              nowMs={nowMs}
            />
          )}
        </div>

        {/* Quick Emergency Actions */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
          <a
            href={`tel:${primary.userPhone || primary.contactPhone || '112'}`}
            className="min-h-[42px] rounded-xl bg-white text-rose-700 font-extrabold flex items-center justify-center gap-1.5 hover:bg-rose-50 px-2 text-center"
          >
            <PhoneCall size={15} weight="fill" />
            Call User
          </a>
          <a
            href={`tel:${primary.contactPhone || '112'}`}
            className="min-h-[42px] rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold flex items-center justify-center gap-1.5 px-2 text-center"
          >
            <PhoneCall size={15} weight="fill" />
            Call Contact
          </a>
          <a
            href="tel:112"
            className="min-h-[42px] rounded-xl bg-amber-400 text-slate-950 font-extrabold flex items-center justify-center gap-1.5 px-2 text-center"
          >
            <PhoneCall size={15} weight="fill" />
            Call 112
          </a>
          {mapsLink ? (
            <a
              href={mapsLink}
              target="_blank"
              rel="noreferrer"
              className="min-h-[42px] rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold flex items-center justify-center gap-1.5 px-2 text-center"
            >
              <MapPin size={15} weight="fill" />
              Google Maps
            </a>
          ) : (
            <span className="min-h-[42px] rounded-xl bg-white/10 text-white/50 font-bold flex items-center justify-center px-2 text-center">
              No Maps URL
            </span>
          )}
          <button
            type="button"
            onClick={handleCopyLocation}
            className="min-h-[42px] rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold flex items-center justify-center gap-1.5 px-2 cursor-pointer"
          >
            <Copy size={14} weight="bold" />
            Copy Link
          </button>
        </div>

        {/* Resolve Confirmation or Status Controls */}
        {confirmResolveId === primary.id ? (
          <div className="rounded-2xl bg-black/35 border border-emerald-400/50 p-3.5 space-y-2.5">
            <div className="text-xs font-extrabold text-emerald-200">
              Confirm emergency resolved? Stops user live GPS tracking.
            </div>
            <input
              type="text"
              value={resolveNote}
              onChange={(e) => setResolveNote(e.target.value)}
              placeholder="Optional resolution note (e.g. User safe with family)..."
              className="w-full h-10 px-3 rounded-xl bg-white/15 border border-white/25 text-white placeholder:text-white/60 text-xs outline-none"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmResolveId(null)}
                disabled={resolving}
                className="min-h-[38px] px-4 rounded-xl bg-white/15 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmResolve}
                disabled={resolving}
                className="min-h-[38px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
              >
                <Check size={15} weight="bold" />
                {resolving ? 'Resolving...' : 'Confirm Resolved'}
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => adminUpdateSosStatus(primary.id, 'acknowledged')}
              className="min-h-[48px] rounded-[18px] bg-amber-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-1.5 cursor-pointer hover:bg-amber-300"
            >
              Acknowledge
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmResolveId(primary.id);
                setResolveNote('');
              }}
              className="min-h-[48px] rounded-[18px] bg-emerald-500 text-white font-extrabold text-sm flex items-center justify-center gap-1.5 cursor-pointer hover:bg-emerald-400"
            >
              <Check size={17} weight="bold" />
              Resolved
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function SosLiveMap({
  alert,
  otherParty,
  nowMs,
}: {
  alert: SosAlert;
  otherParty?: LiveLocationDoc;
  nowMs: number;
}) {
  const elRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!elRef.current || mapRef.current) return;
    const center: [number, number] = [alert.latitude ?? 13.0827, alert.longitude ?? 80.2707];
    const map = L.map(elRef.current, { center, zoom: 15, scrollWheelZoom: false });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);
    const layer = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerRef.current = layer;
    const tid = window.setTimeout(() => map.invalidateSize(), 180);
    return () => {
      window.clearTimeout(tid);
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer || alert.latitude == null || alert.longitude == null) return;
    layer.clearLayers();

    const trailCoords = (alert.trail || [])
      .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng))
      .map((p) => [p.lat, p.lng] as [number, number]);

    if (trailCoords.length > 1) {
      L.polyline(trailCoords, {
        color: '#FF4D8D',
        weight: 4,
        opacity: 0.85,
        dashArray: '6 6',
      }).addTo(layer);
    }

    const avatarHtml = alert.userPhotoUrl
      ? `<img src="${alert.userPhotoUrl.replace(/"/g, '&quot;')}" style="width:100%;height:100%;object-fit:cover;border-radius:999px;" />`
      : `<span>${alert.userName.charAt(0).toUpperCase()}</span>`;

    const userIcon = L.divIcon({
      className: '',
      html: `<div style="width:38px;height:38px;border-radius:999px;background:#EF4444;border:3px solid #fff;box-shadow:0 0 18px rgba(239,68,68,0.9);color:#fff;font-weight:800;font-size:13px;display:flex;align-items:center;justify-content:center;overflow:hidden;">${avatarHtml}</div>`,
      iconSize: [38, 38],
      iconAnchor: [19, 19],
    });
    L.marker([alert.latitude, alert.longitude], { icon: userIcon })
      .bindTooltip(`${alert.userName} (${formatTimeSinceLabel(alert.locationUpdatedAt || alert.createdAt, nowMs)})`)
      .addTo(layer);

    if (otherParty) {
      const otherIcon = L.divIcon({
        className: '',
        html: `<div style="width:30px;height:30px;border-radius:999px;background:#10B981;border:2.5px solid #fff;box-shadow:0 0 12px rgba(16,185,129,0.8);color:#fff;font-weight:800;font-size:12px;display:flex;align-items:center;justify-content:center;">${otherParty.displayName.charAt(0).toUpperCase()}</div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 15],
      });
      L.marker([otherParty.lat, otherParty.lng], { icon: otherIcon })
        .bindTooltip(`Partner/Customer: ${otherParty.displayName}`)
        .addTo(layer);
    }

    const points: [number, number][] = [[alert.latitude, alert.longitude]];
    if (otherParty) points.push([otherParty.lat, otherParty.lng]);
    if (points.length === 1) {
      map.setView(points[0], 15, { animate: true });
    } else {
      map.fitBounds(points, { padding: [36, 36], maxZoom: 16 });
    }
  }, [
    alert.latitude,
    alert.longitude,
    alert.trail,
    alert.locationUpdatedAt,
    alert.createdAt,
    alert.userName,
    alert.userPhotoUrl,
    otherParty,
    nowMs,
  ]);

  return (
    <div className="w-full h-52 sm:h-60 rounded-[20px] overflow-hidden border border-white/35 bg-slate-900 z-0">
      <div ref={elRef} className="w-full h-full" />
    </div>
  );
}
