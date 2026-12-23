import { useState } from 'react';
import type { Booking } from '../types/velopal';
import { buildEarningsSeries, formatCurrencyINR } from '../utils/velopalLogic';

interface EarningsChartProps {
  partnerUid: string;
  bookings: Booking[];
}

export function EarningsChart({ partnerUid, bookings }: EarningsChartProps) {
  const [mode, setMode] = useState<'weekly' | 'monthly'>('weekly');
  const series = buildEarningsSeries(partnerUid, bookings, mode);
  const [selectedIdx, setSelectedIdx] = useState<number>(Math.max(series.length - 1, 0));
  const safeIdx = Math.min(selectedIdx, Math.max(series.length - 1, 0));
  const maxVal = Math.max(...series.map((b) => b.amount), 100);
  const hasAnyEarnings = series.some((b) => b.amount > 0);
  const activeBucket = series[safeIdx];

  // SVG line coordinates inside 420 x 168 viewBox
  const padX = 28;
  const padTop = 26;
  const plotH = 112;
  const stepX = series.length > 1 ? (420 - padX * 2) / (series.length - 1) : 0;

  const points = series.map((bucket, idx) => {
    const x = series.length > 1 ? padX + idx * stepX : 210;
    const ratio = maxVal > 0 ? bucket.amount / maxVal : 0;
    const y = padTop + plotH - ratio * plotH;
    return { x, y, bucket, idx };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  const areaPath =
    points.length > 1
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  const activePoint = points[safeIdx];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-extrabold text-slate-950 dark:text-white">Earnings Overview</h3>
          <p className="text-xs text-slate-600 dark:text-white/70">
            Net earnings (85%) from admin-confirmed bookings
          </p>
        </div>

        {/* Clear-glass segmented control with solid white active pill */}
        <div className="glass-segmented-track flex items-center gap-1 p-1 rounded-full">
          {(['weekly', 'monthly'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMode(m);
                setSelectedIdx(0);
              }}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold capitalize cursor-pointer transition-all ${
                mode === m
                  ? 'bg-white text-[#0b1024] shadow-md'
                  : 'text-slate-700 dark:text-white/75 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              {m === 'weekly' ? 'Week' : 'Month'}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-[28px] glass-panel p-4 sm:p-5 space-y-4">
        <div className="flex items-end justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-white/65">
              {activeBucket?.label || mode}
            </div>
            <div className="font-dot-num text-3xl sm:text-4xl font-bold text-slate-950 dark:text-white leading-tight">
              {formatCurrencyINR(activeBucket?.amount ?? 0)}
            </div>
          </div>
          {!hasAnyEarnings && (
            <span className="glass-chip-sky px-3 py-1 rounded-full text-[10px] font-bold text-slate-900 dark:text-white">
              Confirmed bookings appear here
            </span>
          )}
        </div>

        {/* Thin glowing SVG line + round marker */}
        <svg
          viewBox="0 0 420 164"
          className="w-full h-40 overflow-visible"
          role="img"
          aria-label={`${mode} partner earnings line chart`}
        >
          <defs>
            <linearGradient id="vpChartLine" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="50%" stopColor="#a78bfa" />
              <stop offset="100%" stopColor="#f472b6" />
            </linearGradient>
            <linearGradient id="vpChartArea" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#60a5fa" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#60a5fa" stopOpacity="0" />
            </linearGradient>
            <filter id="vpLineGlow" x="-15%" y="-30%" width="130%" height="160%">
              <feGaussianBlur stdDeviation="3.5" result="glow" />
              <feMerge>
                <feMergeNode in="glow" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Subtle horizontal guide lines */}
          {[0, 0.5, 1].map((t) => {
            const gy = padTop + plotH * t;
            return (
              <line
                key={t}
                x1={padX}
                y1={gy}
                x2={420 - padX}
                y2={gy}
                stroke="currentColor"
                strokeDasharray="3 5"
                className="text-slate-400/35 dark:text-white/15"
                strokeWidth="1"
              />
            );
          })}

          {areaPath && <path d={areaPath} fill="url(#vpChartArea)" />}

          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke="url(#vpChartLine)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              filter="url(#vpLineGlow)"
            />
          )}

          {/* Active vertical guide & glowing round marker */}
          {activePoint && (
            <g>
              <line
                x1={activePoint.x}
                y1={activePoint.y}
                x2={activePoint.x}
                y2={padTop + plotH}
                stroke="rgba(255,255,255,0.45)"
                strokeWidth="1"
                strokeDasharray="2 3"
              />
              <circle
                cx={activePoint.x}
                cy={activePoint.y}
                r="10"
                fill="rgba(255,255,255,0.24)"
              />
              <circle
                cx={activePoint.x}
                cy={activePoint.y}
                r="5"
                fill="#ffffff"
                stroke="#38bdf8"
                strokeWidth="2.5"
              />
            </g>
          )}
        </svg>

        {/* Circle day/period selector (selected filled solid white) */}
        <div className="flex items-center justify-between gap-1.5 overflow-x-auto no-scrollbar pt-1">
          {series.map((bucket, idx) => {
            const selected = idx === safeIdx;
            const shortLabel = bucket.label.slice(0, 3);
            return (
              <button
                key={bucket.label}
                type="button"
                onClick={() => setSelectedIdx(idx)}
                aria-pressed={selected}
                aria-label={`${bucket.label}: ${formatCurrencyINR(bucket.amount)}`}
                className={`min-w-[40px] h-10 px-2 rounded-full text-[11px] font-bold transition-all cursor-pointer shrink-0 ${
                  selected
                    ? 'bg-white text-[#0b1024] shadow-[0_6px_18px_-4px_rgba(255,255,255,0.5)]'
                    : 'bg-white/15 dark:bg-white/8 border border-white/25 text-slate-800 dark:text-white/75 hover:bg-white/25'
                }`}
              >
                {shortLabel}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
