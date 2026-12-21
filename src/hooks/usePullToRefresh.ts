import { useEffect, useRef, useState } from 'react';

interface UsePullToRefreshOptions {
  enabled: boolean;
  onRefresh: () => Promise<void>;
  threshold?: number;
}

export function usePullToRefresh({
  enabled,
  onRefresh,
  threshold = 72,
}: UsePullToRefreshOptions) {
  const [pullDistance, setPullDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const startYRef = useRef<number | null>(null);
  const pullingRef = useRef(false);
  const refreshingRef = useRef(false);
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  useEffect(() => {
    if (!enabled) return;

    const onTouchStart = (e: TouchEvent) => {
      if (refreshingRef.current) return;
      if (window.scrollY > 2) return;
      if (e.touches.length !== 1) return;
      startYRef.current = e.touches[0].clientY;
      pullingRef.current = true;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!pullingRef.current || startYRef.current === null || refreshingRef.current) return;
      const dy = e.touches[0].clientY - startYRef.current;
      if (dy <= 0) {
        setPullDistance(0);
        return;
      }
      if (window.scrollY > 2) {
        pullingRef.current = false;
        setPullDistance(0);
        return;
      }
      // Smooth rubber-band damping
      const damped = Math.min(110, Math.round(dy * 0.45));
      setPullDistance(damped);
    };

    const onTouchEnd = () => {
      if (!pullingRef.current) return;
      pullingRef.current = false;
      startYRef.current = null;

      setPullDistance((current) => {
        if (current >= threshold && !refreshingRef.current) {
          refreshingRef.current = true;
          setRefreshing(true);
          void onRefreshRef
            .current()
            .catch(() => {})
            .finally(() => {
              refreshingRef.current = false;
              setRefreshing(false);
              setPullDistance(0);
            });
          return 52;
        }
        return 0;
      });
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [enabled, threshold]);

  return { pullDistance, refreshing, readyToRelease: pullDistance >= threshold };
}
