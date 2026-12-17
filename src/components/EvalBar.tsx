import React, { useEffect, useRef, useState } from 'react';

interface EvalBarProps {
  evalCpWhite: number;
  mateIn?: number | null;
  orientation?: 'white' | 'black';
}

/**
 * Throttled (max 2 updates/sec) GPU-transform EvalBar using scaleY
 * so engine evaluation updates never trigger layout/height reflows or board re-renders.
 */
export const EvalBar = React.memo(function EvalBar({
  evalCpWhite,
  mateIn = null,
  orientation = 'white',
}: EvalBarProps) {
  const [throttled, setThrottled] = useState({ evalCpWhite, mateIn });
  const lastUpdateRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const fillRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const now = Date.now();
    const elapsed = now - lastUpdateRef.current;
    if (elapsed >= 500) {
      lastUpdateRef.current = now;
      setThrottled({ evalCpWhite, mateIn });
      return;
    }
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      lastUpdateRef.current = Date.now();
      setThrottled({ evalCpWhite, mateIn });
    }, 500 - elapsed);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [evalCpWhite, mateIn]);

  let whitePercent = 50;
  let label = '0.0';

  if (throttled.mateIn !== null && throttled.mateIn !== 0) {
    whitePercent = throttled.mateIn > 0 ? 100 : 0;
    label = `M${Math.abs(throttled.mateIn)}`;
  } else {
    const pawns = throttled.evalCpWhite / 100;
    const clamped = Math.max(-10, Math.min(10, pawns));
    whitePercent = Math.round(50 + 50 * (2 / (1 + Math.exp(-0.45 * clamped)) - 1));
    label = pawns > 0 ? `+${pawns.toFixed(1)}` : pawns.toFixed(1);
  }

  const topIsWhite = orientation === 'black';
  const scaleY = Math.max(0, Math.min(1, whitePercent / 100));

  useEffect(() => {
    if (fillRef.current) {
      fillRef.current.style.transform = `scaleY(${scaleY})`;
    }
  }, [scaleY]);

  return (
    <div
      className="relative self-stretch w-7 sm:w-8 min-h-[240px] rounded-lg overflow-hidden border border-[#CFD8CB] dark:border-[#2E3C34] bg-[#242B26] shrink-0"
      aria-label={`Engine evaluation ${label}`}
      title={`Engine evaluation: ${label}`}
    >
      <div
        ref={fillRef}
        className={`absolute inset-0 bg-[#F2F4EE] eval-fill-gpu ${
          topIsWhite ? 'origin-top' : 'origin-bottom'
        }`}
        style={{ transform: `scaleY(${scaleY})` }}
      />

      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-1/2 h-px bg-[#8A978E]/60 pointer-events-none z-[1]"
      />

      <span
        className={`absolute left-0 right-0 text-center text-[10px] font-mono-num font-bold leading-none px-0.5 select-none z-[2] ${
          whitePercent >= 50
            ? topIsWhite
              ? 'top-1.5 text-[#141D18]'
              : 'bottom-1.5 text-[#141D18]'
            : topIsWhite
              ? 'bottom-1.5 text-[#F2F4EE]'
              : 'top-1.5 text-[#F2F4EE]'
        }`}
      >
        {label}
      </span>
    </div>
  );
});
