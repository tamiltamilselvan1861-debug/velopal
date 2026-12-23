import { APP_CONFIG } from '../config/appConfig';

export interface CompressedPhotoPair {
  thumbnailDataUrl: string;
  thumbnailBytes: number;
  fullDataUrl: string;
  fullBytes: number;
}

function approxDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const b64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  return Math.ceil((b64.length * 3) / 4);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image'));
    img.src = src;
  });
}

/**
 * Generates a tiny 120x120 JPEG thumbnail (< 8 KB) for listing cards
 * plus a compressed full portrait kept in the separate companion_photos doc.
 */
export async function compressCompanionPhotoPair(srcDataUrlOrBlobUrl: string): Promise<CompressedPhotoPair> {
  const img = await loadImage(srcDataUrlOrBlobUrl);

  // 1) Tiny 120x120 card thumbnail (strictly <= 8 KB target)
  const thumbSize = APP_CONFIG.rateLimits.thumbnailSizePx;
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = thumbSize;
  thumbCanvas.height = thumbSize;
  const tctx = thumbCanvas.getContext('2d');
  if (!tctx) {
    return {
      thumbnailDataUrl: srcDataUrlOrBlobUrl,
      thumbnailBytes: approxDataUrlBytes(srcDataUrlOrBlobUrl),
      fullDataUrl: srcDataUrlOrBlobUrl,
      fullBytes: approxDataUrlBytes(srcDataUrlOrBlobUrl),
    };
  }
  const minSide = Math.min(img.width, img.height);
  const sx = Math.max(0, (img.width - minSide) / 2);
  const sy = Math.max(0, (img.height - minSide) * 0.25); // bias slightly toward face top
  tctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, thumbSize, thumbSize);

  let thumbQuality = 0.68;
  let thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', thumbQuality);
  let thumbnailBytes = approxDataUrlBytes(thumbnailDataUrl);
  while (thumbnailBytes > APP_CONFIG.rateLimits.thumbnailMaxBytes && thumbQuality > 0.2) {
    thumbQuality -= 0.1;
    thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', thumbQuality);
    thumbnailBytes = approxDataUrlBytes(thumbnailDataUrl);
  }

  // 2) Full portrait (max 900px longest side, <= 180 KB) for companion_photos/{id}
  const maxFull = 900;
  const scale = Math.min(1, maxFull / Math.max(img.width, img.height));
  const fw = Math.max(1, Math.round(img.width * scale));
  const fh = Math.max(1, Math.round(img.height * scale));
  const fullCanvas = document.createElement('canvas');
  fullCanvas.width = fw;
  fullCanvas.height = fh;
  const fctx = fullCanvas.getContext('2d');
  let fullDataUrl = thumbnailDataUrl;
  let fullBytes = thumbnailBytes;
  if (fctx) {
    fctx.drawImage(img, 0, 0, fw, fh);
    let fq = 0.78;
    fullDataUrl = fullCanvas.toDataURL('image/jpeg', fq);
    fullBytes = approxDataUrlBytes(fullDataUrl);
    while (fullBytes > 175 * 1024 && fq > 0.35) {
      fq -= 0.1;
      fullDataUrl = fullCanvas.toDataURL('image/jpeg', fq);
      fullBytes = approxDataUrlBytes(fullDataUrl);
    }
  }

  return {
    thumbnailDataUrl,
    thumbnailBytes,
    fullDataUrl,
    fullBytes,
  };
}
