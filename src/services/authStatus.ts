import {
  onAuthStateChanged,
  sendEmailVerification,
  type User as FirebaseUser,
} from 'firebase/auth';
import { APP_CONFIG } from '../config/appConfig';
import { isTooManyRequestsError } from '../utils/productionGuards';
import { auth } from './firebase';

export type AuthStatusCode =
  | 'loading'
  | 'authenticated'
  | 'not_signed_in'
  | 'email_unverified'
  | 'session_expired';

export interface AuthStatus {
  ready: boolean;
  loading: boolean;
  isSignedIn: boolean;
  isVerified: boolean;
  isAnonymous: boolean;
  providerId: string;
  emailVerified: boolean;
  code: AuthStatusCode;
  reason: string | null;
  user: FirebaseUser | null;
}

export const AUTH_ERROR_MESSAGES = {
  NOT_SIGNED_IN: 'You are not signed in',
  EMAIL_UNVERIFIED: 'Your email is not verified yet',
  SESSION_EXPIRED: 'Your session expired, please sign in again',
} as const;

const SESSION_EXPIRED_CODES = new Set([
  'auth/user-token-expired',
  'auth/invalid-user-token',
  'auth/user-disabled',
  'auth/requires-recent-login',
  'auth/token-expired',
]);

let authReadyResolved = false;
let authReadyPromise: Promise<FirebaseUser | null> | null = null;

/**
 * Waits until Firebase Auth has finished restoring its persisted state
 * via onAuthStateChanged. Safe to call multiple times.
 */
export function waitForAuthReady(): Promise<FirebaseUser | null> {
  if (authReadyResolved) {
    return Promise.resolve(auth.currentUser);
  }
  if (authReadyPromise) {
    return authReadyPromise;
  }
  authReadyPromise = new Promise<FirebaseUser | null>((resolve) => {
    let settled = false;
    const unsub = onAuthStateChanged(
      auth,
      (user) => {
        if (!settled) {
          settled = true;
          authReadyResolved = true;
          unsub();
          resolve(user);
        }
      },
      () => {
        if (!settled) {
          settled = true;
          authReadyResolved = true;
          unsub();
          resolve(auth.currentUser);
        }
      }
    );
  });
  return authReadyPromise;
}

export function detectSignInProvider(user: FirebaseUser | null): string {
  if (!user) return 'none';
  const providers = user.providerData?.map((p) => p.providerId).filter(Boolean) ?? [];
  if (providers.includes('google.com')) return 'google.com';
  if (providers.includes('password')) return 'password';
  if (providers.length > 0) return providers[0];
  return user.isAnonymous ? 'anonymous' : 'unknown';
}

export function isGoogleSignIn(user: FirebaseUser | null): boolean {
  return detectSignInProvider(user) === 'google.com';
}

export function isSessionExpiredError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  if (SESSION_EXPIRED_CODES.has(code)) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return SESSION_EXPIRED_CODES.has(msg) || /token.*expired|user.*disabled|session.*expired/i.test(msg);
}

/**
 * Pure synchronous evaluator so React state and async helpers share exact logic.
 * - While auth is still loading, returns loading state (never an error).
 * - Anonymous or missing users are treated as not signed in.
 * - Google sign-in accounts are always treated as verified.
 * - Email/password accounts require emailVerified === true.
 */
export function evaluateAuthUser(user: FirebaseUser | null, ready: boolean): AuthStatus {
  if (!ready) {
    return {
      ready: false,
      loading: true,
      isSignedIn: false,
      isVerified: false,
      isAnonymous: false,
      providerId: 'none',
      emailVerified: false,
      code: 'loading',
      reason: null,
      user: null,
    };
  }

  if (!user || user.isAnonymous) {
    return {
      ready: true,
      loading: false,
      isSignedIn: false,
      isVerified: false,
      isAnonymous: Boolean(user?.isAnonymous),
      providerId: user?.isAnonymous ? 'anonymous' : 'none',
      emailVerified: false,
      code: 'not_signed_in',
      reason: AUTH_ERROR_MESSAGES.NOT_SIGNED_IN,
      user: null,
    };
  }

  const providerId = detectSignInProvider(user);
  const google = providerId === 'google.com';
  const emailVerified = Boolean(user.emailVerified);

  if (google) {
    return {
      ready: true,
      loading: false,
      isSignedIn: true,
      isVerified: true,
      isAnonymous: false,
      providerId,
      emailVerified,
      code: 'authenticated',
      reason: null,
      user,
    };
  }

  if (!emailVerified) {
    return {
      ready: true,
      loading: false,
      isSignedIn: true,
      isVerified: false,
      isAnonymous: false,
      providerId,
      emailVerified: false,
      code: 'email_unverified',
      reason: AUTH_ERROR_MESSAGES.EMAIL_UNVERIFIED,
      user,
    };
  }

  return {
    ready: true,
    loading: false,
    isSignedIn: true,
    isVerified: true,
    isAnonymous: false,
    providerId,
    emailVerified: true,
    code: 'authenticated',
    reason: null,
    user,
  };
}

/**
 * Shared live auth checker used across UI and booking creation.
 * Always waits for onAuthStateChanged readiness before evaluating.
 */
export async function getAuthStatus(options?: {
  waitForReady?: boolean;
  verifyToken?: boolean;
}): Promise<AuthStatus> {
  const shouldWait = options?.waitForReady ?? true;
  if (shouldWait) {
    await waitForAuthReady();
  } else if (!authReadyResolved) {
    return evaluateAuthUser(null, false);
  }

  const user = auth.currentUser;
  const status = evaluateAuthUser(user, true);

  if (options?.verifyToken && status.isSignedIn && user) {
    try {
      await user.getIdToken();
    } catch (err) {
      if (isSessionExpiredError(err)) {
        return {
          ...status,
          isSignedIn: false,
          isVerified: false,
          code: 'session_expired',
          reason: AUTH_ERROR_MESSAGES.SESSION_EXPIRED,
        };
      }
    }
  }

  return status;
}

export async function resendVerificationEmail(): Promise<{
  ok: boolean;
  error?: string;
  rateLimited?: boolean;
}> {
  await waitForAuthReady();
  const user = auth.currentUser;
  if (!user || user.isAnonymous) {
    return { ok: false, error: AUTH_ERROR_MESSAGES.NOT_SIGNED_IN };
  }
  if (isGoogleSignIn(user) || user.emailVerified) {
    return { ok: true };
  }
  try {
    await sendEmailVerification(user);
    return { ok: true };
  } catch (err) {
    if (isSessionExpiredError(err)) {
      return { ok: false, error: AUTH_ERROR_MESSAGES.SESSION_EXPIRED };
    }
    if (isTooManyRequestsError(err)) {
      return {
        ok: false,
        rateLimited: true,
        error: 'Too many attempts. Try again in 0:45. Use Google sign-in instead.',
      };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not send verification email.',
    };
  }
}

export async function refreshAuthVerification(): Promise<AuthStatus> {
  await waitForAuthReady();
  const user = auth.currentUser;
  if (!user || user.isAnonymous) {
    return evaluateAuthUser(null, true);
  }
  try {
    await user.reload();
    await user.getIdToken(true);
  } catch (err) {
    if (isSessionExpiredError(err)) {
      return {
        ready: true,
        loading: false,
        isSignedIn: false,
        isVerified: false,
        isAnonymous: false,
        providerId: detectSignInProvider(user),
        emailVerified: Boolean(user.emailVerified),
        code: 'session_expired',
        reason: AUTH_ERROR_MESSAGES.SESSION_EXPIRED,
        user,
      };
    }
  }
  return evaluateAuthUser(auth.currentUser, true);
}

/**
 * Checks whether the current browser hostname matches a standard authorized domain
 * for Firebase Auth (or reports unauthorized if Firebase returned auth/unauthorized-domain).
 */
export function getDomainAuthorizationStatus(lastAuthErrorCode?: string | null): {
  authorized: boolean;
  hostname: string;
} {
  if (typeof window === 'undefined') {
    return { authorized: true, hostname: 'server' };
  }
  const hostname = window.location.hostname.toLowerCase();
  if (lastAuthErrorCode === 'auth/unauthorized-domain') {
    return { authorized: false, hostname };
  }
  const configuredAuthDomain = (APP_CONFIG.firebase.authDomain || '').toLowerCase().trim();
  const allowedExact = new Set(['localhost', '127.0.0.1', '[::1]']);
  if (configuredAuthDomain && !configuredAuthDomain.startsWith('your_')) {
    allowedExact.add(configuredAuthDomain);
  }
  const allowedSuffixes = [
    '.firebaseapp.com',
    '.web.app',
    '.run.app',
    '.aistudio.google.com',
  ];
  const matches =
    allowedExact.has(hostname) || allowedSuffixes.some((suffix) => hostname.endsWith(suffix));
  return { authorized: matches, hostname };
}
