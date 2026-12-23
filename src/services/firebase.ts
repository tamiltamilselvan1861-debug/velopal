import { initializeApp } from 'firebase/app';
import { ReCaptchaV3Provider, initializeAppCheck } from 'firebase/app-check';
import {
  GoogleAuthProvider,
  RecaptchaVerifier,
  createUserWithEmailAndPassword,
  getAuth,
  getRedirectResult,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  type ConfirmationResult,
  type UserCredential,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import { getDownloadURL, getStorage, ref, uploadBytes, uploadBytesResumable } from 'firebase/storage';
import { APP_CONFIG } from '../config/appConfig';
import { retryReadWithBackoff } from '../utils/productionGuards';
import { validateUploadFile } from '../utils/velopalLogic';

const app = initializeApp(APP_CONFIG.firebase);

export interface AppCheckRuntimeStatus {
  enabled: boolean;
  mode: 'active' | 'placeholder' | 'error';
  detail: string;
}

export let appCheckStatus: AppCheckRuntimeStatus = {
  enabled: false,
  mode: 'placeholder',
  detail: 'Placeholder reCAPTCHA v3 site key detected. Set VITE_RECAPTCHA_SITE_KEY to enable live App Check.',
};

if (typeof window !== 'undefined') {
  const siteKey = APP_CONFIG.appCheck.siteKey;
  if (APP_CONFIG.appCheck.enabled && siteKey) {
    try {
      if (APP_CONFIG.appCheck.debugToken) {
        (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN?: string }).FIREBASE_APPCHECK_DEBUG_TOKEN =
          APP_CONFIG.appCheck.debugToken;
      }
      initializeAppCheck(app, {
        provider: new ReCaptchaV3Provider(siteKey),
        isTokenAutoRefreshEnabled: true,
      });
      appCheckStatus = {
        enabled: true,
        mode: 'active',
        detail: 'Firebase App Check (reCAPTCHA v3) initialized with token auto-refresh.',
      };
    } catch (err) {
      appCheckStatus = {
        enabled: false,
        mode: 'error',
        detail: err instanceof Error ? err.message : 'App Check failed to initialize.',
      };
    }
  }
}

// Explicitly pass the provisioned database ID (never rely on default).
export const db = getFirestore(app, APP_CONFIG.firebase.firestoreDatabaseId);
export const auth = getAuth(app);
export const storage = getStorage(app);
storage.maxUploadRetryTime = 3500;
storage.maxOperationRetryTime = 3500;

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await retryReadWithBackoff(() => getDocFromServer(doc(db, 'test', 'connection')));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}

export function isMobileAuthDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent || '');
}

export type GoogleSignInResult =
  | { mode: 'popup'; credential: UserCredential }
  | { mode: 'redirect' };

/**
 * Primary Google sign-in: uses signInWithPopup and falls back to signInWithRedirect
 * when running on mobile or when the browser blocks popups.
 */
export async function signInWithGooglePopup(): Promise<GoogleSignInResult> {
  if (isMobileAuthDevice()) {
    await signInWithRedirect(auth, googleProvider);
    return { mode: 'redirect' };
  }
  try {
    const credential = await signInWithPopup(auth, googleProvider);
    return { mode: 'popup', credential };
  } catch (err) {
    const code =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      await signInWithRedirect(auth, googleProvider);
      return { mode: 'redirect' };
    }
    throw err;
  }
}

export async function handleGoogleRedirectResult(): Promise<UserCredential | null> {
  return getRedirectResult(auth);
}

let activePhoneRecaptcha: RecaptchaVerifier | null = null;

export function clearInvisiblePhoneRecaptcha(): void {
  if (activePhoneRecaptcha) {
    try {
      activePhoneRecaptcha.clear();
    } catch {
      // ignore cleanup errors
    }
    activePhoneRecaptcha = null;
  }
}

export function createInvisiblePhoneRecaptcha(containerId: string): RecaptchaVerifier {
  clearInvisiblePhoneRecaptcha();
  const verifier = new RecaptchaVerifier(auth, containerId, {
    size: 'invisible',
  });
  activePhoneRecaptcha = verifier;
  return verifier;
}

export async function sendPhoneOtp(
  phoneE164: string,
  verifier: RecaptchaVerifier
): Promise<ConfirmationResult> {
  return signInWithPhoneNumber(auth, phoneE164, verifier);
}

export async function confirmPhoneOtp(
  confirmation: ConfirmationResult,
  code: string
): Promise<UserCredential> {
  return confirmation.confirm(code.trim());
}

export async function signInWithEmail(email: string, password: string) {
  return signInWithEmailAndPassword(auth, email.trim(), password);
}

export async function signUpWithEmail(name: string, email: string, password: string) {
  const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
  if (name.trim()) {
    await updateProfile(credential.user, { displayName: name.trim() });
  }
  try {
    await sendEmailVerification(credential.user);
  } catch {
    // Email verification sending can be throttled; user still has session.
  }
  return credential;
}

export async function logOut() {
  return signOut(auth);
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
}

export async function uploadVerificationFile(userId: string, file: File): Promise<string> {
  const check = validateUploadFile(file, 'image');
  if (!check.valid && file.type !== 'application/pdf') {
    throw new Error(check.error || 'Invalid ID file.');
  }
  const safeName = sanitizeFileName(file.name);
  const storageRef = ref(storage, `private_kyc/${userId}/id_${Date.now()}_${safeName}`);
  await uploadBytes(storageRef, file, { contentType: file.type });
  return getDownloadURL(storageRef);
}

export async function uploadPrivateKycAsset(
  userId: string,
  folder: 'selfie_video' | 'id_proof' | 'address_proof',
  file: File | Blob,
  fileName: string,
  kind: 'image' | 'video',
  onProgress?: (percent: number) => void
): Promise<string> {
  const contentType = file.type || (kind === 'video' ? 'video/webm' : 'image/jpeg');
  const check = validateUploadFile({ type: contentType, size: file.size, name: fileName }, kind);
  if (!check.valid) {
    throw new Error(check.error || 'File failed validation.');
  }
  const safeName = sanitizeFileName(fileName);
  const storageRef = ref(storage, `private_kyc/${userId}/${folder}_${Date.now()}_${safeName}`);
  if (!onProgress) {
    await uploadBytes(storageRef, file, { contentType });
    return getDownloadURL(storageRef);
  }
  return new Promise<string>((resolve, reject) => {
    const task = uploadBytesResumable(storageRef, file, { contentType });
    task.on(
      'state_changed',
      (snapshot) => {
        if (snapshot.totalBytes > 0) {
          onProgress(Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100));
        }
      },
      (err) => reject(err),
      async () => {
        try {
          onProgress(100);
          const url = await getDownloadURL(task.snapshot.ref);
          resolve(url);
        } catch (err) {
          reject(err);
        }
      }
    );
  });
}

export async function uploadPaymentScreenshot(
  bookingId: string,
  userId: string,
  file: File
): Promise<string> {
  const check = validateUploadFile(file, 'image');
  if (!check.valid) {
    throw new Error(check.error || 'Screenshot must be an image up to 5 MB.');
  }
  const safeName = sanitizeFileName(file.name);
  const storageRef = ref(storage, `private_payments/${bookingId}/${userId}_${Date.now()}_${safeName}`);
  await uploadBytes(storageRef, file, { contentType: file.type });
  return getDownloadURL(storageRef);
}

export async function uploadPartnerPhoto(
  userId: string,
  file: File | Blob,
  fileName = 'face.jpg'
): Promise<string> {
  const contentType = file.type || 'image/jpeg';
  const check = validateUploadFile({ type: contentType, size: file.size, name: fileName }, 'image');
  if (!check.valid) {
    throw new Error(check.error || 'Photo must be an image up to 5 MB.');
  }
  const safeName = sanitizeFileName(fileName);
  const storageRef = ref(storage, `companions/${userId}/${Date.now()}_${safeName}`);
  await uploadBytes(storageRef, file, { contentType });
  return getDownloadURL(storageRef);
}

