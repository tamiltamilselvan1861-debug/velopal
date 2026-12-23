import { useEffect, useRef, useState } from 'react';
import { ArrowsClockwise, Camera, Trash, UploadSimple, Warning, X } from '@phosphor-icons/react';
import {
  requestMediaTestAndRelease,
  stopMediaStream,
  useAppPermissions,
} from '../services/mediaPermissions';
import {
  getPermissionErrorDetail,
  shouldSkipPermissionPreCheck,
  type PermissionErrorDetail,
} from '../utils/velopalLogic';
import { PermissionPreCheckSheet } from './PermissionPreCheckSheet';

interface SelfieCaptureFieldProps {
  existingUrl?: string;
  onChangeDataUrl: (dataUrl: string | null, meta?: { sizeBytes: number }) => void;
  onPhotoUpdatedToast?: () => void;
}

const TARGET_SIZE = 600;
const MAX_DATA_URL_BYTES = 150 * 1024; // < 150 KB target

function analyzeFaceLightingAndBlur(ctx: CanvasRenderingContext2D, size: number): string | null {
  const data = ctx.getImageData(0, 0, size, size).data;
  let lumSum = 0;
  let lumSqSum = 0;
  let edgeDiffSum = 0;
  let count = 0;
  const step = 4;

  for (let y = 0; y < size - step; y += step) {
    for (let x = 0; x < size - step; x += step) {
      const idx = (y * size + x) * 4;
      const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      lumSum += lum;
      lumSqSum += lum * lum;

      const idxRight = (y * size + (x + step)) * 4;
      const lumRight =
        0.299 * data[idxRight] + 0.587 * data[idxRight + 1] + 0.114 * data[idxRight + 2];
      edgeDiffSum += Math.abs(lum - lumRight);
      count += 1;
    }
  }

  if (count === 0) return null;
  const meanLum = lumSum / count;
  const variance = lumSqSum / count - meanLum * meanLum;
  const meanEdge = edgeDiffSum / count;

  if (meanLum < 34 || meanLum > 246) {
    return 'Use a clear, well-lit photo of your face';
  }
  if (variance < 160 && meanEdge < 2.2) {
    return 'Use a clear, well-lit photo of your face';
  }
  return null;
}

async function detectFaceIfSupported(canvas: HTMLCanvasElement): Promise<string | null> {
  try {
    const win = window as unknown as {
      FaceDetector?: new (opts?: { maxDetectedFaces?: number; fastMode?: boolean }) => {
        detect: (img: HTMLCanvasElement) => Promise<Array<{ boundingBox: DOMRectReadOnly }>>;
      };
    };
    if (typeof win.FaceDetector !== 'function') return null;
    const detector = new win.FaceDetector({ maxDetectedFaces: 3, fastMode: true });
    const faces = await detector.detect(canvas);
    if (faces.length === 0) {
      return 'Use a clear, well-lit photo of your face';
    }
    return null;
  } catch {
    return null;
  }
}

function encodeCompressedJpeg(canvas: HTMLCanvasElement): { dataUrl: string; sizeBytes: number } {
  const qualities = [0.85, 0.78, 0.7, 0.62, 0.52, 0.44];
  let bestUrl = canvas.toDataURL('image/jpeg', 0.8);
  let bestBytes = bestUrl.length;

  for (const q of qualities) {
    const candidate = canvas.toDataURL('image/jpeg', q);
    bestUrl = candidate;
    bestBytes = candidate.length;
    if (bestBytes <= MAX_DATA_URL_BYTES) {
      return { dataUrl: bestUrl, sizeBytes: bestBytes };
    }
  }

  // Fallback resize down to 480x480 if an unusually detailed photo stays > 150 KB
  const smaller = document.createElement('canvas');
  smaller.width = 480;
  smaller.height = 480;
  const sCtx = smaller.getContext('2d');
  if (sCtx) {
    sCtx.drawImage(canvas, 0, 0, 480, 480);
    for (const q of [0.75, 0.65, 0.55]) {
      const candidate = smaller.toDataURL('image/jpeg', q);
      bestUrl = candidate;
      bestBytes = candidate.length;
      if (bestBytes <= MAX_DATA_URL_BYTES) break;
    }
  }
  return { dataUrl: bestUrl, sizeBytes: bestBytes };
}

export function SelfieCaptureField({
  existingUrl,
  onChangeDataUrl,
  onPhotoUpdatedToast,
}: SelfieCaptureFieldProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rawImageRef = useRef<HTMLImageElement | null>(null);

  const {
    states: permStates,
    refresh: refreshPermissions,
    markState,
  } = useAppPermissions(['camera']);

  const [cameraActive, setCameraActive] = useState(false);
  const [showPreCheck, setShowPreCheck] = useState(false);
  const [requestingPerm, setRequestingPerm] = useState(false);
  const [permErrorDetail, setPermErrorDetail] = useState<PermissionErrorDetail | null>(null);
  const [preview, setPreview] = useState<string>(existingUrl || '');
  const [zoom, setZoom] = useState<number>(1);
  const [editingCrop, setEditingCrop] = useState(false);
  const [photoSizeKb, setPhotoSizeKb] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setPreview(existingUrl || '');
  }, [existingUrl]);

  const stopCamera = () => {
    stopMediaStream(streamRef.current, videoRef.current);
    streamRef.current = null;
    setCameraActive(false);
  };

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        stopCamera();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      stopCamera();
    };
  }, []);

  const renderCroppedSquare = async (
    source: CanvasImageSource,
    srcWidth: number,
    srcHeight: number,
    zoomLevel: number,
    mirror = false
  ) => {
    setErrorMsg('');
    const canvas = document.createElement('canvas');
    canvas.width = TARGET_SIZE;
    canvas.height = TARGET_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const baseSide = Math.min(srcWidth, srcHeight);
    const cropSide = baseSide / Math.max(1, zoomLevel);
    const sx = (srcWidth - cropSide) / 2;
    // Slight upper bias keeps head/face centered in portrait shots
    const sy = Math.max(0, (srcHeight - cropSide) * 0.35);

    if (mirror) {
      ctx.save();
      ctx.translate(TARGET_SIZE, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(source, sx, sy, cropSide, cropSide, 0, 0, TARGET_SIZE, TARGET_SIZE);
      ctx.restore();
    } else {
      ctx.drawImage(source, sx, sy, cropSide, cropSide, 0, 0, TARGET_SIZE, TARGET_SIZE);
    }

    const qualityIssue = analyzeFaceLightingAndBlur(ctx, TARGET_SIZE);
    if (qualityIssue) {
      setErrorMsg(qualityIssue);
      return;
    }

    const faceIssue = await detectFaceIfSupported(canvas);
    if (faceIssue) {
      setErrorMsg(faceIssue);
      return;
    }

    const { dataUrl, sizeBytes } = encodeCompressedJpeg(canvas);
    if (sizeBytes > 210 * 1024) {
      setErrorMsg('Photo could not be compressed under 150 KB. Try a simpler background.');
      return;
    }

    setPreview(dataUrl);
    setPhotoSizeKb(Math.max(1, Math.round(sizeBytes / 1024)));
    onChangeDataUrl(dataUrl, { sizeBytes });
    onPhotoUpdatedToast?.();
  };

  const openRealCamera = async () => {
    setErrorMsg('');
    setPermErrorDetail(null);
    stopCamera();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const detail = getPermissionErrorDetail(new Error('Camera requires HTTPS'), 'camera');
      setPermErrorDetail(detail);
      setShowPreCheck(true);
      setErrorMsg(detail.message);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      markState('camera', 'granted');
      setShowPreCheck(false);
      setCameraActive(true);
    } catch (err) {
      stopCamera();
      const detail = getPermissionErrorDetail(err, 'camera');
      setPermErrorDetail(detail);
      setErrorMsg(detail.message);
      setShowPreCheck(true);
      if (detail.blocked) {
        markState('camera', 'denied');
      }
      void refreshPermissions();
    }
  };

  const handleAllowCameraAccess = async () => {
    setErrorMsg('');
    setPermErrorDetail(null);
    setRequestingPerm(true);
    try {
      const res = await requestMediaTestAndRelease({
        video: true,
        audio: false,
        previousStream: streamRef.current,
      });
      if (!res.ok) {
        setPermErrorDetail(res.error);
        setErrorMsg(res.error.message);
        setShowPreCheck(true);
        if (res.error.blocked) {
          markState('camera', 'denied');
        }
        void refreshPermissions();
        return;
      }
      markState('camera', 'granted');
      setShowPreCheck(false);
      await openRealCamera();
    } finally {
      setRequestingPerm(false);
    }
  };

  const handleTryAgainCamera = async () => {
    setPermErrorDetail(null);
    setErrorMsg('');
    await refreshPermissions();
    await handleAllowCameraAccess();
  };

  const startCamera = async () => {
    setErrorMsg('');
    setPermErrorDetail(null);
    if (shouldSkipPermissionPreCheck(['camera'], permStates)) {
      await openRealCamera();
      return;
    }
    stopCamera();
    setShowPreCheck(true);
  };

  const captureFromCamera = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    rawImageRef.current = null;
    setEditingCrop(false);
    setZoom(1);
    await renderCroppedSquare(video, video.videoWidth, video.videoHeight, 1, true);
    stopCamera();
  };

  const handleFileChange = (file: File | null) => {
    if (!file) return;
    setErrorMsg('');
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please select an image file (JPG, PNG, or WebP).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = async () => {
        if (img.naturalWidth < 180 || img.naturalHeight < 180) {
          setErrorMsg('Use a clear, well-lit photo of your face (minimum 180×180px).');
          return;
        }
        rawImageRef.current = img;
        setZoom(1);
        setEditingCrop(true);
        await renderCroppedSquare(img, img.naturalWidth, img.naturalHeight, 1, false);
        stopCamera();
      };
      img.onerror = () => setErrorMsg('Could not read the selected image.');
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const handleZoomChange = async (nextZoom: number) => {
    setZoom(nextZoom);
    const img = rawImageRef.current;
    if (!img) return;
    await renderCroppedSquare(img, img.naturalWidth, img.naturalHeight, nextZoom, false);
  };

  const handleRemove = () => {
    stopCamera();
    rawImageRef.current = null;
    setEditingCrop(false);
    setZoom(1);
    setPhotoSizeKb(null);
    setPreview('');
    setErrorMsg('');
    setPermErrorDetail(null);
    onChangeDataUrl(null);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
            Partner Face Photo <span className="text-rose-500">*</span>
          </span>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Square 600×600px clear face photo (saved compressed &lt;150 KB, zero external uploads)
          </p>
        </div>
        {photoSizeKb !== null && (
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 shrink-0">
            {photoSizeKb} KB JPEG
          </span>
        )}
      </div>

      {showPreCheck && !cameraActive && (
        <PermissionPreCheckSheet
          kind="camera"
          states={permStates}
          requesting={requestingPerm}
          errorDetail={permErrorDetail}
          standaloneParams={{ page: 'partner_dashboard' }}
          onAllowAccess={handleAllowCameraAccess}
          onTryAgain={handleTryAgainCamera}
          onCancel={() => {
            setShowPreCheck(false);
            setPermErrorDetail(null);
            setErrorMsg('');
          }}
        />
      )}

      {/* Single Permanently-Mounted Video Preview Node */}
      <div
        className={
          cameraActive
            ? 'relative rounded-[22px] overflow-hidden bg-slate-900 max-w-xs mx-auto border border-white/25 shadow-lg'
            : 'hidden'
        }
      >
        <video
          ref={videoRef}
          playsInline
          muted
          className="w-full aspect-square object-cover scale-x-[-1]"
        />
        <div className="absolute bottom-3 inset-x-3 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={captureFromCamera}
            className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[#7C5CFF] to-[#FF4FA3] text-white text-xs font-bold shadow-lg cursor-pointer"
          >
            Take Selfie
          </button>
          <button
            type="button"
            onClick={stopCamera}
            aria-label="Cancel camera"
            className="w-10 h-10 rounded-full bg-black/60 text-white flex items-center justify-center cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {!cameraActive && !showPreCheck && (
        <div className="flex flex-wrap items-center gap-4">
          {preview ? (
            <img
              src={preview}
              alt="Partner face preview"
              className="w-24 h-24 rounded-[22px] object-cover object-top border-2 border-white/70 dark:border-white/25 shadow-md"
            />
          ) : (
            <div className="w-24 h-24 rounded-[22px] glass-subtle border border-dashed border-slate-400/50 flex flex-col items-center justify-center text-slate-500 dark:text-slate-400 gap-1">
              <Camera size={24} weight="duotone" />
              <span className="text-[10px] font-semibold">No photo</span>
            </div>
          )}

          <div className="flex flex-wrap gap-2 flex-1 min-w-[200px]">
            <button
              type="button"
              onClick={startCamera}
              className="glass-btn min-h-[42px] px-4 rounded-[14px] bg-gradient-to-r from-[#7C5CFF] to-[#FF4FA3] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-md cursor-pointer"
            >
              <Camera size={16} weight="fill" />
              {preview ? 'Retake Selfie' : 'Live Selfie'}
            </button>

            <label className="glass-btn min-h-[42px] px-4 rounded-[14px] glass-subtle text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
              {preview ? <ArrowsClockwise size={16} /> : <UploadSimple size={16} />}
              {preview ? 'Replace Photo' : 'Upload Photo'}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  e.target.value = '';
                  handleFileChange(f);
                }}
              />
            </label>

            {preview && (
              <button
                type="button"
                onClick={handleRemove}
                className="glass-btn min-h-[42px] px-3.5 rounded-[14px] bg-rose-500/12 border border-rose-500/25 text-rose-600 dark:text-rose-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash size={15} />
                Remove
              </button>
            )}
          </div>
        </div>
      )}

      {editingCrop && rawImageRef.current && (
        <div className="rounded-[16px] glass-subtle p-3 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-200">
            <span>Square Crop Zoom</span>
            <span className="tabular-nums">{zoom.toFixed(1)}×</span>
          </div>
          <input
            type="range"
            min={1}
            max={2}
            step={0.1}
            value={zoom}
            onChange={(e) => handleZoomChange(Number(e.target.value))}
            className="w-full accent-[#7C5CFF]"
          />
        </div>
      )}

      {errorMsg && (
        <div className="rounded-[14px] bg-amber-500/12 border border-amber-500/30 px-3 py-2 text-xs font-semibold text-amber-800 dark:text-amber-200 flex items-center gap-2">
          <Warning size={16} weight="duotone" className="text-amber-500 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
    </div>
  );
}
