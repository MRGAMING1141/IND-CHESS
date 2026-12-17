import React, { useEffect, useRef, useState } from 'react';
import { formatClock } from '../chess/validation';

interface ClockProps {
  baseTimeMs: number;
  isRunning: boolean;
  isUnlimited: boolean;
  isTurn?: boolean;
  isGameOver?: boolean;
  onTimeout?: () => void;
  className?: string;
}

/**
 * Isolated 200ms clock ticker. Owns its countdown state so ticking clocks
 * never trigger ChessBoard or parent page re-renders.
 */
export const Clock = React.memo(function Clock({
  baseTimeMs,
  isRunning,
  isUnlimited,
  onTimeout,
  className = '',
}: ClockProps) {
  const [displayMs, setDisplayMs] = useState(baseTimeMs);
  const timeoutFiredRef = useRef(false);
  const onTimeoutRef = useRef(onTimeout);
  onTimeoutRef.current = onTimeout;

  // Sync whenever authoritative baseTimeMs changes (e.g. move, pause, reset, server snapshot)
  useEffect(() => {
    setDisplayMs(baseTimeMs);
    timeoutFiredRef.current = baseTimeMs <= 0;
  }, [baseTimeMs]);

  useEffect(() => {
    if (!isRunning || isUnlimited || baseTimeMs <= 0) return;

    const startedAt = Date.now();
    const tick = () => {
      const elapsed = Date.now() - startedAt;
      const next = Math.max(0, baseTimeMs - elapsed);
      setDisplayMs(next);
      if (next === 0 && !timeoutFiredRef.current) {
        timeoutFiredRef.current = true;
        onTimeoutRef.current?.();
      }
    };

    tick();
    const id = window.setInterval(tick, 200);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        tick();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [baseTimeMs, isRunning, isUnlimited]);

  return <span className={className}>{formatClock(displayMs, isUnlimited)}</span>;
});
