import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Clock,
  Lock,
  RefreshCw,
  Square,
  Upload,
  Video,
} from 'lucide-react';
import { ArrowSquareOut, Camera as PhosphorCamera } from '@phosphor-icons/react';
import { APP_CONFIG } from '../config/appConfig';
import {
  requestMediaTestAndRelease,
  stopMediaStream,
  useAppPermissions,
} from '../services/mediaPermissions';
import type { PartnerLivenessCode } from '../types/velopal';
import {
  formatLivenessCode,
  getPermissionErrorDetail,
  isLivenessCodeExpired,
  parseFirestoreVideoRef,
  pickSupportedVideoMimeType,
  SELFIE_VIDEO_RECORDER_CONSTRAINTS,
  SELFIE_VIDEO_UPLOAD_ERROR_MSG,
  shouldSkipPermissionPreCheck,
  validateUploadFile,
  type PermissionErrorDetail,
} from '../utils/velopalLogic';
import { LiquidCopy } from './glass';
import { PermissionPreCheckSheet } from './PermissionPreCheckSheet';

interface SelfieVideoRecorderProps {
  existingUrl?: string;
  uploadedAt?: string;
  livenessCode: PartnerLivenessCode | null;
  requestingCode?: boolean;
  codeError?: string;
  isAuthenticated?: boolean;
  onRequestCode: () => Promise<{ ok: boolean; error?: string }>;
  onRecorded: (blob: Blob | null, durationSec: number) => void;
  onUploadVideo: (
    blob: Blob,
    durationSec: number,
    onProgress: (percent: number) => void
  ) => Promise<{ ok: boolean; url?: string; uploadedAt?: string; error?: string }>;
}

const RING_SIZE = 56;
const RING_STROKE = 4;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function SelfieVideoRecorder({
  existingUrl,
  uploadedAt,
  livenessCode,
  requestingCode = false,
  codeError = '',
  isAuthenticated = true,
  onRequestCode,
  onRecorded,
  onUploadVideo,
}: SelfieVideoRecorderProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const localBlobUrlRef = useRef<string | null>(null);
  const autoRequestedRef = useRef(false);
  const abortedRef = useRef(false);

  const {
    states: permStates,
    querying: permQuerying,
    refresh: refreshPermissions,
    markState,
  } = useAppPermissions(['camera', 'microphone']);

  const [cameraLoading, setCameraLoading] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState(existingUrl || '');
  const [recordedDuration, setRecordedDuration] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadedUrl, setUploadedUrl] = useState(existingUrl || '');
  const [error, setError] = useState('');
  const [permErrorDetail, setPermErrorDetail] = useState<PermissionErrorDetail | null>(null);
  const [requestingPerm, setRequestingPerm] = useState(false);
  const [preCheckDismissed, setPreCheckDismissed] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const minSec = APP_CONFIG.fileLimits.minSelfieVideoSec; // 8s
  const maxSec = APP_CONFIG.fileLimits.maxSelfieVideoSec; // 10s

  // Live tick for code expiry countdown
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const codeExpired = livenessCode ? isLivenessCodeExpired(livenessCode.expiresAt, nowMs) : false;
  const codeUsable = Boolean(livenessCode && !livenessCode.used && !codeExpired);

  const remainingExpirySec = livenessCode
    ? Math.max(0, Math.floor((Date.parse(livenessCode.expiresAt) - nowMs) / 1000))
    : 0;
  const expiryMin = Math.floor(remainingExpirySec / 60);
  const expirySec = remainingExpirySec % 60;

  // Automatically generate a fresh 6-digit code instantly when mounted without an active code
  useEffect(() => {
    if (autoRequestedRef.current || uploadedUrl || codeUsable || requestingCode) return;
    if (!isAuthenticated) return;
    autoRequestedRef.current = true;
    onRequestCode().catch(() => {});
  }, [isAuthenticated, uploadedUrl, codeUsable, requestingCode, onRequestCode]);

  const revokeLocalUrl = () => {
    if (localBlobUrlRef.current) {
      URL.revokeObjectURL(localBlobUrlRef.current);
      localBlobUrlRef.current = null;
    }
  };

  const stopTracks = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    stopMediaStream(streamRef.current, videoRef.current);
    streamRef.current = null;
    setCameraReady(false);
    setRecording(false);
  };

  const abortRecordingAndStop = () => {
    abortedRef.current = true;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore stop errors during cleanup
      }
    }
    recorderRef.current = null;
    stopTracks();
  };

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        abortRecordingAndStop();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      abortRecordingAndStop();
      revokeLocalUrl();
    };
  }, []);

  useEffect(() => {
    if (existingUrl && !previewUrl && !recordedBlob) {
      setPreviewUrl(existingUrl);
      setUploadedUrl(existingUrl);
    }
  }, [existingUrl, previewUrl, recordedBlob]);

  const openRealCameraStream = async () => {
    setError('');
    setPermErrorDetail(null);
    setCameraLoading(true);
    abortRecordingAndStop();
    abortedRef.current = false;
    revokeLocalUrl();
    setRecordedBlob(null);
    setPreviewUrl('');
    setUploadedUrl('');
    setRecordedDuration(0);
    setUploadProgress(0);
    onRecorded(null, 0);

    // Ensure there is always a fresh 6-digit code ready on screen (generated instantly with crypto.getRandomValues)
    if (!codeUsable) {
      onRequestCode().catch(() => {});
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      const detail = getPermissionErrorDetail(new Error('Camera requires HTTPS'), 'camera_mic');
      setCameraLoading(false);
      setPermErrorDetail(detail);
      setError(detail.message);
      setPreCheckDismissed(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: SELFIE_VIDEO_RECORDER_CONSTRAINTS.width },
          height: { ideal: SELFIE_VIDEO_RECORDER_CONSTRAINTS.height },
        },
        audio: true,
      });
      streamRef.current = stream;

      const videoEl = videoRef.current;
      if (!videoEl) {
        stopMediaStream(stream);
        streamRef.current = null;
        setCameraLoading(false);
        setError('Could not attach camera preview. Please tap Try again.');
        return;
      }

      videoEl.srcObject = stream;
      videoEl.muted = true;
      videoEl.playsInline = true;
      await videoEl.play().catch(() => {
        return new Promise<void>((resolve, reject) => {
          videoEl.onloadedmetadata = () => {
            videoEl.play().then(resolve).catch(reject);
          };
        });
      });

      markState('camera', 'granted');
      markState('microphone', 'granted');
      setPreCheckDismissed(true);
      setCameraReady(true);
    } catch (err) {
      stopTracks();
      const detail = getPermissionErrorDetail(err, 'camera_mic');
      setPermErrorDetail(detail);
      setError(detail.message);
      setPreCheckDismissed(false);
      if (detail.blocked) {
        markState('camera', 'denied');
        markState('microphone', 'denied');
      }
      void refreshPermissions();
    } finally {
      setCameraLoading(false);
    }
  };

  const handleAllowAndStart = async () => {
    setError('');
    setPermErrorDetail(null);
    setRequestingPerm(true);
    // Clear existing preview/recording before requesting so pre-check stays focused
    abortRecordingAndStop();
    revokeLocalUrl();
    setRecordedBlob(null);
    setPreviewUrl('');
    setUploadedUrl('');
    setRecordedDuration(0);
    setUploadProgress(0);
    onRecorded(null, 0);

    try {
      const testRes = await requestMediaTestAndRelease({
        video: true,
        audio: true,
        previousStream: streamRef.current,
      });
      if (!testRes.ok) {
        setPermErrorDetail(testRes.error);
        setError(testRes.error.message);
        setPreCheckDismissed(false);
        if (testRes.error.blocked) {
          markState('camera', 'denied');
          markState('microphone', 'denied');
        }
        void refreshPermissions();
        return;
      }
      markState('camera', 'granted');
      markState('microphone', 'granted');
      setPreCheckDismissed(true);
      await openRealCameraStream();
    } finally {
      setRequestingPerm(false);
    }
  };

  const handleTryAgainPermissions = async () => {
    setPermErrorDetail(null);
    setError('');
    await refreshPermissions();
    await handleAllowAndStart();
  };

  const handleStartCamera = async () => {
    const canSkip = shouldSkipPermissionPreCheck(['camera', 'microphone'], permStates);
    if (!canSkip) {
      await handleAllowAndStart();
      return;
    }
    await openRealCameraStream();
  };

  const stopRecording = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        setError('Could not finish recording cleanly. Please tap Try again.');
        stopTracks();
      }
    }
    setRecording(false);
  };

  const startRecording = () => {
    if (!streamRef.current) {
      setError('Camera stream is not active. Tap Start camera to begin.');
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      setError('Video recording is not supported in this browser. Please open VeloPal in Chrome or Safari.');
      return;
    }
    if (!codeUsable) {
      onRequestCode().catch(() => {});
    }

    setError('');
    chunksRef.current = [];
    setElapsedSec(0);
    abortedRef.current = false;

    try {
      const mimeType = pickSupportedVideoMimeType();
      const recorderOptions: MediaRecorderOptions = {
        videoBitsPerSecond: SELFIE_VIDEO_RECORDER_CONSTRAINTS.videoBitsPerSecond,
        audioBitsPerSecond: SELFIE_VIDEO_RECORDER_CONSTRAINTS.audioBitsPerSecond,
        ...(mimeType ? { mimeType } : {}),
      };
      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(streamRef.current, recorderOptions);
      } catch {
        recorder = mimeType
          ? new MediaRecorder(streamRef.current, { mimeType })
          : new MediaRecorder(streamRef.current);
      }

      let seconds = 0;
      let recorderFailed = false;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onerror = () => {
        recorderFailed = true;
        stopTracks();
        setError('Recording failed unexpectedly. Close other camera apps and tap Try again.');
      };
      recorder.onstop = () => {
        if (recorderFailed || abortedRef.current) {
          stopTracks();
          return;
        }
        const type = recorder.mimeType || mimeType || 'video/webm';
        const blob = new Blob(chunksRef.current, { type });
        stopTracks();

        if (blob.size === 0) {
          setError('No video data was captured. Please tap Try again and keep the app open while recording.');
          onRecorded(null, 0);
          return;
        }
        if (seconds < minSec) {
          setError(`Video was ${seconds}s. Please record at least ${minSec} seconds.`);
          onRecorded(null, 0);
          return;
        }
        const ext = type.includes('mp4') ? 'mp4' : 'webm';
        const check = validateUploadFile({ type, size: blob.size, name: `selfie.${ext}` }, 'video');
        if (!check.valid) {
          setError(check.error || 'Video exceeds 30 MB limit.');
          onRecorded(null, 0);
          return;
        }

        revokeLocalUrl();
        const url = URL.createObjectURL(blob);
        localBlobUrlRef.current = url;
        setRecordedBlob(blob);
        setPreviewUrl(url);
        setRecordedDuration(seconds);
        onRecorded(blob, seconds);
      };

      recorderRef.current = recorder;
      recorder.start(250);
      setRecording(true);

      timerRef.current = window.setInterval(() => {
        seconds += 1;
        setElapsedSec(seconds);
        if (seconds >= maxSec) {
          stopRecording();
        }
      }, 1000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setError(
        msg
          ? `Could not start recording: ${msg}. Try Chrome or Safari on HTTPS.`
          : 'This browser does not support in-app video recording. Please try Chrome or Safari on mobile.'
      );
    }
  };

  const handleSubmitVideo = async () => {
    if (!recordedBlob) {
      setError('Record a live selfie video first before submitting.');
      return;
    }
    setError('');
    setUploading(true);
    setUploadProgress(1);
    try {
      const res = await onUploadVideo(recordedBlob, recordedDuration, (pct) => {
        setUploadProgress(pct);
      });
      if (!res.ok) {
        setError(res.error || SELFIE_VIDEO_UPLOAD_ERROR_MSG);
        return;
      }
      if (res.url) {
        setUploadedUrl(res.url);
        if (parseFirestoreVideoRef(res.url) && localBlobUrlRef.current) {
          // Keep current session local blob playable cleanly while referencing private Firestore copy
          setPreviewUrl(localBlobUrlRef.current);
        } else {
          revokeLocalUrl();
          setPreviewUrl(res.url);
        }
        setRecordedBlob(null);
      }
    } catch {
      setError(SELFIE_VIDEO_UPLOAD_ERROR_MSG);
    } finally {
      setUploading(false);
    }
  };

  const progressRatio = Math.min(1, elapsedSec / maxSec);
  const strokeDashoffset = RING_CIRCUMFERENCE * (1 - progressRatio);
  const remainingRecordSec = Math.max(0, maxSec - elapsedSec);
  const isUploaded = Boolean(uploadedUrl && !recordedBlob && !cameraReady);

  const standaloneVerificationUrl = (() => {
    if (typeof window === 'undefined') return '?autostart=1&page=id_verification';
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('autostart', '1');
      url.searchParams.set('page', 'id_verification');
      return url.toString();
    } catch {
      return '?autostart=1&page=id_verification';
    }
  })();

  const isInIframe = (() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();

  const skipPreCheck = shouldSkipPermissionPreCheck(['camera', 'microphone'], permStates);
  const showPreCheckSheet =
    !cameraReady &&
    !previewUrl &&
    !cameraLoading &&
    ((!skipPreCheck && !preCheckDismissed) || Boolean(permErrorDetail));

  return (
    <div className="space-y-3.5">
      {/* 6-digit Liveness Code Card (instant crypto.getRandomValues — no Cloud Function) */}
      <div className="p-4 rounded-[22px] glass-subtle border border-[#7C5CFF]/30 space-y-2.5 text-center">
        <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
          <span className="text-[#7C5CFF] dark:text-[#d1c7ff] uppercase tracking-wider">
            Your Liveness Code
          </span>
          {codeUsable ? (
            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-300 tabular-nums">
              <Clock className="w-3.5 h-3.5" />
              Expires in {expiryMin}:{String(expirySec).padStart(2, '0')}
            </span>
          ) : livenessCode?.used ? (
            <span className="text-emerald-600 dark:text-emerald-300">Used with video</span>
          ) : codeExpired ? (
            <span className="text-rose-500">Expired — tap Get New Code</span>
          ) : null}
        </div>

        {livenessCode && !livenessCode.used && !codeExpired ? (
          <div className="space-y-2 flex flex-col items-center">
            <div
              aria-label={`Your 6-digit liveness verification code is ${livenessCode.code.split('').join(' ')}`}
              className="w-full font-display text-3xl sm:text-4xl font-extrabold tracking-[0.2em] text-slate-900 dark:text-white py-2.5 px-3 rounded-[18px] bg-white/60 dark:bg-white/10 backdrop-blur-xl border border-white/50 dark:border-white/25 tabular-nums select-all"
            >
              {formatLivenessCode(livenessCode.code)}
            </div>
            <LiquidCopy
              value={livenessCode.code}
              displayValue={`Copy ${formatLivenessCode(livenessCode.code)}`}
              size="sm"
              ariaLabel="Copy liveness verification code"
            />
          </div>
        ) : (
          <div className="py-3 px-4 rounded-[18px] bg-slate-900/5 dark:bg-white/5 text-xs text-slate-600 dark:text-slate-300">
            {livenessCode?.used && isUploaded
              ? `Code ${formatLivenessCode(livenessCode.code)} submitted with your video.`
              : livenessCode?.used
                ? 'This code was already used. Tap Get New Code to record a fresh video.'
                : codeExpired
                  ? 'Your previous code expired (10 min limit). Tap Get New Code to continue.'
                  : !isAuthenticated
                    ? 'Sign in with your account to generate your 6-digit code.'
                    : 'Tap Get New Code to generate your 6-digit verification code instantly.'}
          </div>
        )}

        <button
          type="button"
          disabled={requestingCode || recording || uploading}
          onClick={() => onRequestCode()}
          className="glass-btn min-h-[42px] px-4 rounded-full bg-[#7C5CFF]/15 hover:bg-[#7C5CFF]/25 dark:bg-[#7C5CFF]/25 text-[#4d32d1] dark:text-[#e6e0ff] border border-[#7C5CFF]/35 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${requestingCode ? 'animate-spin' : ''}`} />
          {requestingCode ? 'Generating...' : codeUsable ? 'Get New Code' : 'Generate 6-Digit Code'}
        </button>

        {codeError && (
          <div
            role="alert"
            className="text-xs text-rose-600 dark:text-rose-400 font-medium leading-relaxed flex items-start justify-center gap-1.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{codeError}</span>
          </div>
        )}
      </div>

      {/* Recording instruction */}
      <div className="p-3.5 rounded-[18px] bg-violet-500/10 border border-violet-500/20 text-xs text-slate-800 dark:text-slate-100 leading-relaxed">
        <strong>Say out loud:</strong> &ldquo;Look at the camera, say your name, then read this number out loud clearly.&rdquo; Record {minSec}–{maxSec} seconds live (front camera only, no gallery upload).
      </div>

      {/* Friendly Permission Pre-Check Sheet (skipped automatically when already granted) */}
      {showPreCheckSheet && !permQuerying && (
        <PermissionPreCheckSheet
          kind="camera_mic"
          states={permStates}
          requesting={requestingPerm || cameraLoading}
          errorDetail={permErrorDetail}
          standaloneParams={{ page: 'id_verification' }}
          onAllowAccess={handleAllowAndStart}
          onTryAgain={handleTryAgainPermissions}
        />
      )}

      {/* Single Permanently-Mounted Camera / Preview Viewport (never remounted across transitions) */}
      <div
        className={
          showPreCheckSheet
            ? 'hidden'
            : 'relative rounded-[24px] overflow-hidden bg-slate-900 aspect-[4/3] w-full flex items-center justify-center border border-white/15'
        }
      >
        {/* Always-mounted live <video> so srcObject attaches synchronously on user tap */}
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          className={`absolute inset-0 w-full h-full object-cover scale-x-[-1] transition-opacity duration-200 ${
            cameraReady ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        />

        {/* Recorded or uploaded playback preview */}
        {!cameraReady && previewUrl && !parseFirestoreVideoRef(previewUrl) && (
          <video
            src={previewUrl}
            controls
            playsInline
            className="relative z-10 w-full h-full object-cover bg-black"
          />
        )}
        {!cameraReady && previewUrl && parseFirestoreVideoRef(previewUrl) && (
          <div className="relative z-10 text-center px-6 py-6 text-slate-100 space-y-2 max-w-sm">
            <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-400" />
            <p className="text-xs font-bold text-emerald-200">Selfie video uploaded privately</p>
            <p className="text-[11px] text-slate-300">
              Your {minSec}–{maxSec}s verification video is saved securely for admin review.
            </p>
          </div>
        )}

        {/* Friendly placeholder / error state when neither camera nor preview is active */}
        {!cameraReady && !previewUrl && (
          <div className="relative z-10 text-center px-6 py-6 text-slate-100 space-y-2.5 max-w-sm">
            {cameraLoading ? (
              <>
                <RefreshCw className="w-9 h-9 mx-auto text-[#b4a4ff] animate-spin" />
                <p className="text-xs font-semibold">Starting front camera &amp; microphone...</p>
              </>
            ) : error ? (
              <>
                <AlertCircle className="w-10 h-10 mx-auto text-rose-400" />
                <p className="text-xs font-semibold text-rose-200 leading-relaxed">{error}</p>
              </>
            ) : (
              <>
                <Video className="w-10 h-10 mx-auto text-[#a695ff]" />
                <p className="text-xs font-semibold text-slate-200">
                  Front-camera live selfie video ({minSec}–{maxSec} sec)
                </p>
                <p className="text-[11px] text-slate-400">
                  Tap &ldquo;Start camera&rdquo; below and allow camera + mic access when prompted.
                </p>
              </>
            )}
          </div>
        )}

        {/* Very large glass digits overlaid at top of live camera view */}
        {cameraReady && livenessCode && !livenessCode.used && !codeExpired && (
          <div className="absolute top-3 left-3 right-3 z-20 flex justify-center pointer-events-none">
            <div className="px-4 py-2 rounded-[18px] bg-black/55 backdrop-blur-xl border border-white/35 text-white font-display text-2xl sm:text-3xl font-extrabold tracking-[0.2em] tabular-nums shadow-lg">
              {formatLivenessCode(livenessCode.code)}
            </div>
          </div>
        )}

        {/* Recording indicator + SVG countdown progress ring */}
        {recording && (
          <div className="absolute bottom-3 left-3 right-3 z-20 flex items-center justify-between gap-2 pointer-events-none">
            <div className="px-3 py-1.5 rounded-full bg-rose-600/95 text-white text-xs font-bold inline-flex items-center gap-1.5 tabular-nums shadow-md">
              <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
              REC {elapsedSec}s / {maxSec}s
            </div>

            <div className="relative w-14 h-14 flex items-center justify-center rounded-full bg-black/55 backdrop-blur-md">
              <svg width={RING_SIZE} height={RING_SIZE} className="-rotate-90">
                <circle
                  cx={RING_SIZE / 2}
                  cy={RING_SIZE / 2}
                  r={RING_RADIUS}
                  fill="none"
                  stroke="rgba(255,255,255,0.22)"
                  strokeWidth={RING_STROKE}
                />
                <circle
                  cx={RING_SIZE / 2}
                  cy={RING_SIZE / 2}
                  r={RING_RADIUS}
                  fill="none"
                  stroke="#FF4FA3"
                  strokeWidth={RING_STROKE}
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={strokeDashoffset}
                  className="transition-[stroke-dashoffset] duration-300 ease-linear"
                />
              </svg>
              <span className="absolute text-xs font-extrabold text-white tabular-nums">
                {remainingRecordSec}s
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Upload Progress Bar */}
      {uploading && (
        <div className="space-y-1.5 p-3 rounded-[16px] glass-subtle border border-[#7C5CFF]/25">
          <div className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-100 tabular-nums">
            <span>Uploading selfie video securely...</span>
            <span>{uploadProgress}%</span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-900/10 dark:bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#7C5CFF] to-[#FF4FA3] transition-[width] duration-150"
              style={{ width: `${Math.max(4, uploadProgress)}%` }}
            />
          </div>
        </div>
      )}

      {/* Uploaded confirmation */}
      {isUploaded && (
        <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>
            Selfie video uploaded privately
            {uploadedAt ? ` (${new Date(uploadedAt).toLocaleString()})` : ''}.
          </span>
        </div>
      )}

      {/* Ready-to-submit local recording notice */}
      {recordedBlob && !cameraReady && !uploading && (
        <div className="flex items-center gap-1.5 text-xs font-bold text-[#6344f5] dark:text-[#c7bcff]">
          <Video className="w-4 h-4 shrink-0" />
          <span>
            Preview ready ({recordedDuration}s) — tap Submit to upload privately, or Retake to redo.
          </span>
        </div>
      )}

      {/* Visible error banner below preview as well */}
      {error && (cameraReady || previewUrl) && (
        <div
          role="alert"
          className="p-3 rounded-[16px] bg-rose-500/12 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300 font-semibold flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Controls (hidden while pre-check sheet has primary Allow access CTA) */}
      {!showPreCheckSheet && (
      <div className="flex flex-wrap gap-2.5">
        {!cameraReady ? (
          recordedBlob ? (
            <>
              <button
                type="button"
                disabled={uploading}
                onClick={handleSubmitVideo}
                className="btn-gradient-primary min-h-[46px] px-6 text-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Upload className="w-4 h-4" />
                {uploading ? `Uploading ${uploadProgress}%` : 'Submit'}
              </button>
              <button
                type="button"
                disabled={uploading}
                onClick={handleStartCamera}
                className="glass-btn min-h-[46px] px-5 rounded-full glass-subtle text-xs font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className="w-4 h-4" />
                Retake
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={cameraLoading || uploading}
              onClick={handleStartCamera}
              className="btn-gradient-primary min-h-[46px] px-6 text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {error ? (
                <RefreshCw className="w-4 h-4" />
              ) : previewUrl ? (
                <RefreshCw className="w-4 h-4" />
              ) : (
                <Camera className="w-4 h-4" />
              )}
              {cameraLoading
                ? 'Starting camera...'
                : error
                  ? 'Try again'
                  : previewUrl
                    ? 'Retake'
                    : 'Start camera'}
            </button>
          )
        ) : !recording ? (
          <>
            <button
              type="button"
              onClick={startRecording}
              className="glass-btn min-h-[46px] px-5 rounded-full bg-rose-600 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Video className="w-4 h-4" />
              Start Recording ({minSec}–{maxSec}s)
            </button>
            <button
              type="button"
              onClick={stopTracks}
              className="glass-btn min-h-[46px] px-4 rounded-full glass-subtle text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={elapsedSec < minSec}
            onClick={stopRecording}
            className="glass-btn min-h-[46px] px-5 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            {elapsedSec < minSec ? `Keep reading (${minSec - elapsedSec}s min)` : 'Stop & Preview'}
          </button>
        )}

        {/* Always-available full-tab button to bypass iframe camera restrictions */}
        <a
          href={standaloneVerificationUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="glass-btn min-h-[46px] px-4 rounded-full glass-tint-sky text-xs font-extrabold text-slate-950 dark:text-white inline-flex items-center gap-1.5"
        >
          <ArrowSquareOut className="w-4 h-4" weight="bold" />
          Open verification in a new tab
        </a>
      </div>
      )}

      {/* Step-by-step camera permission guide (shown when error/iframe outside pre-check sheet) */}
      {!showPreCheckSheet && (error || isInIframe) && (
        <div className="p-4 rounded-[22px] glass-tint-yellow space-y-2.5 text-xs text-slate-900 dark:text-slate-100">
          <div className="flex items-center gap-2 font-extrabold font-display">
            <span className="w-7 h-7 rounded-xl bg-gradient-to-br from-[#FF8A3D] to-[#FF4D8D] text-white inline-flex items-center justify-center shrink-0">
              <PhosphorCamera className="w-4 h-4" weight="duotone" />
            </span>
            Camera blocked or inside a preview frame?
          </div>
          <ol className="list-decimal list-inside space-y-1 text-[11.5px] font-medium text-slate-800 dark:text-slate-200 leading-relaxed">
            <li>Tap <strong>Open verification in a new tab</strong> above so the camera runs in a full browser tab.</li>
            <li>When prompted, tap <strong>Allow</strong> for both Camera and Microphone.</li>
            <li>On iPhone/Android, check the address bar lock icon → <strong>Permissions</strong> → set Camera &amp; Mic to Allow.</li>
            <li>Come back and tap <strong>Try again</strong> (make sure no other app is using the camera).</li>
          </ol>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              disabled={cameraLoading || uploading}
              onClick={handleStartCamera}
              className="glass-btn min-h-[38px] px-4 rounded-full bg-white/85 dark:bg-slate-900/80 text-slate-950 dark:text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer border border-white/60"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Try again
            </button>
          </div>
        </div>
      )}

      {/* Privacy note */}
      <p className="flex items-start gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
        <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#7C5CFF] dark:text-[#c7bcff]" />
        <span>Your video is used only for verification and is not shown to customers.</span>
      </p>
    </div>
  );
}
