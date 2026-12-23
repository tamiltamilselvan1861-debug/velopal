import { APP_CONFIG } from '../config/appConfig';
import type { SosAlert } from '../types/velopal';

const ADMIN_ALERTS_UNLOCKED_KEY = 'velopal_admin_alerts_unlocked_v1';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

export function hasUnlockedAdminAlerts(): boolean {
  try {
    const flag = localStorage.getItem(ADMIN_ALERTS_UNLOCKED_KEY) === '1';
    if (!flag) return false;
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function unlockAdminEmergencyAlerts(): Promise<{
  audioUnlocked: boolean;
  notificationPermission: NotificationPermission | 'unsupported';
}> {
  let audioUnlocked = false;
  try {
    const ctx = getAudioContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      const buffer = ctx.createBuffer(1, 1, 22050);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
      audioUnlocked = ctx.state === 'running';
    }
  } catch {
    audioUnlocked = false;
  }

  let notificationPermission: NotificationPermission | 'unsupported' = 'unsupported';
  if (typeof Notification !== 'undefined') {
    try {
      notificationPermission =
        Notification.permission === 'default'
          ? await Notification.requestPermission()
          : Notification.permission;
    } catch {
      notificationPermission = Notification.permission;
    }
  }

  try {
    localStorage.setItem(ADMIN_ALERTS_UNLOCKED_KEY, '1');
  } catch {
    // Ignore storage errors
  }

  return { audioUnlocked, notificationPermission };
}

export function showAdminSosBrowserNotification(alert: SosAlert): void {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
    return;
  }
  try {
    const notif = new Notification(`EMERGENCY SOS: ${alert.userName}`, {
      body: alert.locationDenied
        ? 'Location unavailable — call user or emergency contact immediately.'
        : alert.bookingId
          ? `Booking ${alert.bookingId} · Tap to view live map`
          : 'Live GPS active · Tap to respond immediately',
      tag: `velopal-sos-${alert.id}`,
      requireInteraction: true,
    });
    notif.onclick = () => {
      try {
        window.focus();
      } catch {
        // Ignore
      }
    };
  } catch {
    // Browser notification unavailable in embedded contexts
  }
}

/**
 * Free fallback email notification via EmailJS (works on Firebase Spark plan).
 * Replace placeholder keys inside APP_CONFIG.emailJs in src/config/appConfig.ts to activate.
 */
export async function sendSosEmailFallback(alert: SosAlert): Promise<boolean> {
  const { enabled, serviceId, templateId, publicKey, adminEmail } = APP_CONFIG.emailJs;
  if (!enabled || serviceId.startsWith('YOUR_') || templateId.startsWith('YOUR_') || publicKey.startsWith('YOUR_')) {
    return false;
  }

  try {
    const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: serviceId,
        template_id: templateId,
        user_id: publicKey,
        template_params: {
          to_email: adminEmail,
          alert_id: alert.id,
          user_name: alert.userName,
          user_role: alert.userRole,
          user_phone: alert.userPhone || 'Not provided',
          booking_id: alert.bookingId || 'None',
          maps_url: alert.mapsUrl || 'GPS unavailable',
          created_at: alert.createdAt,
        },
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Plays a continuous emergency siren loop until the returned cleanup function is called.
 */
export function playAdminSirenTone(): () => void {
  let stopped = false;
  let intervalId: number | null = null;

  try {
    const ctx = getAudioContext();
    if (!ctx) return () => {};
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const chirp = () => {
      if (stopped || ctx.state === 'closed') return;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      const now = ctx.currentTime;
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.linearRampToValueAtTime(1020, now + 0.35);
      osc.frequency.linearRampToValueAtTime(660, now + 0.72);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.14, now + 0.05);
      gain.gain.linearRampToValueAtTime(0.001, now + 0.75);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.78);
    };

    chirp();
    intervalId = window.setInterval(chirp, 950);
  } catch {
    // Browser autoplay policy may block audio until user interacts.
  }

  return () => {
    stopped = true;
    if (intervalId !== null) window.clearInterval(intervalId);
  };
}
