import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  arrayBufferToBase64,
  base64ToUint8Array,
  buildFirestorePaymentProofRef,
  parseFirestorePaymentProofRef,
} from '../utils/velopalLogic';
import { db, uploadPaymentScreenshot } from './firebase';
import { compressKycImageToJpeg } from './selfieVideoService';

export interface PaymentScreenshotUploadResult {
  ref: string;
  mimeType: string;
  source: 'storage' | 'firestore' | 'none';
  failed: boolean;
}

export interface ResolvedPaymentScreenshot {
  url: string;
  isObjectUrl: boolean;
  source: 'storage' | 'firestore';
}

function base64ToObjectUrl(base64Data: string, mimeType: string): string {
  const bytes = base64ToUint8Array(base64Data);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: mimeType });
  return URL.createObjectURL(blob);
}

/**
 * Tries Firebase Storage first, falls back to compressed base64 stored at
 * payments/{bookingId}/proof/screenshot, and never throws so UTR & payment
 * details always reach the admin even when screenshot upload fails.
 */
export async function uploadPaymentScreenshotWithFallback(params: {
  bookingId: string;
  uid: string;
  file: File;
}): Promise<PaymentScreenshotUploadResult> {
  const { bookingId, uid, file } = params;

  // 1. Try Firebase Storage first
  try {
    const url = await uploadPaymentScreenshot(bookingId, uid, file);
    return {
      ref: url,
      mimeType: file.type || 'image/jpeg',
      source: 'storage',
      failed: false,
    };
  } catch {
    // Storage unavailable (Spark plan / unauthorized / bucket missing) -> fall back to Firestore
  }

  // 2. Fallback: compress JPEG in browser and store in Firestore subcollection
  try {
    const compressed = await compressKycImageToJpeg(file);
    const buf = await compressed.blob.arrayBuffer();
    const base64 = arrayBufferToBase64(buf);
    await setDoc(doc(db, 'payments', bookingId, 'proof', 'screenshot'), {
      data: base64,
      mimeType: compressed.mimeType,
      sizeBytes: compressed.sizeBytes,
      createdAt: serverTimestamp(),
    });
    return {
      ref: buildFirestorePaymentProofRef(bookingId),
      mimeType: compressed.mimeType,
      source: 'firestore',
      failed: false,
    };
  } catch {
    // Do not block submission — UTR & payment record must still reach admin
    return {
      ref: '',
      mimeType: '',
      source: 'none',
      failed: true,
    };
  }
}

export async function resolvePaymentScreenshot(params: {
  screenshotRef?: string | null;
  bookingId: string;
}): Promise<ResolvedPaymentScreenshot | null> {
  const { screenshotRef, bookingId } = params;
  const parsed = parseFirestorePaymentProofRef(screenshotRef);

  if (parsed) {
    try {
      const snap = await getDoc(doc(db, 'payments', parsed.bookingId, 'proof', 'screenshot'));
      if (!snap.exists()) return null;
      const data = snap.data() as Record<string, unknown>;
      const raw = typeof data.data === 'string' ? data.data : '';
      const mimeType =
        typeof data.mimeType === 'string' && data.mimeType ? data.mimeType : 'image/jpeg';
      if (!raw) return null;
      return {
        url: base64ToObjectUrl(raw, mimeType),
        isObjectUrl: true,
        source: 'firestore',
      };
    } catch {
      return null;
    }
  }

  if (screenshotRef && /^https?:\/\//i.test(screenshotRef.trim())) {
    return {
      url: screenshotRef.trim(),
      isObjectUrl: false,
      source: 'storage',
    };
  }

  // Secondary check: look up Firestore fallback proof even if screenshotRef is empty
  if (bookingId) {
    try {
      const snap = await getDoc(doc(db, 'payments', bookingId, 'proof', 'screenshot'));
      if (!snap.exists()) return null;
      const data = snap.data() as Record<string, unknown>;
      const raw = typeof data.data === 'string' ? data.data : '';
      const mimeType =
        typeof data.mimeType === 'string' && data.mimeType ? data.mimeType : 'image/jpeg';
      if (!raw) return null;
      return {
        url: base64ToObjectUrl(raw, mimeType),
        isObjectUrl: true,
        source: 'firestore',
      };
    } catch {
      return null;
    }
  }

  return null;
}
