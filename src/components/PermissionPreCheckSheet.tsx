import {
  ArrowSquareOut,
  ArrowsClockwise,
  Camera,
  CheckCircle,
  LockSimple,
  MapPin,
  Microphone,
  SlidersHorizontal,
  XCircle,
} from '@phosphor-icons/react';
import { getStandaloneAppUrl, isRunningInIframe } from '../services/mediaPermissions';
import type {
  AppPermissionName,
  AppPermissionState,
  PermissionErrorDetail,
} from '../utils/velopalLogic';

export function PermissionStatusRow({
  name,
  state,
}: {
  name: AppPermissionName;
  state: AppPermissionState;
}) {
  const label = name === 'camera' ? 'Camera' : name === 'microphone' ? 'Microphone' : 'Location';
  const Icon = name === 'camera' ? Camera : name === 'microphone' ? Microphone : MapPin;

  return (
    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-[14px] glass-subtle border border-white/30 dark:border-white/10">
      <div className="flex items-center gap-2 min-w-0">
        <span className="w-6 h-6 rounded-lg bg-[#7C5CFF]/15 text-[#6344f5] dark:text-[#c7bcff] flex items-center justify-center shrink-0">
          <Icon className="w-3.5 h-3.5" weight="duotone" />
        </span>
        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">{label}</span>
      </div>

      {state === 'granted' ? (
        <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-emerald-600 dark:text-emerald-300 shrink-0">
          <CheckCircle className="w-4 h-4" weight="fill" />
          Allowed
        </span>
      ) : state === 'denied' ? (
        <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-rose-600 dark:text-rose-300 shrink-0">
          <XCircle className="w-4 h-4" weight="fill" />
          Blocked
        </span>
      ) : (
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-700 dark:text-amber-300 shrink-0">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
          Not asked yet
        </span>
      )}
    </div>
  );
}

interface PermissionPreCheckSheetProps {
  kind: 'camera_mic' | 'camera' | 'location';
  states: Record<AppPermissionName, AppPermissionState>;
  requesting?: boolean;
  errorDetail?: PermissionErrorDetail | null;
  standaloneParams?: Record<string, string>;
  onAllowAccess: () => void;
  onTryAgain: () => void;
  onCancel?: () => void;
}

export function PermissionPreCheckSheet({
  kind,
  states,
  requesting = false,
  errorDetail = null,
  standaloneParams,
  onAllowAccess,
  onTryAgain,
  onCancel,
}: PermissionPreCheckSheetProps) {
  const inIframe = isRunningInIframe();
  const standaloneUrl = getStandaloneAppUrl(standaloneParams);

  const requiredPermissions: AppPermissionName[] =
    kind === 'camera_mic'
      ? ['camera', 'microphone']
      : kind === 'camera'
        ? ['camera']
        : ['geolocation'];

  const isAnyDenied = requiredPermissions.some((p) => states[p] === 'denied');
  const showHelpGuide = isAnyDenied || Boolean(errorDetail);

  const headerConfig =
    kind === 'camera_mic'
      ? {
          title: 'Camera & Microphone needed',
          why: 'We need your front camera and microphone to record a short live liveness video so VeloPal can verify your identity.',
          gradient: 'from-[#7C5CFF] to-[#FF4D8D]',
          Icon: Camera,
        }
      : kind === 'camera'
        ? {
            title: 'Camera access needed',
            why: 'We need your front camera to take a clear, live face photo for your companion listing.',
            gradient: 'from-[#7C5CFF] to-[#FF4D8D]',
            Icon: Camera,
          }
        : {
            title: 'Location access needed',
            why: 'We use your GPS location for live meetup tracking with your partner and one-tap SOS safety alerts.',
            gradient: 'from-[#7C5CFF] to-[#06B6D4]',
            Icon: MapPin,
          };

  const guideText =
    kind === 'location'
      ? 'Tap the lock/settings icon in the address bar, then Permissions, then set Location to Allow, then tap Try again.'
      : kind === 'camera'
        ? 'Tap the lock/settings icon in the address bar, then Permissions, then set Camera to Allow, then tap Try again.'
        : 'Tap the lock/settings icon in the address bar, then Permissions, then set Camera and Microphone to Allow, then tap Try again.';

  const HeaderIcon = headerConfig.Icon;

  return (
    <div
      data-testid={`permission-precheck-${kind}`}
      className="rounded-[24px] glass-panel-strong p-4 sm:p-5 space-y-3.5 border border-[#7C5CFF]/30 shadow-xl"
    >
      <div className="flex items-start gap-3">
        <div
          className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${headerConfig.gradient} text-white flex items-center justify-center shadow-lg shrink-0 border border-white/50`}
        >
          <HeaderIcon className="w-5 h-5" weight="duotone" />
        </div>
        <div className="min-w-0 space-y-1">
          <h3 className="font-display text-sm sm:text-base font-extrabold text-slate-950 dark:text-white leading-tight">
            {headerConfig.title}
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {headerConfig.why}
          </p>
        </div>
      </div>

      {/* Permission status rows */}
      <div className="space-y-1.5">
        {requiredPermissions.map((perm) => (
          <PermissionStatusRow key={perm} name={perm} state={states[perm]} />
        ))}
      </div>

      {/* Error message */}
      {errorDetail && (
        <div
          role="alert"
          className="rounded-[16px] bg-rose-500/12 border border-rose-500/30 p-3 space-y-0.5 text-xs"
        >
          <div className="font-extrabold text-rose-700 dark:text-rose-300">{errorDetail.title}</div>
          <p className="text-rose-700 dark:text-rose-200 font-medium leading-relaxed">
            {errorDetail.message}
          </p>
        </div>
      )}

      {/* Picture-style address bar help guide when blocked or failed */}
      {showHelpGuide && (
        <div className="rounded-[18px] glass-tint-yellow p-3.5 space-y-2.5 text-xs text-slate-900 dark:text-slate-100">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300">
            How to enable access
          </div>

          <div className="rounded-xl bg-white/85 dark:bg-slate-900/80 border border-slate-900/10 dark:border-white/15 p-2 flex items-center gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#7C5CFF]/15 text-[#6344f5] dark:text-[#c7bcff] font-extrabold shrink-0">
              <LockSimple className="w-3.5 h-3.5" weight="fill" />
              <SlidersHorizontal className="w-3.5 h-3.5" weight="bold" />
            </span>
            <span className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400 truncate flex-1">
              velopal.app
            </span>
            <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-extrabold text-[10px] shrink-0">
              Allow
            </span>
          </div>

          <p className="text-[11.5px] font-semibold leading-relaxed">{guideText}</p>
        </div>
      )}

      {/* Action buttons */}
      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        {showHelpGuide ? (
          <button
            type="button"
            disabled={requesting}
            onClick={onTryAgain}
            className="btn-gradient-primary flex-1 min-w-[140px] min-h-[46px] px-5 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <ArrowsClockwise className={`w-4 h-4 ${requesting ? 'animate-spin' : ''}`} weight="bold" />
            {requesting ? 'Checking...' : 'Try again'}
          </button>
        ) : (
          <button
            type="button"
            disabled={requesting}
            onClick={onAllowAccess}
            className="btn-gradient-primary flex-1 min-w-[150px] min-h-[48px] px-5 text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <CheckCircle className="w-4 h-4" weight="fill" />
            {requesting ? 'Asking browser...' : 'Allow access'}
          </button>
        )}

        {inIframe && (
          <a
            href={standaloneUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="glass-btn min-h-[46px] px-4 rounded-full glass-tint-sky text-xs font-extrabold text-slate-950 dark:text-white inline-flex items-center justify-center gap-1.5"
          >
            <ArrowSquareOut className="w-4 h-4" weight="bold" />
            Open in a new tab
          </a>
        )}

        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="glass-btn min-h-[44px] px-4 rounded-full glass-subtle text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}
