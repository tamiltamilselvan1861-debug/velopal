import { useCallback, useEffect, useRef, useState } from 'react';
import { formatCountdownMMSS } from '../utils/productionGuards';

export function useCountdown(initialSeconds = 0) {
  const [secondsLeft, setSecondsLeft] = useState(initialSeconds);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [secondsLeft > 0]);

  const start = useCallback((seconds: number) => {
    const safe = Math.max(1, Math.ceil(seconds));
    setSecondsLeft(safe);
  }, []);

  const reset = useCallback(() => {
    setSecondsLeft(0);
  }, []);

  return {
    secondsLeft,
    isActive: secondsLeft > 0,
    formatted: formatCountdownMMSS(secondsLeft),
    start,
    reset,
  };
}

/**
 * Prevents accidental repeated taps by ignoring calls within cooldownMs (default 800 ms).
 */
export function useTapGuard(cooldownMs = 800) {
  const lastTapRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const [isCoolingDown, setIsCoolingDown] = useState(false);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const canProceed = useCallback(() => {
    const now = Date.now();
    if (now - lastTapRef.current < cooldownMs) {
      return false;
    }
    lastTapRef.current = now;
    setIsCoolingDown(true);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setIsCoolingDown(false);
      timerRef.current = null;
    }, cooldownMs);
    return true;
  }, [cooldownMs]);

  return { isCoolingDown, canProceed };
}
