import React, { useMemo, useRef, useState } from 'react';
import {
  buildEvalGraphGeometry,
  findNearestPlyForX,
  type EvalGraphPoint,
} from '../chess/evalGraph';
import type { AnalyzedMove } from '../chess/types';

interface EvalGraphProps {
  moves: AnalyzedMove[];
  activePly: number;
  onSelectPly: (ply: number) => void;
}

const DOT_COLOR: Record<string, string> = {
  brilliant: '#22D3EE',
  mistake: '#F97316',
  blunder: '#EF4444',
};

const GRAPH_W = 520;
const GRAPH_H = 104;

export const EvalGraph = React.memo(function EvalGraph({
  moves,
  activePly,
  onSelectPly,
}: EvalGraphProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoverPoint, setHoverPoint] = useState<EvalGraphPoint | null>(null);

  const geo = useMemo(
    () => buildEvalGraphGeometry(moves, GRAPH_W, GRAPH_H),
    [moves],
  );

  const activePoint = geo.points[Math.min(activePly, geo.points.length - 1)] ?? geo.points[0];

  function resolvePoint(clientX: number): EvalGraphPoint | null {
    const svg = svgRef.current;
    if (!svg || geo.points.length === 0) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return null;
    const svgX = ((clientX - rect.left) / rect.width) * GRAPH_W;
    const ply = findNearestPlyForX(geo.points, svgX);
    return geo.points[ply] ?? null;
  }

  function handlePointerMove(e: React.PointerEvent<SVGSVGElement>) {
    setHoverPoint(resolvePoint(e.clientX));
  }

  function handleClick(e: React.MouseEvent<SVGSVGElement>) {
    const pt = resolvePoint(e.clientX);
    if (pt) onSelectPly(pt.ply);
  }

  const keyDots = useMemo(
    () =>
      geo.points.filter(
        (pt) =>
          pt.classification === 'brilliant' ||
          pt.classification === 'mistake' ||
          pt.classification === 'blunder',
      ),
    [geo.points],
  );

  const readout = hoverPoint ?? activePoint;

  return (
    <div
      data-testid="eval-graph"
      className="rounded-xl border border-[#E5E5E2] dark:border-[#242731] bg-white dark:bg-[#17191F] p-3 space-y-2"
    >
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[#141518] dark:text-[#F4F5F7]">
          Advantage Graph
        </span>
        <span className="font-mono-num text-[#52555E] dark:text-[#9CA3AF]">
          {readout.ply === 0
            ? 'Start'
            : `Ply ${readout.ply} · ${readout.san}`}{' '}
          <strong className="text-[#141518] dark:text-[#F4F5F7] ml-1">
            {readout.label}
          </strong>
        </span>
      </div>

      <div className="relative rounded-lg overflow-hidden bg-[#1D1F25] border border-[#2C303C]">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${GRAPH_W} ${GRAPH_H}`}
          className="block w-full h-[92px] cursor-pointer select-none touch-none"
          role="slider"
          aria-label="Evaluation advantage timeline"
          aria-valuemin={0}
          aria-valuemax={Math.max(0, geo.points.length - 1)}
          aria-valuenow={activePly}
          tabIndex={0}
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHoverPoint(null)}
          onClick={handleClick}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') {
              e.preventDefault();
              e.stopPropagation();
              onSelectPly(Math.max(0, activePly - 1));
            } else if (e.key === 'ArrowRight') {
              e.preventDefault();
              e.stopPropagation();
              onSelectPly(Math.min(geo.points.length - 1, activePly + 1));
            }
          }}
        >
          <defs>
            <clipPath id="eval-graph-white-half">
              <rect x={0} y={0} width={GRAPH_W} height={geo.midY} />
            </clipPath>
            <clipPath id="eval-graph-black-half">
              <rect x={0} y={geo.midY} width={GRAPH_W} height={GRAPH_H - geo.midY} />
            </clipPath>
          </defs>

          {/* Subtle center equilibrium line */}
          <line
            x1={0}
            y1={geo.midY}
            x2={GRAPH_W}
            y2={geo.midY}
            stroke="rgba(156,163,175,0.4)"
            strokeWidth={1}
            strokeDasharray="3 3"
          />

          {/* White advantage fill (above midline) */}
          <path
            d={geo.whiteAreaPath}
            fill="rgba(244,245,247,0.92)"
            clipPath="url(#eval-graph-white-half)"
          />

          {/* Black advantage fill (below midline) */}
          <path
            d={geo.blackAreaPath}
            fill="rgba(63,68,81,0.92)"
            clipPath="url(#eval-graph-black-half)"
          />

          {/* Main eval line */}
          <path
            d={geo.linePath}
            fill="none"
            stroke="#E8B400"
            strokeWidth={1.75}
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {/* Critical moment markers */}
          {keyDots.map((pt) => (
            <circle
              key={`dot-${pt.ply}`}
              cx={pt.x}
              cy={pt.y}
              r={pt.ply === activePly ? 4.5 : 3}
              fill={DOT_COLOR[pt.classification ?? ''] ?? '#E8B400'}
              stroke="#141518"
              strokeWidth={1}
            />
          ))}

          {/* Hover vertical cursor */}
          {hoverPoint && (
            <line
              x1={hoverPoint.x}
              y1={0}
              x2={hoverPoint.x}
              y2={GRAPH_H}
              stroke="rgba(232,180,0,0.45)"
              strokeWidth={1.25}
            />
          )}

          {/* Active ply marker */}
          <line
            x1={activePoint.x}
            y1={0}
            x2={activePoint.x}
            y2={GRAPH_H}
            stroke="#E8B400"
            strokeWidth={1.75}
          />
          <circle
            cx={activePoint.x}
            cy={activePoint.y}
            r={4.2}
            fill="#E8B400"
            stroke="#141518"
            strokeWidth={1.5}
          />
        </svg>
      </div>
    </div>
  );
});
