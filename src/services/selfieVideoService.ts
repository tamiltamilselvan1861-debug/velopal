import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  KYC_IMAGE_MAX_BYTES,
  KYC_IMAGE_MAX_DIMENSION,
  KYC_IMAGE_QUALITY_STEPS,
  SELFIE_VIDEO_UPLOAD_ERROR_MSG,
  type VerificationFileType,
  arrayBufferToBase64,
  base64ToUint8Array,
  buildFirestoreVerificationFileRef,
  buildFirestoreVideoRef,
  computeScaledImageDimensions,
  computeVideoRetentionExpiryMs,
  isVideoRetentionExpired,
  parseFirestoreVerificationFileRef,
  parseFirestoreVideoRef,
  reassembleBase64Chunks,
  splitBase64IntoChunks,
} from '../utils/velopalLogic';
import { db, uploadPrivateKycAsset } from './firebase';

export interface SelfieVideoUploadResult {
  url: string;
  source: 'storage' | 'firestore';
  videoId?: string;
}

export interface VerificationFileUploadResult {
  url: string;
  source: 'storage' | 'firestore';
  sizeBytes: number;
  mimeType: string;
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Could not encode image.'));
      },
      'image/jpeg',
      quality
    );
  });
}

async function loadDrawableImage(
  file: File | Blob
): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; release: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        release: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image'));
      el.src = objectUrl;
    });
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      release: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

export async function compressKycImageToJpeg(file: File | Blob): Promise<{
  blob: Blob;
  mimeType: 'image/jpeg';
  sizeBytes: number;
}> {
  const source = await loadDrawableImage(file);
  try {
    let { width, height } = computeScaledImageDimensions(
      source.width,
      source.height,
      KYC_IMAGE_MAX_DIMENSION
    );

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D unavailable');
    }

    const renderAtSize = (w: number, h: number) => {
      canvas.width = w;
      canvas.height = h;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      source.draw(ctx, w, h);
    };

    renderAtSize(width, height);

    let bestBlob: Blob | null = null;
    for (const quality of KYC_IMAGE_QUALITY_STEPS) {
      const candidate = await canvasToJpegBlob(canvas, quality);
      bestBlob = candidate;
      if (candidate.size <= KYC_IMAGE_MAX_BYTES) {
        return { blob: candidate, mimeType: 'image/jpeg', sizeBytes: candidate.size };
      }
    }

    // Extra dimension step-down only if image is still > 250 KB at lowest quality
    for (let pass = 0; pass < 2 && bestBlob && bestBlob.size > KYC_IMAGE_MAX_BYTES; pass += 1) {
      width = Math.max(320, Math.round(width * 0.75));
      height = Math.max(320, Math.round(height * 0.75));
      renderAtSize(width, height);
      for (const q of [0.5, 0.35, 0.25]) {
        const candidate = await canvasToJpegBlob(canvas, q);
        bestBlob = candidate;
        if (candidate.size <= KYC_IMAGE_MAX_BYTES) {
          return { blob: candidate, mimeType: 'image/jpeg', sizeBytes: candidate.size };
        }
      }
    }

    if (!bestBlob) {
      throw new Error('Image compression produced empty output.');
    }
    return { blob: bestBlob, mimeType: 'image/jpeg', sizeBytes: bestBlob.size };
  } finally {
    source.release();
  }
}

export async function uploadVerificationImageWithFallback(params: {
  uid: string;
  fileType: VerificationFileType;
  file: File | Blob;
  onProgress?: (percent: number) => void;
}): Promise<VerificationFileUploadResult> {
  const { uid, fileType, file, onProgress } = params;
  const folder = fileType === 'idProof' ? 'id_proof' : 'address_proof';

  let compressed: { blob: Blob; mimeType: 'image/jpeg'; sizeBytes: number };
  try {
    onProgress?.(10);
    compressed = await compressKycImageToJpeg(file);
    onProgress?.(25);
  } catch {
    throw new Error(SELFIE_VIDEO_UPLOAD_ERROR_MSG);
  }

  // 1. Optional first try: Firebase Storage (skip/fallback silently on any Storage error)
  try {
    const fileName = `${fileType}_${Date.now()}.jpg`;
    const url = await uploadPrivateKycAsset(
      uid,
      folder,
      compressed.blob,
      fileName,
      'image',
      (pct) => onProgress?.(25 + Math.round(pct * 0.75))
    );
    return {
      url,
      source: 'storage',
      sizeBytes: compressed.sizeBytes,
      mimeType: compressed.mimeType,
    };
  } catch {
    // Storage failed on Spark plan / unauthorized / bucket missing -> fall back to Firestore
  }

  // 2. Firestore base64 fallback at verifications/{uid}/files/{fileType}
  try {
    onProgress?.(55);
    const buf = await compressed.blob.arrayBuffer();
    const base64 = arrayBufferToBase64(buf);
    onProgress?.(75);
    const fileDocRef = doc(db, 'verifications', uid, 'files', fileType);
    await setDoc(fileDocRef, {
      data: base64,
      mimeType: compressed.mimeType,
      sizeBytes: compressed.sizeBytes,
      createdAt: serverTimestamp(),
    });
    onProgress?.(100);
    return {
      url: buildFirestoreVerificationFileRef(uid, fileType),
      source: 'firestore',
      sizeBytes: compressed.sizeBytes,
      mimeType: compressed.mimeType,
    };
  } catch {
    throw new Error(SELFIE_VIDEO_UPLOAD_ERROR_MSG);
  }
}

export async function uploadSelfieVideoWithFallback(params: {
  uid: string;
  blob: Blob;
  durationSec: number;
  codeId?: string;
  onProgress?: (percent: number) => void;
}): Promise<SelfieVideoUploadResult> {
  const { uid, blob, durationSec, codeId, onProgress } = params;
  const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
  const fileName = `selfie_${Date.now()}_${durationSec}s.${ext}`;

  // 1. Optional first try: Firebase Storage
  try {
    const url = await uploadPrivateKycAsset(
      uid,
      'selfie_video',
      blob,
      fileName,
      'video',
      onProgress
    );
    return { url, source: 'storage' };
  } catch {
    // Storage failed (storage/unknown, storage/unauthorized, storage/bucket-not-found, CORS, etc.)
    // Silently fall back to private Firestore storage at verifications/{uid}/videos/{videoId}
  }

  // 2. Firestore base64 fallback (inline <= ~900 KB, else 700 KB chunks in chunks/{index})
  try {
    onProgress?.(10);
    const buf = await blob.arrayBuffer();
    const base64 = arrayBufferToBase64(buf);
    const mimeType = (blob.type || 'video/webm').slice(0, 80);
    const videoId = `vid_${Date.now()}`;
    const split = splitBase64IntoChunks(base64);

    onProgress?.(25);
    const videoDocRef = doc(db, 'verifications', uid, 'videos', videoId);
    await setDoc(videoDocRef, {
      data: split.inlineData,
      mimeType,
      sizeBytes: blob.size,
      codeId: (codeId || '').slice(0, 128),
      chunkCount: split.chunks.length,
      createdAt: serverTimestamp(),
    });

    if (split.chunked) {
      for (let index = 0; index < split.chunks.length; index += 1) {
        const chunkRef = doc(db, 'verifications', uid, 'videos', videoId, 'chunks', String(index));
        await setDoc(chunkRef, {
          index,
          data: split.chunks[index],
          createdAt: serverTimestamp(),
        });
        const pct = 25 + Math.round(((index + 1) / split.chunks.length) * 75);
        onProgress?.(Math.min(100, pct));
      }
    } else {
      onProgress?.(100);
    }

    return {
      url: buildFirestoreVideoRef(uid, videoId),
      source: 'firestore',
      videoId,
    };
  } catch {
    throw new Error(SELFIE_VIDEO_UPLOAD_ERROR_MSG);
  }
}

export interface ResolvedAdminVideo {
  playUrl: string;
  isObjectUrl: boolean;
  source: 'storage' | 'firestore';
}

function base64ToBlobObjectUrl(base64Data: string, mimeType: string): string {
  const bytes = base64ToUint8Array(base64Data);
  const blobBytes = new Uint8Array(bytes.byteLength);
  blobBytes.set(bytes);
  const blob = new Blob([blobBytes.buffer], { type: mimeType });
  return URL.createObjectURL(blob);
}

async function readFirestoreVideoBlobUrl(uid: string, videoId: string): Promise<string | null> {
  const videoSnap = await getDoc(doc(db, 'verifications', uid, 'videos', videoId));
  if (!videoSnap.exists()) return null;
  const raw = videoSnap.data() as Record<string, unknown>;
  const inlineData = typeof raw.data === 'string' ? raw.data : '';
  const mimeType = typeof raw.mimeType === 'string' && raw.mimeType ? raw.mimeType : 'video/webm';
  const chunkCount = typeof raw.chunkCount === 'number' ? raw.chunkCount : 0;

  let chunkDocs: Array<{ index: number; data: string }> = [];
  if (!inlineData || chunkCount > 0) {
    const chunksSnap = await getDocs(
      collection(db, 'verifications', uid, 'videos', videoId, 'chunks')
    );
    chunkDocs = chunksSnap.docs.map((d) => {
      const cd = d.data() as Record<string, unknown>;
      const parsedIdx = typeof cd.index === 'number' ? cd.index : Number(d.id);
      return {
        index: Number.isFinite(parsedIdx) ? parsedIdx : 0,
        data: typeof cd.data === 'string' ? cd.data : '',
      };
    });
  }

  const fullBase64 = reassembleBase64Chunks(inlineData, chunkDocs);
  if (!fullBase64) return null;
  return base64ToBlobObjectUrl(fullBase64, mimeType);
}

async function readLatestFirestoreVideoForUser(uid: string): Promise<string | null> {
  const snap = await getDocs(query(collection(db, 'verifications', uid, 'videos'), limit(10)));
  if (snap.empty) return null;
  const sorted = snap.docs
    .map((d) => {
      const data = d.data() as Record<string, unknown>;
      const createdAt =
        data.createdAt && typeof (data.createdAt as { toMillis?: () => number }).toMillis === 'function'
          ? (data.createdAt as { toMillis: () => number }).toMillis()
          : 0;
      return { id: d.id, createdAt };
    })
    .sort((a, b) => b.createdAt - a.createdAt);
  if (sorted.length === 0) return null;
  return readFirestoreVideoBlobUrl(uid, sorted[0].id);
}

async function readFirestoreFileBlobUrl(uid: string, fileType: VerificationFileType): Promise<string | null> {
  const fileSnap = await getDoc(doc(db, 'verifications', uid, 'files', fileType));
  if (!fileSnap.exists()) return null;
  const raw = fileSnap.data() as Record<string, unknown>;
  const data = typeof raw.data === 'string' ? raw.data : '';
  const mimeType = typeof raw.mimeType === 'string' && raw.mimeType ? raw.mimeType : 'image/jpeg';
  if (!data) return null;
  return base64ToBlobObjectUrl(data, mimeType);
}

export async function resolveAdminVerificationVideo(params: {
  uid: string;
  selfieVideoUrl?: string;
  preferFirestoreFallback?: boolean;
}): Promise<ResolvedAdminVideo | null> {
  const { uid, selfieVideoUrl, preferFirestoreFallback } = params;
  const firestoreRef = parseFirestoreVideoRef(selfieVideoUrl);

  if (firestoreRef) {
    const blobUrl = await readFirestoreVideoBlobUrl(firestoreRef.uid, firestoreRef.videoId);
    if (!blobUrl) return null;
    return { playUrl: blobUrl, isObjectUrl: true, source: 'firestore' };
  }

  if (!preferFirestoreFallback && selfieVideoUrl && /^https?:\/\//i.test(selfieVideoUrl)) {
    return { playUrl: selfieVideoUrl, isObjectUrl: false, source: 'storage' };
  }

  if (uid) {
    const blobUrl = await readLatestFirestoreVideoForUser(uid);
    if (blobUrl) {
      return { playUrl: blobUrl, isObjectUrl: true, source: 'firestore' };
    }
  }

  return null;
}

export async function resolveAdminVerificationFile(params: {
  uid: string;
  fileType: VerificationFileType;
  fileUrl?: string;
  preferFirestoreFallback?: boolean;
}): Promise<ResolvedAdminVideo | null> {
  const { uid, fileType, fileUrl, preferFirestoreFallback } = params;
  const firestoreRef = parseFirestoreVerificationFileRef(fileUrl);

  if (firestoreRef) {
    const blobUrl = await readFirestoreFileBlobUrl(firestoreRef.uid, firestoreRef.fileType);
    if (!blobUrl) return null;
    return { playUrl: blobUrl, isObjectUrl: true, source: 'firestore' };
  }

  if (!preferFirestoreFallback && fileUrl && /^https?:\/\//i.test(fileUrl)) {
    return { playUrl: fileUrl, isObjectUrl: false, source: 'storage' };
  }

  if (uid) {
    const blobUrl = await readFirestoreFileBlobUrl(uid, fileType);
    if (blobUrl) {
      return { playUrl: blobUrl, isObjectUrl: true, source: 'firestore' };
    }
  }

  return null;
}

export async function markVerificationVideosReviewed(uid: string): Promise<void> {
  if (!uid) return;
  const expiresAtMs = computeVideoRetentionExpiryMs(Date.now());
  const expiresTimestamp = Timestamp.fromMillis(expiresAtMs);

  try {
    const videosSnap = await getDocs(collection(db, 'verifications', uid, 'videos'));
    if (!videosSnap.empty) {
      await Promise.all(
        videosSnap.docs.map((videoDoc) =>
          updateDoc(videoDoc.ref, {
            reviewedAt: serverTimestamp(),
            expiresAt: expiresTimestamp,
          }).catch(() => {})
        )
      );
    }
  } catch {
    // Non-fatal
  }

  try {
    const filesSnap = await getDocs(collection(db, 'verifications', uid, 'files'));
    if (!filesSnap.empty) {
      await Promise.all(
        filesSnap.docs.map((fileDoc) =>
          updateDoc(fileDoc.ref, {
            reviewedAt: serverTimestamp(),
            expiresAt: expiresTimestamp,
          }).catch(() => {})
        )
      );
    }
  } catch {
    // Non-fatal
  }
}

export async function cleanupExpiredVerificationVideosForUsers(userIds: string[]): Promise<void> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean))).slice(0, 25);
  const nowMs = Date.now();
  for (const uid of uniqueIds) {
    try {
      const snap = await getDocs(collection(db, 'verifications', uid, 'videos'));
      for (const videoDoc of snap.docs) {
        const data = videoDoc.data() as Record<string, unknown>;
        const expRaw = data.expiresAt as { toMillis?: () => number } | undefined;
        const expMs = expRaw && typeof expRaw.toMillis === 'function' ? expRaw.toMillis() : null;
        if (expMs !== null && isVideoRetentionExpired(expMs, nowMs)) {
          const chunksSnap = await getDocs(
            collection(db, 'verifications', uid, 'videos', videoDoc.id, 'chunks')
          );
          await Promise.all(chunksSnap.docs.map((c) => deleteDoc(c.ref).catch(() => {})));
          await deleteDoc(videoDoc.ref).catch(() => {});
        }
      }
    } catch {
      // Ignore transient cleanup failures
    }

    try {
      const filesSnap = await getDocs(collection(db, 'verifications', uid, 'files'));
      for (const fileDoc of filesSnap.docs) {
        const data = fileDoc.data() as Record<string, unknown>;
        const expRaw = data.expiresAt as { toMillis?: () => number } | undefined;
        const expMs = expRaw && typeof expRaw.toMillis === 'function' ? expRaw.toMillis() : null;
        if (expMs !== null && isVideoRetentionExpired(expMs, nowMs)) {
          await deleteDoc(fileDoc.ref).catch(() => {});
        }
      }
    } catch {
      // Ignore transient cleanup failures
    }
  }
}
