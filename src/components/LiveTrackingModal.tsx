import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  CheckCircle,
  Flag,
  MapPin,
  NavigationArrow,
  ShareNetwork,
  ShieldWarning,
  StopCircle,
  Warning,
  WhatsappLogo,
  WifiSlash,
  X,
} from '@phosphor-icons/react';
import { collection, doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { findVenueByName } from '../config/appConfig';
import { useVeloPal } from '../context/VeloPalContext';
import { db } from '../services/firebase';
import { requestLocationPermissionTest, useAppPermissions } from '../services/mediaPermissions';
import type { Booking, LiveLocationDoc } from '../types/velopal';
import {
  formatArrivingLabel,
  formatDistanceLabel,
  formatRelativeSecondsAgo,
  getPermissionErrorDetail,
  getTrackingWindowState,
  haversineDistanceMeters,
  isFarFromVenueAlert,
  isLocationStale,
  shouldSendTrackingUpdate,
  shouldSkipPermissionPreCheck,
  type PermissionErrorDetail,
} from '../utils/velopalLogic';
import { LiquidCopy, ShareBloom } from './glass';
import { PermissionPreCheckSheet } from './PermissionPreCheckSheet';

interface LiveTrackingModalProps {
  booking: Booking | null;
  onClose: () => void;
}

export function LiveTrackingModal({ booking, onClose }: LiveTrackingModalProps) {
  const {
    firebaseUser,
    profile,
    companions,
    triggerSosAlert,
    updateBookingTrackingStatus,
    createTripShareLink,
    pushToast,
  } = useVeloPal();

  const { states: permStates, refresh: refreshPermissions, markState } = useAppPermissions([
    'geolocation',
  ]);

  const [consented, setConsented] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [requestingLocation, setRequestingLocation] = useState(false);
  const [liveDocs, setLiveDocs] = useState<LiveLocationDoc[]>([]);
  const [gpsError, setGpsError] = useState('');
  const [locationErrorDetail, setLocationErrorDetail] = useState<PermissionErrorDetail | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [isHidden, setIsHidden] = useState(false);
  const [shareUrl, setShareUrl] = useState('');
  const [creatingShare, setCreatingShare] = useState(false);
  const [tick, setTick] = useState(0);

  const watchIdRef = useRef<number | null>(null);
  const lastSentRef = useRef<{ lat: number; lng: number; timestampMs: number } | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const farAlertSentRef = useRef(false);

  const myUid = firebaseUser?.uid || profile.uid;
  const venue = useMemo(
    () => (booking ? findVenueByName(booking.meetingPlace, booking.companionCity) : undefined),
    [booking]
  );
  const partnerCompanion = useMemo(
    () => (booking ? companions.find((c) => c.id === booking.companionId) : undefined),
    [booking, companions]
  );
  const partnerPhoto = partnerCompanion?.facePhoto || partnerCompanion?.photoUrl || booking?.companionPhotoUrl;

  const windowState = useMemo(
    () => (booking ? getTrackingWindowState(booking) : null),
    [booking, tick] // eslint-disable-line react-hooks/exhaustive-deps
  );

  // Refresh relative timestamps every 5s
  useEffect(() => {
    if (!booking) return;
    const id = window.setInterval(() => setTick((t) => t + 1), 5000);
    return () => window.clearInterval(id);
  }, [booking]);

  // Monitor network offline & background visibility
  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    const onVis = () => setIsHidden(document.visibilityState === 'hidden');
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  // Subscribe to bookings/{bookingId}/live
  useEffect(() => {
    if (!booking || !myUid) return;
    const unsub = onSnapshot(
      collection(db, 'bookings', booking.id, 'live'),
      (snap) => {
        const docs: LiveLocationDoc[] = snap.docs.map((d) => {
          const x = d.data();
          const updatedAt =
            (x.updatedAt as { toDate?: () => Date } | undefined)?.toDate?.()?.toISOString?.() ||
            new Date().toISOString();
          return {
            uid: d.id,
            bookingId: booking.id,
            role: x.role === 'companion' ? 'companion' : 'customer',
            displayName: String(x.displayName || 'Participant'),
            photoUrl: typeof x.photoUrl === 'string' && x.photoUrl ? x.photoUrl : undefined,
            lat: Number(x.lat || 0),
            lng: Number(x.lng || 0),
            accuracy: Number(x.accuracy || 0),
            speed: typeof x.speed === 'number' ? x.speed : null,
            status: (x.status as LiveLocationDoc['status']) || undefined,
            updatedAt,
          };
        });
        setLiveDocs(docs);
      },
      () => {}
    );
    return unsub;
  }, [booking, myUid]);

  const stopSharing = async () => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (wakeLockRef.current) {
      try {
        await wakeLockRef.current.release();
      } catch {
        // ignore
      }
      wakeLockRef.current = null;
    }
    setSharing(false);
  };

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
      wakeLockRef.current?.release().catch(() => {});
    };
  }, []);

  // Auto-stop if booking ends or leaves window
  useEffect(() => {
    if (sharing && windowState && !windowState.allowed) {
      stopSharing();
      pushToast(windowState.message, 'info');
    }
  }, [sharing, windowState, pushToast]);

  const startSharing = async () => {
    if (!booking || !firebaseUser) {
      pushToast('Please sign in first to share live location.', 'error');
      return;
    }
    if (!windowState?.allowed) {
      pushToast(windowState?.message || 'Tracking is not open yet.', 'warning');
      return;
    }
    if (!('geolocation' in navigator)) {
      setGpsError('GPS is not supported on this browser or device.');
      return;
    }
    setGpsError('');
    setLocationErrorDetail(null);
    setPermissionDenied(false);
    setConsented(true);
    setSharing(true);

    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
      };
      if (nav.wakeLock) {
        wakeLockRef.current = await nav.wakeLock.request('screen');
      }
    } catch {
      // Optional
    }

    const expiresMs = (windowState.endMs || Date.now()) + 24 * 60 * 60 * 1000;
    const myPhoto =
      booking.companionOwnerId === firebaseUser.uid ? partnerPhoto : profile.photoUrl || undefined;

    const pushCoords = async (pos: GeolocationPosition) => {
      const nowMs = Date.now();
      const { latitude, longitude, accuracy, speed } = pos.coords;
      const shouldWrite = shouldSendTrackingUpdate(lastSentRef.current, {
        lat: latitude,
        lng: longitude,
        timestampMs: nowMs,
      });
      if (!shouldWrite) return;
      lastSentRef.current = { lat: latitude, lng: longitude, timestampMs: nowMs };

      try {
        await setDoc(doc(db, 'bookings', booking.id, 'live', firebaseUser.uid), {
          uid: firebaseUser.uid,
          bookingId: booking.id,
          role: booking.companionOwnerId === firebaseUser.uid ? 'companion' : 'customer',
          displayName: profile.displayName.slice(0, 80),
          ...(myPhoto && myPhoto.length < 220000 ? { photoUrl: myPhoto } : {}),
          lat: latitude,
          lng: longitude,
          accuracy: Math.round(accuracy || 0),
          speed: typeof speed === 'number' ? Number(speed.toFixed(2)) : null,
          status: booking.trackingStatus || 'idle',
          updatedAt: serverTimestamp(),
          expiresAt: new Date(expiresMs).toISOString(),
        });

        if (booking.tripShareToken) {
          await setDoc(
            doc(db, 'trip_shares', booking.tripShareToken),
            {
              lat: latitude,
              lng: longitude,
              accuracy: Math.round(accuracy || 0),
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          ).catch(() => {});
        }
      } catch (err) {
        console.warn('Live tracking write error:', err);
      }
    };

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setGpsError('');
        setLocationErrorDetail(null);
        setPermissionDenied(false);
        markState('geolocation', 'granted');
        pushCoords(pos);
      },
      (err) => {
        const detail = getPermissionErrorDetail(err, 'location');
        setLocationErrorDetail(detail);
        if (err.code === err.PERMISSION_DENIED) {
          markState('geolocation', 'denied');
          setPermissionDenied(true);
          setGpsError(detail.message);
          stopSharing();
        } else {
          setGpsError(detail.message);
        }
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );
  };

  const handleAllowLocationAndStart = async () => {
    setGpsError('');
    setLocationErrorDetail(null);
    setPermissionDenied(false);
    setRequestingLocation(true);
    const res = await requestLocationPermissionTest();
    setRequestingLocation(false);
    if (!res.ok) {
      setLocationErrorDetail(res.error);
      if (res.error.code === 'NotAllowedError') {
        markState('geolocation', 'denied');
        setPermissionDenied(true);
      }
      setGpsError(res.error.message);
      return;
    }
    markState('geolocation', 'granted');
    await startSharing();
  };

  const handleTryLocationAgain = async () => {
    await refreshPermissions();
    await handleAllowLocationAndStart();
  };

  // Init Leaflet map after consent or whenever live docs exist
  useEffect(() => {
    if (!booking || !consented || !mapElRef.current || mapRef.current) return;
    const center: [number, number] = venue
      ? [venue.lat, venue.lng]
      : [13.0604, 80.2496];
    const map = L.map(mapElRef.current, { center, zoom: 14, scrollWheelZoom: false });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);
    const layer = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerRef.current = layer;
    window.setTimeout(() => map.invalidateSize(), 150);

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, [booking, consented, venue]);

  // Update map markers
  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    const bounds: [number, number][] = [];

    if (venue) {
      const venueIcon = L.divIcon({
        className: '',
        html: `<div style="width:30px;height:30px;border-radius:10px;background:#7C5CFF;border:2.5px solid #fff;box-shadow:0 4px 12px rgba(124,92,255,0.45);display:flex;align-items:center;justify-content:center;color:#fff;font-size:12px;font-weight:800;">P</div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 15],
      });
      L.marker([venue.lat, venue.lng], { icon: venueIcon })
        .bindTooltip(`Venue: ${venue.name}`, { direction: 'top', offset: [0, -14] })
        .addTo(layer);
      bounds.push([venue.lat, venue.lng]);
    }

    for (const loc of liveDocs) {
      const isMe = loc.uid === myUid;
      const photo = loc.photoUrl || (!isMe ? partnerPhoto : undefined);
      const borderColor = isMe ? '#06B6D4' : '#22C55E';
      const inner = photo
        ? `<img src="${photo}" alt="${loc.displayName}" style="width:100%;height:100%;object-fit:cover;border-radius:999px;" />`
        : `<span style="color:#fff;font-weight:800;font-size:12px;">${loc.displayName.charAt(0).toUpperCase()}</span>`;
      const markerIcon = L.divIcon({
        className: '',
        html: `<div style="width:36px;height:36px;border-radius:999px;background:${borderColor};border:3px solid #fff;box-shadow:0 0 14px ${borderColor}99;display:flex;align-items:center;justify-content:center;overflow:hidden;">${inner}</div>`,
        iconSize: [36, 36],
        iconAnchor: [18, 18],
      });
      L.marker([loc.lat, loc.lng], { icon: markerIcon })
        .bindTooltip(`${isMe ? 'You' : loc.displayName} (${formatRelativeSecondsAgo(loc.updatedAt)})`, {
          direction: 'top',
          offset: [0, -18],
        })
        .addTo(layer);
      bounds.push([loc.lat, loc.lng]);
    }

    if (bounds.length === 1) {
      map.setView(bounds[0], 15, { animate: true });
    } else if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 16, animate: true });
    }
  }, [liveDocs, venue, myUid, partnerPhoto, tick]);

  const myLive = liveDocs.find((d) => d.uid === myUid);
  const otherLive = liveDocs.find((d) => d.uid !== myUid);

  const distanceToVenue =
    myLive && venue ? haversineDistanceMeters(myLive.lat, myLive.lng, venue.lat, venue.lng) : null;
  const distanceBetween =
    myLive && otherLive
      ? haversineDistanceMeters(myLive.lat, myLive.lng, otherLive.lat, otherLive.lng)
      : null;

  const isFarAlert =
    distanceToVenue !== null &&
    windowState?.startMs !== null &&
    isFarFromVenueAlert(distanceToVenue, windowState?.startMs || null);

  useEffect(() => {
    if (isFarAlert && !farAlertSentRef.current && booking) {
      farAlertSentRef.current = true;
      pushToast('Safety notice: You appear more than 500m from the planned public venue.', 'warning');
    }
  }, [isFarAlert, booking, pushToast]);

  const handleSos = async () => {
    if (!booking) return;
    const coords = myLive ? { latitude: myLive.lat, longitude: myLive.lng } : undefined;
    await triggerSosAlert(coords, booking.id);
  };

  const handleArrived = async () => {
    if (!booking) return;
    await updateBookingTrackingStatus(booking.id, 'arrived');
  };

  const handleMeetFinished = async () => {
    if (!booking) return;
    await stopSharing();
    await updateBookingTrackingStatus(booking.id, 'finished');
    onClose();
  };

  const handleShareTrip = async () => {
    if (!booking) return;
    setCreatingShare(true);
    try {
      const token = await createTripShareLink(booking, myLive, venue);
      if (token) {
        const url = `${window.location.origin}${window.location.pathname}?trip=${token}`;
        setShareUrl(url);
        try {
          await navigator.clipboard.writeText(url);
          pushToast('Live trip link copied!', 'success');
        } catch {
          pushToast('Live trip link ready to share.', 'success');
        }
      }
    } finally {
      setCreatingShare(false);
    }
  };

  if (!booking) return null;

  const otherStale = otherLive ? isLocationStale(otherLive.updatedAt) : false;
  const waShareUrl = shareUrl
    ? `https://wa.me/?text=${encodeURIComponent(`Track my safe VeloPal meetup at ${booking.meetingPlace}: ${shareUrl}`)}`
    : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-md p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto glass-panel-strong rounded-t-[28px] sm:rounded-[28px] p-5 pb-8 space-y-4 border border-white/40 dark:border-white/20 shadow-2xl animate-glass-modal-enter"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white tracking-tight truncate">
              Live Meetup Tracking
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 truncate flex items-center gap-1 mt-0.5">
              <MapPin size={13} weight="duotone" className="text-[#7C5CFF] shrink-0" />
              {booking.meetingPlace}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close live tracking"
            className="w-9 h-9 rounded-full glass-subtle flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* Status pills */}
        <div className="flex flex-wrap gap-2">
          {isOffline && (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 border border-rose-500/35 px-2.5 py-1 text-[11px] font-bold text-rose-600 dark:text-rose-300">
              <WifiSlash size={13} /> Offline — reconnecting
            </span>
          )}
          {isHidden && sharing && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/35 px-2.5 py-1 text-[11px] font-bold text-amber-700 dark:text-amber-300">
              <Warning size={13} /> Keep screen open for GPS
            </span>
          )}
          {otherStale && otherLive && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/35 px-2.5 py-1 text-[11px] font-bold text-amber-700 dark:text-amber-300">
              <Warning size={13} /> Location not updating
            </span>
          )}
          {isFarAlert && (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 border border-rose-500/35 px-2.5 py-1 text-[11px] font-bold text-rose-600 dark:text-rose-300">
              <ShieldWarning size={13} /> &gt;500m from venue
            </span>
          )}
        </div>

        {!windowState?.allowed ? (
          <div className="rounded-[20px] glass-subtle p-5 text-center space-y-2">
            <NavigationArrow size={28} weight="duotone" className="mx-auto text-[#7C5CFF]" />
            <p className="text-sm font-bold text-slate-900 dark:text-white">{windowState?.message}</p>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Scheduled: {booking.date} at {booking.timeSlot} ({booking.durationHours} hr)
            </p>
          </div>
        ) : !consented ? (
          shouldSkipPermissionPreCheck(['geolocation'], permStates) ? (
            /* Location already granted -> skip permission pre-check sheet and show live-share consent */
            <div className="rounded-[22px] glass-subtle p-5 space-y-4 border border-[#7C5CFF]/30">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#7C5CFF] to-[#06B6D4] text-white flex items-center justify-center shadow-lg">
                <NavigationArrow size={24} weight="duotone" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Share live location for this meet?
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Your live location will be shared only with your booking partner and VeloPal safety team until this meet ends.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={startSharing}
                  className="w-full min-h-[48px] rounded-[16px] bg-gradient-to-r from-[#7C5CFF] to-[#06B6D4] text-white text-sm font-bold shadow-lg cursor-pointer"
                >
                  Agree & Start Live Sharing
                </button>
                <button
                  type="button"
                  onClick={() => setConsented(true)}
                  className="w-full min-h-[42px] rounded-[14px] glass-subtle text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  View map without sharing my GPS
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <PermissionPreCheckSheet
                kind="location"
                states={permStates}
                requesting={requestingLocation}
                errorDetail={locationErrorDetail}
                onAllowAccess={handleAllowLocationAndStart}
                onTryAgain={handleTryLocationAgain}
              />
              <button
                type="button"
                onClick={() => setConsented(true)}
                className="w-full min-h-[42px] rounded-[14px] glass-subtle text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                View map without sharing my GPS
              </button>
            </div>
          )
        ) : (
          <div className="space-y-3">
            {/* Map */}
            <div className="w-full h-60 rounded-[20px] overflow-hidden border border-white/40 dark:border-white/15 bg-slate-200/60 dark:bg-slate-900/60 z-0">
              <div ref={mapElRef} className="w-full h-full" />
            </div>

            {/* Distance & status cards */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-[16px] glass-subtle p-3">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Distance to venue
                </p>
                <p className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                  {distanceToVenue !== null ? formatDistanceLabel(distanceToVenue) : '—'}
                </p>
                <p className="text-[11px] text-[#7C5CFF] dark:text-[#b4a4ff] font-medium">
                  {distanceToVenue !== null ? formatArrivingLabel(distanceToVenue) : 'Start sharing'}
                </p>
              </div>
              <div className="rounded-[16px] glass-subtle p-3">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Partner update
                </p>
                <p className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                  {distanceBetween !== null ? formatDistanceLabel(distanceBetween) : otherLive ? 'Live' : 'Waiting'}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  {otherLive
                    ? `Updated ${formatRelativeSecondsAgo(otherLive.updatedAt)}`
                    : 'Not sharing yet'}
                </p>
              </div>
            </div>

            {(permissionDenied || locationErrorDetail) && (
              <PermissionPreCheckSheet
                kind="location"
                states={permStates}
                requesting={requestingLocation}
                errorDetail={locationErrorDetail}
                onAllowAccess={handleAllowLocationAndStart}
                onTryAgain={handleTryLocationAgain}
              />
            )}
            {gpsError && !permissionDenied && !locationErrorDetail && (
              <p className="text-xs font-medium text-amber-600 dark:text-amber-300">{gpsError}</p>
            )}

            {/* Primary controls */}
            <div className="grid grid-cols-2 gap-2.5">
              {sharing ? (
                <button
                  type="button"
                  onClick={stopSharing}
                  className="btn-white-pill min-h-[46px] text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <StopCircle size={17} weight="fill" /> Stop sharing
                </button>
              ) : (
                <button
                  type="button"
                  onClick={startSharing}
                  className="btn-white-pill min-h-[46px] text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <NavigationArrow size={17} weight="fill" /> Start sharing
                </button>
              )}
              <button
                type="button"
                onClick={handleArrived}
                className="glass-chip-mint min-h-[46px] rounded-full text-emerald-950 dark:text-emerald-50 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <CheckCircle size={17} weight="fill" /> I&apos;ve arrived
              </button>
            </div>

            {/* Share trip + Meet finished */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleShareTrip}
                disabled={creatingShare}
                className="glass-btn min-h-[44px] rounded-full glass-subtle text-slate-900 dark:text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ShareNetwork size={16} weight="duotone" />
                {creatingShare ? 'Creating…' : 'Share my live trip'}
              </button>
              <button
                type="button"
                onClick={handleMeetFinished}
                className="glass-btn min-h-[44px] rounded-full glass-subtle text-slate-900 dark:text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Flag size={16} weight="duotone" /> Meet finished
              </button>
            </div>

            {shareUrl && (
              <div className="rounded-[20px] glass-tint-sky p-3 space-y-2.5">
                <p className="text-[11px] font-bold text-slate-900 dark:text-sky-200">
                  Read-only live trip link (expires after meet)
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <LiquidCopy
                    value={shareUrl}
                    displayValue="Copy live trip link"
                    size="sm"
                    ariaLabel="Copy live trip link"
                  />
                  <ShareBloom
                    title={`Track my safe VeloPal meetup`}
                    text={`Track my safe VeloPal meetup at ${booking.meetingPlace}`}
                    url={shareUrl}
                    label="Share"
                    size="sm"
                  />
                </div>
                <a
                  href={waShareUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 text-white px-3.5 py-1.5 text-xs font-bold"
                >
                  <WhatsappLogo size={16} weight="fill" /> Open WhatsApp
                </a>
              </div>
            )}

            {/* Always-visible red clear-glass SOS */}
            <button
              type="button"
              onClick={handleSos}
              className="sos-glass-btn w-full min-h-[48px] rounded-full text-white text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer"
            >
              <ShieldWarning size={20} weight="fill" /> SOS — Send Alert with Live GPS
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
