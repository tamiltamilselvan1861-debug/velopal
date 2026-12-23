import { useCallback, useEffect, useState } from 'react';
import {
  getPermissionErrorDetail,
  type AppPermissionName,
  type AppPermissionState,
  type PermissionErrorDetail,
} from '../utils/velopalLogic';

export const DEFAULT_PERMISSION_STATES: Record<AppPermissionName, AppPermissionState> = {
  camera: 'prompt',
  microphone: 'prompt',
  geolocation: 'prompt',
};

export function isRunningInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function getStandaloneAppUrl(extraParams?: Record<string, string>): string {
  if (typeof window === 'undefined') return '?autostart=1';
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('autostart', '1');
    if (extraParams) {
      for (const [k, v] of Object.entries(extraParams)) {
        if (v) url.searchParams.set(k, v);
      }
    }
    return url.toString();
  } catch {
    return '?autostart=1';
  }
}

export function stopMediaStream(
  stream: MediaStream | null | undefined,
  videoEl?: HTMLVideoElement | null
): void {
  if (stream) {
    stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // ignore stop errors on already-ended tracks
      }
    });
  }
  if (videoEl) {
    videoEl.srcObject = null;
  }
}

export async function querySinglePermission(name: AppPermissionName): Promise<{
  state: AppPermissionState;
  statusObj: PermissionStatus | null;
}> {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
    return { state: 'prompt', statusObj: null };
  }
  try {
    const statusObj = await navigator.permissions.query({ name: name as PermissionName });
    const raw = statusObj.state;
    const state: AppPermissionState =
      raw === 'granted' || raw === 'denied' || raw === 'prompt' ? raw : 'prompt';
    return { state, statusObj };
  } catch {
    return { state: 'prompt', statusObj: null };
  }
}

export function useAppPermissions(
  watch: AppPermissionName[] = ['camera', 'microphone', 'geolocation']
) {
  const [states, setStates] = useState<Record<AppPermissionName, AppPermissionState>>(
    DEFAULT_PERMISSION_STATES
  );
  const [querying, setQuerying] = useState<boolean>(true);
  const watchKey = watch.join(',');

  const refresh = useCallback(async (): Promise<Record<AppPermissionName, AppPermissionState>> => {
    const names = watchKey.split(',').filter(Boolean) as AppPermissionName[];
    const results = await Promise.all(
      names.map(async (name) => {
        const res = await querySinglePermission(name);
        return [name, res.state] as const;
      })
    );
    let merged: Record<AppPermissionName, AppPermissionState> = { ...DEFAULT_PERMISSION_STATES };
    setStates((prev) => {
      const next = { ...prev };
      for (const [name, st] of results) {
        next[name] = st;
      }
      merged = next;
      return next;
    });
    setQuerying(false);
    return merged;
  }, [watchKey]);

  useEffect(() => {
    let cancelled = false;
    const trackedStatuses: PermissionStatus[] = [];
    const names = watchKey.split(',').filter(Boolean) as AppPermissionName[];

    const setup = async () => {
      setQuerying(true);
      const entries = await Promise.all(
        names.map(async (name) => {
          const { state, statusObj } = await querySinglePermission(name);
          return { name, state, statusObj };
        })
      );
      if (cancelled) return;

      setStates((prev) => {
        const next = { ...prev };
        for (const item of entries) {
          next[item.name] = item.state;
        }
        return next;
      });
      setQuerying(false);

      for (const item of entries) {
        if (!item.statusObj) continue;
        trackedStatuses.push(item.statusObj);
        const statusRef = item.statusObj;
        const permName = item.name;
        statusRef.onchange = () => {
          if (cancelled) return;
          const nextState: AppPermissionState =
            statusRef.state === 'granted' || statusRef.state === 'denied' || statusRef.state === 'prompt'
              ? statusRef.state
              : 'prompt';
          setStates((prev) => ({ ...prev, [permName]: nextState }));
        };
      }
    };

    void setup();

    return () => {
      cancelled = true;
      for (const st of trackedStatuses) {
        st.onchange = null;
      }
    };
  }, [watchKey]);

  const markState = useCallback((name: AppPermissionName, next: AppPermissionState) => {
    setStates((prev) => ({ ...prev, [name]: next }));
  }, []);

  return { states, querying, refresh, markState };
}

export async function requestMediaTestAndRelease(options: {
  video: boolean;
  audio: boolean;
  previousStream?: MediaStream | null;
}): Promise<{ ok: true } | { ok: false; error: PermissionErrorDetail }> {
  stopMediaStream(options.previousStream);
  const kind = options.video && options.audio ? 'camera_mic' : 'camera';

  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return {
      ok: false,
      error: {
        code: 'Unsupported',
        title: 'Camera unavailable',
        message: 'Camera requires HTTPS and a supported browser. Open in a new tab or update browser settings.',
        blocked: false,
      },
    };
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: options.video ? { facingMode: 'user' } : false,
      audio: options.audio,
    });
    stopMediaStream(stream);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: getPermissionErrorDetail(err, kind),
    };
  }
}

export function requestLocationPermissionTest(): Promise<
  { ok: true; coords: { latitude: number; longitude: number } } | { ok: false; error: PermissionErrorDetail }
> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      resolve({
        ok: false,
        error: {
          code: 'Unsupported',
          title: 'GPS unavailable',
          message: 'Location is not supported on this browser or device.',
          blocked: false,
        },
      });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          ok: true,
          coords: { latitude: pos.coords.latitude, longitude: pos.coords.longitude },
        });
      },
      (err) => {
        resolve({
          ok: false,
          error: getPermissionErrorDetail(err, 'location'),
        });
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );
  });
}
