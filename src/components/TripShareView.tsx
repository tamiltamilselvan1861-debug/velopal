import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { doc, onSnapshot } from 'firebase/firestore';
import { MapPin, ShieldCheck, Warning } from '@phosphor-icons/react';
import { db } from '../services/firebase';
import type { TripShareDoc } from '../types/velopal';
import { formatRelativeSecondsAgo, isLocationStale } from '../utils/velopalLogic';
import { VeloPalLogo } from './VeloPalLogo';

interface TripShareViewProps {
  token: string;
}

export function TripShareView({ token }: TripShareViewProps) {
  const [trip, setTrip] = useState<TripShareDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 5000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    setLoading(true);
    const unsub = onSnapshot(
      doc(db, 'trip_shares', token),
      (snap) => {
        setLoading(false);
        if (!snap.exists()) {
          setTrip(null);
          setError('This live trip link is invalid or has expired.');
          return;
        }
        const x = snap.data();
        const expiresAt = String(x.expiresAt || '');
        if (expiresAt && Date.parse(expiresAt) < Date.now()) {
          setTrip(null);
          setError('This live trip link has expired after the meetup ended.');
          return;
        }
        setError('');
        setTrip({
          token,
          bookingId: String(x.bookingId || ''),
          ownerUid: String(x.ownerUid || ''),
          ownerName: String(x.ownerName || 'VeloPal Member'),
          ownerPhotoUrl: typeof x.ownerPhotoUrl === 'string' ? x.ownerPhotoUrl : undefined,
          partnerName: String(x.partnerName || 'Partner'),
          venueName: String(x.venueName || 'Public Venue'),
          venueLat: typeof x.venueLat === 'number' ? x.venueLat : undefined,
          venueLng: typeof x.venueLng === 'number' ? x.venueLng : undefined,
          lat: typeof x.lat === 'number' ? x.lat : undefined,
          lng: typeof x.lng === 'number' ? x.lng : undefined,
          accuracy: typeof x.accuracy === 'number' ? x.accuracy : undefined,
          active: x.active !== false,
          updatedAt:
            (x.updatedAt as { toDate?: () => Date } | undefined)?.toDate?.()?.toISOString?.() ||
            new Date().toISOString(),
          expiresAt,
        });
      },
      () => {
        setLoading(false);
        setError('Unable to access this shared trip link. It may have expired.');
      }
    );
    return unsub;
  }, [token]);

  useEffect(() => {
    if (!trip || !mapElRef.current || mapRef.current) return;
    const center: [number, number] =
      trip.lat && trip.lng
        ? [trip.lat, trip.lng]
        : trip.venueLat && trip.venueLng
          ? [trip.venueLat, trip.venueLng]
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
  }, [trip]);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer || !trip) return;
    layer.clearLayers();
    const bounds: [number, number][] = [];
    if (trip.venueLat && trip.venueLng) {
      const venueIcon = L.divIcon({
        className: '',
        html: `<div style="width:30px;height:30px;border-radius:10px;background:#7C5CFF;border:2.5px solid #fff;color:#fff;font-weight:800;display:flex;align-items:center;justify-content:center;">P</div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 15],
      });
      L.marker([trip.venueLat, trip.venueLng], { icon: venueIcon })
        .bindTooltip(`Planned venue: ${trip.venueName}`, { direction: 'top' })
        .addTo(layer);
      bounds.push([trip.venueLat, trip.venueLng]);
    }
    if (trip.lat && trip.lng) {
      const personIcon = L.divIcon({
        className: '',
        html: `<div style="width:34px;height:34px;border-radius:999px;background:#22C55E;border:3px solid #fff;box-shadow:0 0 14px rgba(34,197,94,0.6);color:#fff;font-weight:800;display:flex;align-items:center;justify-content:center;">${trip.ownerName.charAt(0).toUpperCase()}</div>`,
        iconSize: [34, 34],
        iconAnchor: [17, 17],
      });
      L.marker([trip.lat, trip.lng], { icon: personIcon })
        .bindTooltip(`${trip.ownerName} (${formatRelativeSecondsAgo(trip.updatedAt)})`, { direction: 'top' })
        .addTo(layer);
      bounds.push([trip.lat, trip.lng]);
    }
    if (bounds.length === 1) map.setView(bounds[0], 15);
    else if (bounds.length > 1) map.fitBounds(bounds, { padding: [36, 36], maxZoom: 16 });
  }, [trip, tick]);

  const stale = trip ? isLocationStale(trip.updatedAt) : false;

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-gradient-to-br from-[#0f0c29] via-[#1b1640] to-[#0f172a] text-white">
      <div className="w-full max-w-md glass-panel-strong rounded-[28px] p-5 space-y-4 border border-white/20 shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <VeloPalLogo size="sm" showWordmark={false} />
            <div>
              <h1 className="text-base font-extrabold">VeloPal Live Trip</h1>
              <p className="text-[11px] text-slate-300 flex items-center gap-1">
                <ShieldCheck size={12} weight="fill" className="text-emerald-400" />
                Read-only safety link
              </p>
            </div>
          </div>
          {trip && (
            <span
              className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
                trip.active
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                  : 'bg-slate-500/20 text-slate-300'
              }`}
            >
              {trip.active ? 'Active' : 'Ended'}
            </span>
          )}
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs text-slate-300">Loading live trip…</div>
        ) : error || !trip ? (
          <div className="py-10 text-center space-y-2">
            <Warning size={32} weight="duotone" className="mx-auto text-amber-400" />
            <p className="text-sm font-bold">{error || 'Trip not found'}</p>
            <a href="/" className="inline-block text-xs font-semibold text-cyan-300 underline mt-2">
              Open VeloPal
            </a>
          </div>
        ) : (
          <>
            <div className="rounded-[16px] bg-white/10 p-3 text-xs space-y-1">
              <p className="font-bold text-white">
                {trip.ownerName} meeting {trip.partnerName}
              </p>
              <p className="text-slate-300 flex items-center gap-1">
                <MapPin size={13} className="text-violet-300 shrink-0" />
                {trip.venueName}
              </p>
              <p className="text-[11px] text-slate-400">
                Last updated: {formatRelativeSecondsAgo(trip.updatedAt)}
                {stale ? ' · Location not updating' : ''}
              </p>
            </div>

            <div className="w-full h-72 rounded-[20px] overflow-hidden border border-white/20 bg-slate-900 z-0">
              <div ref={mapElRef} className="w-full h-full" />
            </div>

            <p className="text-[11px] text-slate-400 text-center">
              This private link automatically stops when the meetup ends or expires.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
