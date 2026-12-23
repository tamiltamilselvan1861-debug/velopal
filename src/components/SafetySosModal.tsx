import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  LocateFixed,
  MessageSquare,
  PhoneCall,
  Radio,
  ShieldAlert,
  Square,
  X,
} from 'lucide-react';
import { useVeloPal } from '../context/VeloPalContext';
import { buildEmergencyLinks, isAdminOnline } from '../utils/velopalLogic';
import { HoldToConfirm, LiquidCopy } from './glass';

interface SafetySosModalProps {
  open: boolean;
  onClose: () => void;
}

const HOLD_DURATION_MS = 2000;
const LIVE_GPS_INTERVAL_MS = 5000;

export function SafetySosModal({ open, onClose }: SafetySosModalProps) {
  const {
    profile,
    bookings,
    sosAlerts,
    adminPresence,
    triggerSosAlert,
    updateSosLocation,
    pushToast,
  } = useVeloPal();

  const [locating, setLocating] = useState(false);
  const [sentAlertId, setSentAlertId] = useState<string | null>(null);
  const [sharingStopped, setSharingStopped] = useState(false);
  const [gpsUnavailable, setGpsUnavailable] = useState(false);
  const [lastLiveSentAt, setLastLiveSentAt] = useState<string | null>(null);

  const lastEmitMsRef = useRef<number>(0);

  const trackedAlert =
    (sentAlertId ? sosAlerts.find((a) => a.id === sentAlertId) : undefined) ||
    sosAlerts.find((a) => a.userId === profile.uid && a.status !== 'resolved') ||
    null;

  const isTrackingActive =
    open &&
    Boolean(trackedAlert) &&
    trackedAlert?.status !== 'resolved' &&
    !sharingStopped;

  useEffect(() => {
    if (!isTrackingActive || !trackedAlert) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsUnavailable(true);
      void updateSosLocation(trackedAlert.id, { denied: true });
      return;
    }

    const emitPosition = (lat: number, lng: number) => {
      const now = Date.now();
      if (now - lastEmitMsRef.current < 4500) return;
      lastEmitMsRef.current = now;
      setGpsUnavailable(false);
      setLastLiveSentAt(new Date(now).toLocaleTimeString());
      void updateSosLocation(trackedAlert.id, { latitude: lat, longitude: lng });
    };

    const watchId = navigator.geolocation.watchPosition(
      (pos) => emitPosition(pos.coords.latitude, pos.coords.longitude),
      () => {
        setGpsUnavailable(true);
        void updateSosLocation(trackedAlert.id, { denied: true });
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 7000 }
    );

    const intervalId = window.setInterval(() => {
      navigator.geolocation.getCurrentPosition(
        (pos) => emitPosition(pos.coords.latitude, pos.coords.longitude),
        () => {
          setGpsUnavailable(true);
        },
        { enableHighAccuracy: true, maximumAge: 3000, timeout: 4500 }
      );
    }, LIVE_GPS_INTERVAL_MS);

    return () => {
      navigator.geolocation.clearWatch(watchId);
      window.clearInterval(intervalId);
    };
  }, [isTrackingActive, trackedAlert, updateSosLocation]);

  if (!open) return null;

  const activeBookingId = bookings.find((b) => ['confirmed', 'accepted'].includes(b.status))?.id;
  const safetyTeamOnline = isAdminOnline(adminPresence?.lastSeenAt);

  const fireSos = () => {
    setLocating(true);
    setSharingStopped(false);
    setGpsUnavailable(false);

    const dispatch = async (coords?: { latitude: number; longitude: number }) => {
      const alert = await triggerSosAlert(coords, activeBookingId);
      setSentAlertId(alert.id);
      if (!coords) setGpsUnavailable(true);
      else setLastLiveSentAt(new Date().toLocaleTimeString());
      setLocating(false);
    };

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => dispatch({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
        () => dispatch(),
        { enableHighAccuracy: true, timeout: 6000 }
      );
    } else {
      dispatch();
    }
  };

  const links = buildEmergencyLinks({
    contactPhone: profile.emergencyContactPhone,
    userName: profile.displayName,
    mapsUrl: trackedAlert?.mapsUrl,
    bookingId: trackedAlert?.bookingId || activeBookingId,
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="safety-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-rose-950/75 backdrop-blur-xl"
    >
      <div className="glass-panel-strong glass-tint-pink rounded-t-[32px] sm:rounded-[32px] border border-rose-300/45 w-full max-w-md max-h-[92vh] overflow-y-auto p-4 sm:p-6 space-y-4 pb-safe shadow-2xl shadow-rose-950/60">
        <div className="glass-drag-handle sm:hidden" aria-hidden="true" />
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="safety-modal-title" className="font-display text-xl font-extrabold text-slate-900 dark:text-white">
              Safety Center &amp; SOS
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              Hold 2 seconds to alert safety team &amp; your emergency contact
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close safety center"
            className="w-10 h-10 rounded-full glass-subtle flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Offline Safety Team Warning */}
        {!safetyTeamOnline && (
          <div className="rounded-[18px] bg-amber-500/15 border border-amber-500/40 p-3.5 space-y-0.5 text-xs">
            <div className="font-extrabold text-amber-900 dark:text-amber-200">
              No safety team operator online right now
            </div>
            <p className="text-amber-800 dark:text-amber-300">
              Use Call 112 below for immediate help from local emergency services.
            </p>
          </div>
        )}

        {/* Prominent 112 Call CTA */}
        <a
          href="tel:112"
          className="w-full min-h-[46px] rounded-[16px] bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg shadow-rose-600/25"
        >
          <PhoneCall className="w-4 h-4" />
          Call 112 (Emergency Services)
        </a>

        {/* Emergency SOS Block with Hold-2-Seconds Confirmation */}
        <div className="p-4 rounded-[22px] bg-rose-500/12 border border-rose-500/25 space-y-4">
          <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300 font-bold text-sm">
            <ShieldAlert className="w-5 h-5" />
            Emergency SOS Alert
          </div>
          <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
            Immediately sends your name, role, phone, booking ID, and live GPS location to the VeloPal safety team and prepares a message for{' '}
            <strong>{profile.emergencyContactName || 'your emergency contact'}</strong>.
          </p>

          <HoldToConfirm
            size="lg"
            durationMs={HOLD_DURATION_MS}
            disabled={locating}
            icon={<LocateFixed className="w-5 h-5 shrink-0" />}
            label={
              locating
                ? 'Capturing live GPS…'
                : trackedAlert && trackedAlert.status !== 'resolved'
                  ? 'Hold 2s to re-send SOS'
                  : 'Hold 2s to send SOS'
            }
            holdingLabel="Keep holding…"
            successLabel="SOS sent!"
            keyboardAltLabel="Send SOS alert now"
            onConfirm={fireSos}
            immediateResetMs={2500}
            ariaLabel="Hold 2 seconds to send emergency SOS alert"
          />

          {trackedAlert && (
            <div className="p-3.5 rounded-[18px] bg-white/85 dark:bg-slate-900/80 text-xs space-y-3 border border-rose-500/25">
              {/* Live SOS Status Timeline */}
              <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Sent
                </span>
                <span className="h-px flex-1 bg-slate-300 dark:bg-slate-700" />
                <span
                  className={`inline-flex items-center gap-1 ${
                    trackedAlert.status === 'acknowledged' || trackedAlert.status === 'resolved'
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-slate-400'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Seen by admin
                </span>
                <span className="h-px flex-1 bg-slate-300 dark:bg-slate-700" />
                <span
                  className={`inline-flex items-center gap-1 ${
                    trackedAlert.status === 'resolved'
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-slate-400'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Resolved
                </span>
              </div>

              {trackedAlert.status === 'acknowledged' && (
                <div className="rounded-xl bg-emerald-500/12 border border-emerald-500/25 px-3 py-2 font-bold text-emerald-800 dark:text-emerald-200">
                  Help team has seen your SOS
                </div>
              )}

              {trackedAlert.status === 'resolved' && (
                <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-3 py-2 space-y-0.5 text-emerald-800 dark:text-emerald-200">
                  <div className="font-extrabold">SOS marked resolved</div>
                  {trackedAlert.resolutionNote && (
                    <div className="text-[11px]">{trackedAlert.resolutionNote}</div>
                  )}
                </div>
              )}

              {/* Live GPS indicator + Stop sharing */}
              {trackedAlert.status !== 'resolved' && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl glass-subtle px-3 py-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Radio
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isTrackingActive && !gpsUnavailable
                          ? 'text-rose-500 animate-pulse'
                          : 'text-slate-400'
                      }`}
                    />
                    <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {sharingStopped
                        ? 'Live GPS sharing stopped'
                        : gpsUnavailable
                          ? 'Location unavailable — Call 112'
                          : lastLiveSentAt
                            ? `Live GPS sharing (updated ${lastLiveSentAt})`
                            : 'Sharing live GPS every 5s...'}
                    </span>
                  </div>
                  {!sharingStopped && (
                    <button
                      type="button"
                      onClick={() => {
                        setSharingStopped(true);
                        pushToast('Stopped live GPS location updates.', 'info');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[10px] font-bold cursor-pointer shrink-0"
                    >
                      <Square className="w-2.5 h-2.5 fill-current" />
                      Stop SOS GPS
                    </button>
                  )}
                </div>
              )}

              {trackedAlert.mapsUrl && (
                <div className="space-y-1.5">
                  <LiquidCopy
                    value={trackedAlert.mapsUrl}
                    displayValue="Copy live location link"
                    size="sm"
                    className="w-full"
                    ariaLabel="Copy live SOS location link"
                  />
                  <a
                    href={trackedAlert.mapsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="block underline text-[#6344f5] dark:text-[#b4a4ff] break-all text-[11px]"
                  >
                    Open in Google Maps
                  </a>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 pt-1">
                <a
                  href={links.whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="min-h-[40px] rounded-xl bg-emerald-600 text-white font-semibold flex items-center justify-center gap-1.5"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  WhatsApp Alert
                </a>
                <a
                  href={links.smsUrl}
                  className="min-h-[40px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold flex items-center justify-center gap-1.5"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  Send SMS
                </a>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-rose-500/20 text-xs">
            <a
              href={`tel:${profile.emergencyContactPhone || '112'}`}
              className="inline-flex items-center gap-1.5 font-semibold text-rose-700 dark:text-rose-300 hover:underline"
            >
              <PhoneCall className="w-3.5 h-3.5" />
              Call {profile.emergencyContactName || 'Contact'}
            </a>
            <a href="tel:112" className="font-bold text-rose-700 dark:text-rose-300 hover:underline">
              National Emergency: 112
            </a>
          </div>
        </div>

        <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
          To keep your identity documents secure, manage your selfie video, masked ID proof, and address proof from <strong>Profile → ID Verification</strong>.
        </p>
      </div>
    </div>
  );
}
