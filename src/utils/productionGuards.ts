import { APP_CONFIG } from '../config/appConfig';
import type { Booking, UserProfile } from '../types/velopal';

// ---------- Offline Write Queue ----------
export interface QueuedOfflineAction {
  id: string;
  kind: 'notification_read' | 'bookmark' | 'city_alert';
  payload: Record<string, string>;
  createdAt: string;
}

const OFFLINE_QUEUE_KEY = 'velopal_offline_queue_v1';

export function getOfflineQueue(): QueuedOfflineAction[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_QUEUE_KEY);
    const parsed = raw ? (JSON.parse(raw) as QueuedOfflineAction[]) : [];
    return Array.isArray(parsed) ? parsed.slice(0, 30) : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineAction(action: Omit<QueuedOfflineAction, 'id' | 'createdAt'>): void {
  if (typeof window === 'undefined') return;
  try {
    const current = getOfflineQueue();
    const next: QueuedOfflineAction = {
      ...action,
      id: `oq_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify([...current.slice(-29), next]));
  } catch {
    // ignore storage errors
  }
}

export function clearOfflineQueue(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(OFFLINE_QUEUE_KEY);
  } catch {
    // ignore
  }
}

// ---------- Deterministic IDs (double-tap / duplicate protection) ----------
export function createDeterministicBookingId(
  customerId: string,
  companionId: string,
  date: string,
  timeSlot: string
): string {
  const clean = (v: string) => v.replace(/[^a-zA-Z0-9]/g, '').slice(0, 14);
  const slot = timeSlot.replace(/[^0-9]/g, '').slice(0, 4) || '0000';
  const datePart = date.replace(/[^0-9]/g, '').slice(0, 8) || '00000000';
  return `bk_${clean(customerId)}_${clean(companionId)}_${datePart}_${slot}`.slice(0, 96);
}

// ---------- Slot Conflict Detection ----------
export function parseBookingStartMs(date: string, timeSlot: string): number | null {
  if (!date) return null;
  const normalizedTime = /^\d{2}:\d{2}/.test(timeSlot) ? timeSlot.slice(0, 5) : '10:00';
  const dt = new Date(`${date}T${normalizedTime}:00`);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.getTime();
}

export function timeRangesOverlap(
  startA: number,
  durationHoursA: number,
  startB: number,
  durationHoursB: number
): boolean {
  const endA = startA + Math.max(1, durationHoursA) * 3600_000;
  const endB = startB + Math.max(1, durationHoursB) * 3600_000;
  return startA < endB && startB < endA;
}

export function findConflictingBooking(
  bookings: Booking[],
  params: {
    companionId: string;
    customerId: string;
    date: string;
    timeSlot: string;
    durationHours: number;
    excludeBookingId?: string;
  }
): { conflict: boolean; reason: string; booking?: Booking } {
  const start = parseBookingStartMs(params.date, params.timeSlot);
  if (start === null) return { conflict: false, reason: '' };

  for (const b of bookings) {
    if (b.id === params.excludeBookingId) continue;
    if (['declined', 'cancelled', 'completed'].includes(b.status)) continue;
    const otherStart = parseBookingStartMs(b.date, b.timeSlot);
    if (otherStart === null) continue;
    if (!timeRangesOverlap(start, params.durationHours, otherStart, b.durationHours)) continue;

    if (b.companionId === params.companionId) {
      return {
        conflict: true,
        reason: `This partner already has a booking overlapping ${params.timeSlot} on ${params.date}.`,
        booking: b,
      };
    }
    if (b.customerId === params.customerId) {
      return {
        conflict: true,
        reason: `You already have another meet overlapping ${params.timeSlot} on ${params.date}.`,
        booking: b,
      };
    }
  }
  return { conflict: false, reason: '' };
}

// ---------- New-Account Throttle ----------
export function checkBookingEligibility(params: {
  accountCreatedAtIso?: string | null;
  profile: UserProfile;
  nowMs?: number;
}): { allowed: boolean; reason: string; waitMinutes?: number } {
  const { profile } = params;
  const missing: string[] = [];
  if (!profile.displayName || profile.displayName.trim().length < 2 || profile.displayName.toLowerCase() === 'guest') {
    missing.push('name');
  }
  if (!profile.phone || profile.phone.replace(/\D/g, '').length < 10) {
    missing.push('10-digit phone number');
  }
  if (!profile.city) {
    missing.push('city');
  }
  if (missing.length > 0) {
    return {
      allowed: false,
      reason: `Complete your profile (${missing.join(', ')}) in Profile before booking.`,
    };
  }

  const requiredAgeMs = APP_CONFIG.rateLimits.newAccountCooldownMinutes * 60_000;
  if (params.accountCreatedAtIso) {
    const createdMs = new Date(params.accountCreatedAtIso).getTime();
    if (!Number.isNaN(createdMs)) {
      const elapsed = (params.nowMs ?? Date.now()) - createdMs;
      if (elapsed < requiredAgeMs) {
        const waitMinutes = Math.max(1, Math.ceil((requiredAgeMs - elapsed) / 60_000));
        return {
          allowed: false,
          reason: `New accounts can book after ${APP_CONFIG.rateLimits.newAccountCooldownMinutes} minutes for safety. Try again in ${waitMinutes} min.`,
          waitMinutes,
        };
      }
    }
  }

  return { allowed: true, reason: '' };
}

// ---------- Sliding-Window Rate Limiter & Failure Cooldown ----------
interface ActionBucket {
  timestamps: number[];
  failures: number;
  cooldownUntil: number;
}

const RATE_STORAGE_PREFIX = 'velopal_rl_v1_';

function readBucket(key: string): ActionBucket {
  if (typeof window === 'undefined') return { timestamps: [], failures: 0, cooldownUntil: 0 };
  try {
    const raw = window.localStorage.getItem(RATE_STORAGE_PREFIX + key);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ActionBucket>;
      return {
        timestamps: Array.isArray(parsed.timestamps) ? parsed.timestamps : [],
        failures: Number(parsed.failures || 0),
        cooldownUntil: Number(parsed.cooldownUntil || 0),
      };
    }
  } catch {
    // ignore
  }
  return { timestamps: [], failures: 0, cooldownUntil: 0 };
}

function writeBucket(key: string, bucket: ActionBucket): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(RATE_STORAGE_PREFIX + key, JSON.stringify(bucket));
  } catch {
    // ignore
  }
}

export const TOO_MANY_REQUESTS_DEFAULT_SECONDS = 45;

export function formatCountdownMMSS(totalSeconds: number): string {
  const safe = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatWaitDuration(totalSeconds: number): string {
  const safe = Math.max(1, Math.ceil(totalSeconds));
  if (safe < 60) return `${safe}s`;
  const mins = Math.ceil(safe / 60);
  return `${mins} min`;
}

export function isTooManyRequestsError(err: unknown): boolean {
  if (!err) return false;
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '').toLowerCase()
      : '';
  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : 0;
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    status === 429 ||
    code === 'auth/too-many-requests' ||
    code === 'resource-exhausted' ||
    msg.includes('auth/too-many-requests') ||
    msg.includes('too many requests') ||
    msg.includes('too-many-requests') ||
    msg.includes('too many attempts') ||
    /\b429\b/.test(msg)
  );
}

export function isNetworkError(err: unknown): boolean {
  if (!err) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '').toLowerCase()
      : '';
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'auth/network-request-failed' ||
    code === 'deadline-exceeded' ||
    msg.includes('network-request-failed') ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('client is offline') ||
    msg.includes('timeout') ||
    msg.includes('econnreset')
  );
}

/**
 * Exponential backoff retry helper ONLY for safe read operations (1s, 2s, 4s, max 3 tries).
 * Never use for writes like bookings or payments. Does not retry 429 or permission errors.
 */
export async function retryReadWithBackoff<T>(
  readFn: () => Promise<T>,
  options?: { delaysMs?: number[]; maxTries?: number }
): Promise<T> {
  const delays = options?.delaysMs ?? [1000, 2000, 4000];
  const maxTries = Math.min(3, Math.max(1, options?.maxTries ?? 3));
  let lastErr: unknown;

  for (let attempt = 0; attempt < maxTries; attempt += 1) {
    try {
      return await readFn();
    } catch (err) {
      lastErr = err;
      if (isTooManyRequestsError(err)) {
        throw err;
      }
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '').toLowerCase()
          : '';
      if (code === 'permission-denied' || code === 'unauthenticated' || code === 'not-found') {
        throw err;
      }
      if (attempt >= maxTries - 1) {
        throw err;
      }
      const waitMs = delays[attempt] ?? delays[delays.length - 1] ?? 1000;
      await new Promise((resolve) => window.setTimeout(resolve, waitMs));
    }
  }
  throw lastErr;
}

export function checkRateLimit(
  action: 'booking' | 'payment' | 'sos',
  scopeId: string,
  maxPerWindow: number,
  windowMs = 3600_000
): { allowed: boolean; count: number; flagged: boolean; cooldownSeconds: number; waitSeconds: number } {
  if (action === 'sos') {
    // SOS must NEVER be limited or blocked.
    return {
      allowed: true,
      count: 0,
      flagged: false,
      cooldownSeconds: 0,
      waitSeconds: 0,
    };
  }

  const now = Date.now();
  const key = `${action}_${scopeId}`;
  const bucket = readBucket(key);
  const recent = bucket.timestamps.filter((ts) => now - ts < windowMs).sort((a, b) => a - b);
  const cooldownSeconds =
    bucket.cooldownUntil > now ? Math.ceil((bucket.cooldownUntil - now) / 1000) : 0;
  const windowWaitSeconds =
    recent.length >= maxPerWindow && recent.length > 0
      ? Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000))
      : 0;
  const waitSeconds = Math.max(cooldownSeconds, windowWaitSeconds);

  return {
    allowed: cooldownSeconds === 0 && recent.length < maxPerWindow,
    count: recent.length,
    flagged: recent.length >= maxPerWindow,
    cooldownSeconds,
    waitSeconds,
  };
}

export function recordRateAction(action: 'booking' | 'payment' | 'sos', scopeId: string): void {
  if (action === 'sos') return;
  const now = Date.now();
  const key = `${action}_${scopeId}`;
  const bucket = readBucket(key);
  const recent = bucket.timestamps.filter((ts) => now - ts < 3600_000);
  recent.push(now);
  writeBucket(key, {
    timestamps: recent.slice(-20),
    failures: 0,
    cooldownUntil: 0,
  });
}

export function recordFailureCooldown(action: 'booking' | 'payment' | 'sos', scopeId: string): number {
  if (action === 'sos') return 0;
  const now = Date.now();
  const key = `${action}_${scopeId}`;
  const bucket = readBucket(key);
  const failures = bucket.failures + 1;
  const cooldownUntil =
    failures >= APP_CONFIG.rateLimits.maxFailuresBeforeCooldown
      ? now + APP_CONFIG.rateLimits.failureCooldownSeconds * 1000
      : bucket.cooldownUntil;
  writeBucket(key, {
    timestamps: bucket.timestamps.filter((ts) => now - ts < 3600_000),
    failures,
    cooldownUntil,
  });
  return cooldownUntil > now ? Math.ceil((cooldownUntil - now) / 1000) : 0;
}

// ---------- Cancellation & Refund Calculation ----------
export function calculateCancellationRefund(params: {
  booking: Booking;
  cancelledBy: 'customer' | 'partner' | 'admin_safety';
  nowMs?: number;
}): { refundPercent: number; refundAmount: number; policyLabel: string } {
  const { booking, cancelledBy } = params;
  const paidAmount = booking.paymentStatus === 'confirmed' || booking.paymentStatus === 'submitted'
    ? booking.totalAmount
    : 0;

  if (paidAmount <= 0) {
    return {
      refundPercent: 0,
      refundAmount: 0,
      policyLabel: 'No payment collected yet — free cancellation.',
    };
  }

  if (cancelledBy === 'partner') {
    return {
      refundPercent: 100,
      refundAmount: paidAmount,
      policyLabel: 'Partner cancellation always qualifies for a 100% full refund.',
    };
  }

  if (cancelledBy === 'admin_safety') {
    return {
      refundPercent: 100,
      refundAmount: paidAmount,
      policyLabel: 'Safety case approved by admin — 100% full refund.',
    };
  }

  const startMs = parseBookingStartMs(booking.date, booking.timeSlot);
  if (startMs === null) {
    return {
      refundPercent: 50,
      refundAmount: Math.round(paidAmount * 0.5),
      policyLabel: '50% refund pending admin review.',
    };
  }

  const hoursUntilStart = (startMs - (params.nowMs ?? Date.now())) / 3600_000;
  if (hoursUntilStart >= APP_CONFIG.cancellationPolicy.freeCancelHoursBefore) {
    return {
      refundPercent: 100,
      refundAmount: paidAmount,
      policyLabel: 'Free cancellation (24+ hours before the meet) — 100% refund.',
    };
  }
  if (hoursUntilStart > 0) {
    return {
      refundPercent: APP_CONFIG.cancellationPolicy.partialRefundPercent,
      refundAmount: Math.round(paidAmount * (APP_CONFIG.cancellationPolicy.partialRefundPercent / 100)),
      policyLabel: 'Cancelled within 24 hours of start — 50% refund.',
    };
  }
  return {
    refundPercent: 0,
    refundAmount: 0,
    policyLabel: 'After meet start time — no refund unless admin approves a safety case.',
  };
}

// ---------- Bot Protection (reCAPTCHA v3 adapter) ----------
export async function executeRecaptchaToken(
  action: 'sign_in' | 'partner_onboarding' | 'booking_create' | 'sos_alert'
): Promise<{ ok: boolean; token: string; flagged: boolean; mode: 'active' | 'placeholder' }> {
  const siteKey = (APP_CONFIG.appCheck.siteKey || '').trim();
  if (!APP_CONFIG.appCheck.enabled || !siteKey) {
    return { ok: true, token: '', flagged: false, mode: 'placeholder' };
  }
  try {
    const win = window as unknown as {
      grecaptcha?: {
        ready: (cb: () => void) => void;
        execute: (siteKey: string, opts: { action: string }) => Promise<string>;
      };
    };
    if (!win.grecaptcha?.ready || !win.grecaptcha?.execute) {
      return { ok: true, token: '', flagged: false, mode: 'placeholder' };
    }
    const token = await new Promise<string>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        reject(new Error('reCAPTCHA timeout'));
      }, 4000);
      try {
        win.grecaptcha!.ready(() => {
          try {
            Promise.resolve(win.grecaptcha!.execute(siteKey, { action }))
              .then((tok) => {
                window.clearTimeout(timer);
                resolve(tok);
              })
              .catch((err) => {
                window.clearTimeout(timer);
                reject(err);
              });
          } catch (err) {
            window.clearTimeout(timer);
            reject(err);
          }
        });
      } catch (err) {
        window.clearTimeout(timer);
        reject(err);
      }
    });
    return { ok: true, token, flagged: !token, mode: 'active' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // If reCAPTCHA key is invalid, a placeholder, or not loaded in api.js, fall back cleanly
    if (/invalid site key|not loaded in api\.js|placeholder/i.test(msg)) {
      return { ok: true, token: '', flagged: false, mode: 'placeholder' };
    }
    // Never hard-block SOS on a network/reCAPTCHA hiccup; only flag it.
    return {
      ok: action === 'sos_alert',
      token: '',
      flagged: true,
      mode: 'active',
    };
  }
}

// ---------- Device Performance Guard ----------
export function isLowEndDevice(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const cores = navigator.hardwareConcurrency || 8;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    return cores <= 4 || Boolean(reduced);
  } catch {
    return false;
  }
}
