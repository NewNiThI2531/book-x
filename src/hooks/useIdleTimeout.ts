import { useEffect, useRef } from 'react';

const LAST_ACTIVITY_KEY = 'bookx_last_activity_at';
export const IDLE_TIMEOUT_MS = 20 * 60 * 1000; // 20 minutes

interface UseIdleTimeoutOptions {
  enabled: boolean;
  timeoutMs?: number;
  onTimeout: () => void;
}

/**
 * Automatically triggers `onTimeout` when the user is idle OR when the tab/screen
 * is hidden/backgrounded for longer than `timeoutMs` (default: 20 minutes).
 */
export function useIdleTimeout({
  enabled,
  timeoutMs = IDLE_TIMEOUT_MS,
  onTimeout,
}: UseIdleTimeoutOptions): void {
  const onTimeoutRef = useRef(onTimeout);
  onTimeoutRef.current = onTimeout;

  const lastActivityRef = useRef<number>(Date.now());
  const firedRef = useRef<boolean>(false);

  useEffect(() => {
    if (!enabled) {
      firedRef.current = false;
      return;
    }

    const now = Date.now();
    lastActivityRef.current = now;
    firedRef.current = false;
    try {
      sessionStorage.setItem(LAST_ACTIVITY_KEY, String(now));
    } catch {
      // ignore storage errors
    }

    const triggerIfExpired = (): boolean => {
      if (firedRef.current) return true;
      let storedTs = lastActivityRef.current;
      try {
        const raw = sessionStorage.getItem(LAST_ACTIVITY_KEY);
        if (raw) {
          const parsed = Number(raw);
          if (Number.isFinite(parsed) && parsed > 0) {
            storedTs = Math.min(storedTs, parsed);
          }
        }
      } catch {
        // ignore
      }

      if (Date.now() - storedTs >= timeoutMs) {
        firedRef.current = true;
        onTimeoutRef.current();
        return true;
      }
      return false;
    };

    let lastRecorded = now;
    const recordActivity = () => {
      if (firedRef.current) return;
      // If already expired before this interaction (e.g., laptop woke from sleep), sign out first
      if (triggerIfExpired()) return;

      const current = Date.now();
      // Throttle writes to once every 5 seconds for minimal overhead
      if (current - lastRecorded < 5000) return;
      lastRecorded = current;
      lastActivityRef.current = current;
      try {
        sessionStorage.setItem(LAST_ACTIVITY_KEY, String(current));
      } catch {
        // ignore
      }
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        triggerIfExpired();
      }
    };

    const events: (keyof WindowEventMap)[] = [
      'mousemove',
      'mousedown',
      'keydown',
      'touchstart',
      'scroll',
      'click',
    ];

    for (const ev of events) {
      window.addEventListener(ev, recordActivity, { passive: true });
    }
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    const intervalId = window.setInterval(triggerIfExpired, 15_000);

    return () => {
      for (const ev of events) {
        window.removeEventListener(ev, recordActivity);
      }
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.clearInterval(intervalId);
    };
  }, [enabled, timeoutMs]);
}
