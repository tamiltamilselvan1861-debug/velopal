import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { APP_CONFIG } from '../config/appConfig';
import { auth, db } from './firebase';

const OP_STATS_KEY = 'velopal_op_stats_v1';
const LAST_ERR_LOG_TS_KEY = 'velopal_last_err_ts';
const MIN_LOG_INTERVAL_MS = 4000;

interface DailyOpStats {
  day: string;
  reads: number;
  writes: number;
  failedUploads: number;
}

function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function readDailyStats(): DailyOpStats {
  const today = getTodayKey();
  if (typeof window === 'undefined') {
    return { day: today, reads: 0, writes: 0, failedUploads: 0 };
  }
  try {
    const raw = window.localStorage.getItem(OP_STATS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DailyOpStats>;
      if (parsed.day === today) {
        return {
          day: today,
          reads: Number(parsed.reads || 0),
          writes: Number(parsed.writes || 0),
          failedUploads: Number(parsed.failedUploads || 0),
        };
      }
    }
  } catch {
    // ignore storage failures
  }
  return { day: today, reads: 0, writes: 0, failedUploads: 0 };
}

function saveDailyStats(stats: DailyOpStats): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(OP_STATS_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage failures
  }
}

export function trackFirestoreOp(kind: 'read' | 'write', count = 1): void {
  const stats = readDailyStats();
  if (kind === 'read') stats.reads += Math.max(0, count);
  else stats.writes += Math.max(0, count);
  saveDailyStats(stats);
}

export function recordFailedUploadToday(): void {
  const stats = readDailyStats();
  stats.failedUploads += 1;
  saveDailyStats(stats);
}

export function getTodayHealthStats(): DailyOpStats {
  return readDailyStats();
}

/**
 * Strips emails, phone numbers, 12-digit UTRs, and long tokens so no personal data lands in error_logs.
 */
export function scrubPersonalData(input: string): string {
  return String(input || '')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[email]')
    .replace(/(?:\+?\d{1,3}[\s.-]?)?\d{10,12}/g, '[number]')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[token]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 280);
}

let lastWriteTs = 0;

export async function logAppError(params: {
  source: 'boundary' | 'window_error' | 'unhandled_rejection' | 'upload' | 'app';
  message: string;
  route?: string;
  severity?: 'error' | 'warning';
}): Promise<void> {
  const now = Date.now();
  if (now - lastWriteTs < MIN_LOG_INTERVAL_MS) return;
  try {
    const storedTs = Number(window.sessionStorage.getItem(LAST_ERR_LOG_TS_KEY) || 0);
    if (now - storedTs < MIN_LOG_INTERVAL_MS) return;
    window.sessionStorage.setItem(LAST_ERR_LOG_TS_KEY, String(now));
  } catch {
    // ignore
  }
  lastWriteTs = now;

  const cleanMessage = scrubPersonalData(params.message || 'Unknown error');
  const cleanRoute = scrubPersonalData(
    params.route || (typeof window !== 'undefined' ? window.location.pathname : '/')
  ).slice(0, 80);

  if (!auth.currentUser) {
    // Only authenticated users write error_logs to satisfy least-privilege Firestore rules.
    return;
  }

  try {
    await addDoc(collection(db, 'error_logs'), {
      source: params.source,
      severity: params.severity || 'error',
      message: cleanMessage || 'Unknown error',
      route: cleanRoute || '/',
      appVersion: APP_CONFIG.version,
      createdAt: serverTimestamp(),
    });
    trackFirestoreOp('write', 1);
  } catch {
    // Never recursively throw or alert inside the error logger.
  }
}

let handlersInstalled = false;

export function installGlobalErrorHandlers(): void {
  if (typeof window === 'undefined' || handlersInstalled) return;
  handlersInstalled = true;

  window.addEventListener('error', (event) => {
    const msg = event.message || event.error?.message || 'Runtime script error';
    void logAppError({ source: 'window_error', message: msg, severity: 'error' });
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const msg = reason instanceof Error ? reason.message : String(reason || 'Unhandled promise rejection');
    void logAppError({ source: 'unhandled_rejection', message: msg, severity: 'error' });
  });
}
