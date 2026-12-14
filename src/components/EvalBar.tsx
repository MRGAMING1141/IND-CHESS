interface EvalBarProps {
  evalCpWhite: number;
  mateIn?: number | null;
  orientation?: 'white' | 'black';
}

export function EvalBar({ evalCpWhite, mateIn = null, orientation = 'white' }: EvalBarProps) {
  let whitePercent = 50;
  let label = '0.0';

  if (mateIn !== null && mateIn !== 0) {
    whitePercent = mateIn > 0 ? 100 : 0;
    label = `M${Math.abs(mateIn)}`;
  } else {
    const pawns = evalCpWhite / 100;
    // Smooth logistic clamp into 5%..95%
    const clamped = Math.max(-10, Math.min(10, pawns));
    whitePercent = Math.round(50 + 50 * (2 / (1 + Math.exp(-0.45 * clamped)) - 1));
    label = pawns > 0 ? `+${pawns.toFixed(1)}` : pawns.toFixed(1);
  }

  const topIsWhite = orientation === 'black';

  return (
    <div
      className="relative self-stretch w-7 sm:w-8 min-h-[240px] rounded-lg overflow-hidden border border-[#CFD8CB] dark:border-[#2E3C34] bg-[#242B26] shrink-0"
      aria-label={`Engine evaluation ${label}`}
      title={`Engine evaluation: ${label}`}
    >
      {/* White advantage fill anchored cleanly via absolute positioning so it stretches to 100% of sibling board height */}
      <div
        className={`absolute inset-x-0 bg-[#F2F4EE] transition-all duration-300 ${
          topIsWhite ? 'top-0' : 'bottom-0'
        }`}
        style={{ height: `${whitePercent}%` }}
      />

      {/* Midpoint marker */}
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
}
