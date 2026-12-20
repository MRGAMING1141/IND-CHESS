import { useEffect, useRef, type ReactNode } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Skull } from 'lucide-react';
import { computeHintArrowGeometry } from '../chess/boardAnimation';
import type { BoardPieceSnapshot } from '../chess/boardAnimation';
import type { PieceStyleId } from '../chess/types';
import { ChessPieceSvg } from '../components/ChessPieceSvg';
import './reel.css';

const CAPTURE_POP_PARTICLES = [
  { id: 0, dx: -24, dy: -20, color: '#FF6B9D' },
  { id: 1, dx: 24, dy: -22, color: '#E8B400' },
  { id: 2, dx: -26, dy: 16, color: '#FFFFFF' },
  { id: 3, dx: 25, dy: 18, color: '#FF9EBB' },
  { id: 4, dx: 0, dy: -28, color: '#34D399' },
];

const CHECKMATE_CONFETTI = [
  { id: 0, left: '16%', top: '20%', dx: -32, dy: 88, color: '#E8B400' },
  { id: 1, left: '28%', top: '14%', dx: -14, dy: 104, color: '#FF6B9D' },
  { id: 2, left: '42%', top: '12%', dx: 8, dy: 96, color: '#10B981' },
  { id: 3, left: '56%', top: '14%', dx: -8, dy: 110, color: '#FFE3EE' },
  { id: 4, left: '70%', top: '16%', dx: 18, dy: 94, color: '#E8B400' },
  { id: 5, left: '84%', top: '22%', dx: 30, dy: 86, color: '#FF9EBB' },
  { id: 6, left: '34%', top: '28%', dx: -22, dy: 80, color: '#34D399' },
  { id: 7, left: '66%', top: '26%', dx: 24, dy: 82, color: '#F43F5E' },
];

export function ReelBoardFrame({
  enabled,
  introActive,
  checkShakeKey,
  checkmateActive,
  children,
}: {
  enabled: boolean;
  introActive: boolean;
  checkShakeKey: number;
  checkmateActive: boolean;
  children: ReactNode;
}) {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const lastShakeRef = useRef<number>(checkShakeKey);

  useEffect(() => {
    if (!enabled) {
      lastShakeRef.current = checkShakeKey;
      return;
    }
    if (checkShakeKey > 0 && checkShakeKey !== lastShakeRef.current) {
      lastShakeRef.current = checkShakeKey;
      const el = frameRef.current;
      if (el && typeof el.animate === 'function') {
        try {
          el.animate(
            [
              { transform: 'translate3d(0, 0, 0)' },
              { transform: 'translate3d(-4px, 2px, 0)', offset: 0.2 },
              { transform: 'translate3d(4px, -2px, 0)', offset: 0.45 },
              { transform: 'translate3d(-3px, 0, 0)', offset: 0.7 },
              { transform: 'translate3d(3px, 1px, 0)', offset: 0.85 },
              { transform: 'translate3d(0, 0, 0)' },
            ],
            {
              duration: 200,
              easing: 'cubic-bezier(0.36, 0.07, 0.19, 0.97)',
              fill: 'none',
            },
          );
        } catch {
          // Ignore in restricted environments
        }
      }
    }
  }, [enabled, checkShakeKey]);

  if (!enabled) {
    return <>{children}</>;
  }

  return (
    <div className="reel-perspective-wrap relative w-full h-full">
      <div
        ref={frameRef}
        data-reel-active="true"
        className={`relative w-full h-full ${introActive ? 'reel-board-intro' : ''} ${
          checkmateActive ? 'reel-checkmate-zoom' : ''
        }`}
      >
        {children}
      </div>
    </div>
  );
}

export function ReelCapturePop({
  piece,
  pieceStyle,
  cartoonOutline,
}: {
  piece: BoardPieceSnapshot;
  pieceStyle: PieceStyleId;
  cartoonOutline?: boolean;
}) {
  return (
    <span
      data-testid="reel-capture-pop"
      aria-hidden="true"
      className="absolute inset-0 flex items-center justify-center pointer-events-none z-[18]"
    >
      <span className="w-full h-full flex items-center justify-center reel-capture-pop-piece">
        <ChessPieceSvg
          type={piece.type}
          color={piece.color}
          pieceStyle={pieceStyle}
          cartoonOutline={cartoonOutline}
        />
      </span>
      {CAPTURE_POP_PARTICLES.map((p) => (
        <div
          key={p.id}
          className="absolute w-2.5 h-2.5 rounded-full reel-capture-particle"
          style={
            {
              backgroundColor: p.color,
              '--rp-x': `${p.dx}px`,
              '--rp-y': `${p.dy}px`,
            } as React.CSSProperties
          }
        />
      ))}
    </span>
  );
}

export function ReelCheckPulse({ pulseKey }: { pulseKey: number }) {
  return (
    <span
      key={`check-pulse-${pulseKey}`}
      data-testid="reel-check-pulse"
      aria-hidden="true"
      className="absolute inset-0 pointer-events-none z-[16] reel-check-pulse-square"
    />
  );
}

export function ReelMoveBadge({
  badge,
  badgeKey,
}: {
  badge: '!!' | '★' | '??';
  badgeKey: string;
}) {
  const badgeTone =
    badge === '!!'
      ? 'bg-emerald-500 ring-2 ring-emerald-200'
      : badge === '★'
        ? 'bg-[#D4A400] ring-2 ring-[#FEF08A]'
        : 'bg-rose-600 ring-2 ring-rose-200';
  return (
    <div
      key={badgeKey}
      data-testid="reel-move-badge"
      aria-hidden="true"
      className={`absolute -top-1.5 -right-1.5 z-[28] pointer-events-none px-1.5 py-0.5 rounded-full text-[11px] font-black tracking-tight text-white shadow-md reel-badge-float ${badgeTone}`}
    >
      {badge}
    </div>
  );
}

export function ReelAttackArrow({
  from,
  to,
  orientation,
}: {
  from: string;
  to: string;
  orientation: 'white' | 'black';
}) {
  const geo = computeHintArrowGeometry(from, to, orientation);
  if (!geo) return null;

  return (
    <svg
      key={`reel-arrow-${from}-${to}-${orientation}`}
      data-testid="reel-attack-arrow"
      viewBox="0 0 800 800"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 w-full h-full z-[26] reel-attack-arrow-fade"
    >
      <line
        x1={geo.x1}
        y1={geo.y1}
        x2={geo.x2}
        y2={geo.y2}
        stroke="rgba(239, 68, 68, 0.42)"
        strokeWidth="26"
        strokeLinecap="round"
      />
      <polygon
        points="0,-26 42,0 0,26"
        fill="rgba(239, 68, 68, 0.42)"
        transform={`translate(${geo.tipX} ${geo.tipY}) rotate(${geo.angleDeg}) translate(-36 0)`}
      />
      <line
        x1={geo.x1}
        y1={geo.y1}
        x2={geo.x2}
        y2={geo.y2}
        stroke="#EF4444"
        strokeWidth="15"
        strokeLinecap="round"
      />
      <polygon
        points="0,-20 34,0 0,20"
        fill="#EF4444"
        transform={`translate(${geo.tipX} ${geo.tipY}) rotate(${geo.angleDeg}) translate(-32 0)`}
      />
    </svg>
  );
}

export function ReelTextPop({
  text,
  popKey,
}: {
  text: string | null;
  popKey: string | number;
}) {
  return (
    <AnimatePresence>
      {text && (
        <motion.div
          key={`meme-${popKey}`}
          data-testid="reel-text-pop"
          aria-hidden="true"
          initial={{ opacity: 0, scale: 0.5 }}
          animate={{ opacity: 1, scale: [0.5, 1.1, 1] }}
          exit={{ opacity: 0, scale: 0.96 }}
          transition={{ duration: 0.24, ease: 'easeOut' }}
          className="absolute inset-x-0 top-1/3 z-[29] pointer-events-none flex justify-center px-3"
        >
          <span className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white uppercase reel-meme-text-pop">
            {text}
          </span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function ReelCheckmateKingSkull() {
  return (
    <span
      data-testid="reel-king-skull"
      aria-hidden="true"
      className="absolute inset-0 z-[27] flex items-center justify-center pointer-events-none bg-rose-600/65"
    >
      <Skull className="w-[64%] h-[64%] text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]" />
    </span>
  );
}

export function ReelCheckmateVignette({ winnerConfetti }: { winnerConfetti: boolean }) {
  return (
    <div
      data-testid="reel-checkmate-vignette"
      aria-hidden="true"
      className="absolute inset-0 z-[24] pointer-events-none overflow-hidden"
      style={{
        background:
          'radial-gradient(circle at center, rgba(0,0,0,0) 48%, rgba(220,38,38,0.52) 100%)',
      }}
    >
      {winnerConfetti &&
        CHECKMATE_CONFETTI.map((c) => (
          <div
            key={c.id}
            className="absolute w-2.5 h-2.5 rounded-sm reel-confetti-piece"
            style={
              {
                left: c.left,
                top: c.top,
                backgroundColor: c.color,
                '--rc-x': `${c.dx}px`,
                '--rc-y': `${c.dy}px`,
              } as React.CSSProperties
            }
          />
        ))}
    </div>
  );
}
