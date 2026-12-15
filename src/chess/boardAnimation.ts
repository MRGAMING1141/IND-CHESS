import { Chess, type PieceSymbol } from 'chess.js';
import type { PieceAnimationStyle, PieceColor } from './types';

export interface BoardPieceSnapshot {
  type: PieceSymbol;
  color: PieceColor;
}

export interface DustParticleSpec {
  id: number;
  dxPx: number;
  dyPx: number;
  sizePx: number;
  color: string;
  delayMs: number;
}

const FILES = 'abcdefgh';

export function squareToVisualCoords(
  square: string,
  orientation: 'white' | 'black',
): { col: number; row: number } {
  const fileIdx = FILES.indexOf(square[0] ?? 'a');
  const rank = Number(square[1] ?? '1');
  if (fileIdx < 0 || rank < 1 || rank > 8) {
    return { col: 0, row: 0 };
  }
  if (orientation === 'white') {
    return { col: fileIdx, row: 8 - rank };
  }
  return { col: 7 - fileIdx, row: rank - 1 };
}

/**
 * Computes starting visual translation offset (in square units) from `to` back to `from`,
 * so animating from `(dxSquares * 100%, dySquares * 100%)` to `(0, 0)` smoothly slides
 * the piece from `from` to `to` in either board orientation.
 */
export function computeMoveDeltaSquares(
  from: string,
  to: string,
  orientation: 'white' | 'black',
): { dxSquares: number; dySquares: number; manhattan: number } {
  const start = squareToVisualCoords(from, orientation);
  const end = squareToVisualCoords(to, orientation);
  const dxSquares = start.col - end.col;
  const dySquares = start.row - end.row;
  return {
    dxSquares,
    dySquares,
    manhattan: Math.abs(dxSquares) + Math.abs(dySquares),
  };
}

/** Builds an immutable square->piece snapshot map from a standard FEN string */
export function snapshotBoardFromFen(fen: string): Map<string, BoardPieceSnapshot> {
  const map = new Map<string, BoardPieceSnapshot>();
  try {
    const g = new Chess(fen);
    const board = g.board();
    for (let r = 0; r < 8; r += 1) {
      for (let c = 0; c < 8; c += 1) {
        const cell = board[r]?.[c];
        if (cell) {
          map.set(cell.square, { type: cell.type, color: cell.color });
        }
      }
    }
  } catch {
    // Return empty snapshot on invalid FEN
  }
  return map;
}

/** Builds a square->piece snapshot map from a custom 8x8 board matrix */
export function snapshotBoardFromMatrix(
  board: ({ type: PieceSymbol; color: PieceColor } | null)[][],
): Map<string, BoardPieceSnapshot> {
  const map = new Map<string, BoardPieceSnapshot>();
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const cell = board[r]?.[c];
      if (cell) {
        const sq = `${FILES[c]}${8 - r}`;
        map.set(sq, { type: cell.type, color: cell.color });
      }
    }
  }
  return map;
}

/**
 * Detects whether a move captured an opponent piece (direct target occupation or en passant)
 * by comparing the previous and next board snapshots.
 */
export function detectCapturedPieceForMove(
  prevPieces: Map<string, BoardPieceSnapshot>,
  nextPieces: Map<string, BoardPieceSnapshot>,
  from: string,
  to: string,
): { square: string; piece: BoardPieceSnapshot } | null {
  const movingBefore = prevPieces.get(from);
  const prevAtTarget = prevPieces.get(to);
  if (prevAtTarget && (!movingBefore || prevAtTarget.color !== movingBefore.color)) {
    return { square: to, piece: prevAtTarget };
  }

  // En passant check: pawn moves diagonally onto an empty square and enemy pawn next to `from` disappears
  if (movingBefore?.type === 'p' && !prevAtTarget && from[0] !== to[0]) {
    const epSquare = `${to[0]}${from[1]}`;
    const epPiece = prevPieces.get(epSquare);
    if (epPiece && epPiece.type === 'p' && epPiece.color !== movingBefore.color && !nextPieces.has(epSquare)) {
      return { square: epSquare, piece: epPiece };
    }
  }

  return null;
}

const DUST_COLORS = ['#F3EAD3', '#D9C295', '#E8B400', '#B39669', '#FFF6DA'];

/**
 * Generates deterministic radial dust/dirt burst particle vectors for capture feedback.
 */
export function buildDustBurstParticles(count: number = 14): DustParticleSpec[] {
  const out: DustParticleSpec[] = [];
  for (let i = 0; i < count; i += 1) {
    const angle = (Math.PI * 2 * i) / count + (i % 2 === 0 ? 0.16 : -0.14);
    const radius = i % 3 === 0 ? 38 : i % 2 === 0 ? 29 : 21;
    out.push({
      id: i,
      dxPx: Math.round(Math.cos(angle) * radius),
      dyPx: Math.round(Math.sin(angle) * radius),
      sizePx: i % 3 === 0 ? 10 : i % 2 === 0 ? 8 : 6,
      color: DUST_COLORS[i % DUST_COLORS.length],
      delayMs: (i % 4) * 16,
    });
  }
  return out;
}

/**
 * Computes Web Animations API keyframes and timing for moving a piece cleanly on the compositor.
 */
export function buildPieceFlightKeyframes(options: {
  dxSquares: number;
  dySquares: number;
  style: PieceAnimationStyle;
  pieceType: PieceSymbol;
}): { keyframes: Keyframe[]; durationMs: number; easing: string } {
  const { dxSquares, dySquares, style, pieceType } = options;
  const startTransform = `translate3d(${dxSquares * 100}%, ${dySquares * 100}%, 0)`;

  if (style === 'jump' || (style === 'slide' && pieceType === 'n')) {
    const isFullJump = style === 'jump';
    const liftPct = isFullJump ? -32 : -20;
    const peakScale = isFullJump ? 1.26 : 1.18;
    const midTransform = `translate3d(${dxSquares * 48}%, ${dySquares * 48 + liftPct}%, 0) scale(${peakScale})`;
    return {
      keyframes: [
        { transform: `${startTransform} scale(1)` },
        { transform: midTransform, offset: 0.48 },
        { transform: 'translate3d(0, 0, 0) scale(1)' },
      ],
      durationMs: isFullJump ? 380 : 350,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
    };
  }

  return {
    keyframes: [
      { transform: `${startTransform} scale(1.06)` },
      { transform: 'translate3d(0, 0, 0) scale(1)' },
    ],
    durationMs: 320,
    easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
  };
}
