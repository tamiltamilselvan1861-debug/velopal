import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Coffee, MapPin, ShieldCheck, Tree } from '@phosphor-icons/react';
import { CITY_CENTER_COORDS, getVenuesForCity, type VerifiedPublicVenue } from '../config/appConfig';

interface VenueMapPreviewProps {
  city: string;
  heightClass?: string;
  compact?: boolean;
  title?: string;
}

export function VenueMapPreview({
  city,
  heightClass = 'h-52',
  compact = false,
  title,
}: VenueMapPreviewProps) {
  const venues = useMemo(() => getVenuesForCity(city), [city]);
  const [selectedId, setSelectedId] = useState<string>(venues[0]?.id || '');
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    setSelectedId(venues[0]?.id || '');
  }, [venues]);

  const activeVenue: VerifiedPublicVenue | undefined =
    venues.find((v) => v.id === selectedId) || venues[0];

  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;
    const center = CITY_CENTER_COORDS[city] || [13.0604, 80.2496];
    const map = L.map(mapElRef.current, { center, zoom: 13, scrollWheelZoom: false });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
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
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    const bounds: [number, number][] = [];

    for (const venue of venues) {
      const isSelected = venue.id === activeVenue?.id;
      const bg = isSelected ? '#FF4D8D' : '#7C5CFF';
      const size = isSelected ? 32 : 24;
      const icon = L.divIcon({
        className: '',
        html: `<div style="width:${size}px;height:${size}px;border-radius:999px;background:${bg};border:2.5px solid #fff;box-shadow:0 4px 12px rgba(15,23,42,0.35);display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:800;">•</div>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });
      const marker = L.marker([venue.lat, venue.lng], { icon })
        .bindTooltip(`${venue.name} (${venue.area})`, { direction: 'top', offset: [0, -10] })
        .addTo(layer);
      marker.on('click', () => setSelectedId(venue.id));
      bounds.push([venue.lat, venue.lng]);
    }

    if (activeVenue) {
      map.setView([activeVenue.lat, activeVenue.lng], 14, { animate: true });
    } else if (bounds.length > 0) {
      map.fitBounds(bounds, { padding: [24, 24], maxZoom: 14 });
    }
  }, [venues, activeVenue]);

  return (
    <section
      aria-label="Verified safe public meetup venues"
      className="glass-panel rounded-[24px] p-3.5 sm:p-4 space-y-3 border border-white/35 dark:border-white/15"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#7C5CFF] to-[#06B6D4] text-white flex items-center justify-center shrink-0 shadow">
            <MapPin size={16} weight="duotone" />
          </span>
          <div className="min-w-0">
            <h3 className="font-display text-xs sm:text-sm font-extrabold text-slate-950 dark:text-white truncate">
              {title || `Verified Safe Venues in ${city}`}
            </h3>
            {!compact && (
              <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                Tap any public café or park pin for recommended meetup spots
              </p>
            )}
          </div>
        </div>
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-extrabold text-emerald-700 dark:text-emerald-300 shrink-0">
          <ShieldCheck size={12} weight="fill" /> Public only
        </span>
      </div>

      <div className={`w-full ${heightClass} rounded-[18px] overflow-hidden border border-white/40 dark:border-white/15 bg-slate-200/60 dark:bg-slate-900/60 relative z-0`}>
        <div ref={mapElRef} className="w-full h-full" />
      </div>

      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
        {venues.map((venue) => {
          const active = venue.id === activeVenue?.id;
          const Icon = venue.category === 'park' || venue.category === 'promenade' ? Tree : Coffee;
          return (
            <button
              key={venue.id}
              type="button"
              onClick={() => setSelectedId(venue.id)}
              className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                active
                  ? 'bg-gradient-to-r from-[#7C5CFF] to-[#FF4D8D] text-white shadow'
                  : 'glass-subtle text-slate-800 dark:text-slate-100'
              }`}
            >
              <Icon size={13} weight="duotone" />
              <span>{venue.name}</span>
            </button>
          );
        })}
      </div>

      {activeVenue && (
        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300 px-1">
          <span className="font-semibold truncate">
            {activeVenue.area} · <span className="capitalize">{activeVenue.category}</span>
          </span>
          <span className="shrink-0 tabular-nums">{activeVenue.hours}</span>
        </div>
      )}
    </section>
  );
}
