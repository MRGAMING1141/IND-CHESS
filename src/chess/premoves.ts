import { Chess, type PieceSymbol, type Square } from 'chess.js';
import type { PieceColor } from './types';

export interface PremoveMove {
  from: Square;
  to: Square;
  promotion?: PieceSymbol;
}

const VALID_SQUARE_RE = /^[a-h][1-8]$/;

/** Returns true when `square` holds a piece belonging to `myColor` in `fen` (for premove pickup). */
export function isOwnPiecePremoveCandidate(
  fen: string,
  square: string,
  myColor: PieceColor,
): boolean {
  if (!VALID_SQUARE_RE.test(square)) return false;
  try {
    const chess = new Chess(fen);
    const piece = chess.get(square as Square);
    return Boolean(piece && piece.color === myColor);
  } catch {
    return false;
  }
}

/**
 * Checks whether `from -> to` is a plausible premove shape for the piece on `from`,
 * ignoring blockers, checks, and current occupancy of `to` so players can queue
 * conditional recaptures, sliding moves, and castling while waiting.
 */
export function isPotentialPremoveMove(
  fen: string,
  from: Square,
  to: Square,
  myColor: PieceColor,
): boolean {
  if (from === to) return false;
  if (!VALID_SQUARE_RE.test(from) || !VALID_SQUARE_RE.test(to)) return false;
  try {
    const chess = new Chess(fen);
    const piece = chess.get(from);
    if (!piece || piece.color !== myColor) return false;

    const fromFile = from.charCodeAt(0) - 97;
    const fromRank = Number(from[1]) - 1;
    const toFile = to.charCodeAt(0) - 97;
    const toRank = Number(to[1]) - 1;
    const df = toFile - fromFile;
    const dr = toRank - fromRank;
    const adf = Math.abs(df);
    const adr = Math.abs(dr);

    switch (piece.type) {
      case 'p': {
        const dir = myColor === 'w' ? 1 : -1;
        const startRank = myColor === 'w' ? 1 : 6;
        if (df === 0 && dr === dir) return true;
        if (df === 0 && dr === 2 * dir && fromRank === startRank) return true;
        if (adf === 1 && dr === dir) return true;
        return false;
      }
      case 'n':
        return (adf === 1 && adr === 2) || (adf === 2 && adr === 1);
      case 'b':
        return adf === adr && adf > 0;
      case 'r':
        return (df === 0 || dr === 0) && (adf > 0 || adr > 0);
      case 'q':
        return df === 0 || dr === 0 || adf === adr;
      case 'k': {
        if (adf <= 1 && adr <= 1) return true;
        const homeRank = myColor === 'w' ? 0 : 7;
        return fromRank === homeRank && fromFile === 4 && dr === 0 && adf === 2;
      }
      default:
        return false;
    }
  } catch {
    return false;
  }
}

/** Converts a chess square into percentage center coordinates (0–100) for SVG overlays. */
export function squareToBoardCenterPct(
  square: string,
  orientation: 'white' | 'black',
): { x: number; y: number } | null {
  if (!VALID_SQUARE_RE.test(square)) return null;
  const fileIdx = square.charCodeAt(0) - 97;
  const rankIdx = Number(square[1]) - 1;
  const col = orientation === 'white' ? fileIdx : 7 - fileIdx;
  const row = orientation === 'white' ? 7 - rankIdx : rankIdx;
  return {
    x: (col + 0.5) * 12.5,
    y: (row + 0.5) * 12.5,
  };
}

/** Determines default promotion piece when a pawn premoves onto the back rank. */
export function resolvePremovePromotion(
  fen: string,
  from: Square,
  to: Square,
  myColor: PieceColor,
  explicitPromotion?: PieceSymbol,
): PieceSymbol | undefined {
  if (explicitPromotion) return explicitPromotion;
  try {
    const chess = new Chess(fen);
    const piece = chess.get(from);
    if (!piece || piece.type !== 'p' || piece.color !== myColor) return undefined;
    const targetRank = to[1];
    if ((myColor === 'w' && targetRank === '8') || (myColor === 'b' && targetRank === '1')) {
      return 'q';
    }
    return undefined;
  } catch {
    return undefined;
  }
}

/**
 * Validates whether a queued premove can legally execute right now in `fen`.
 * Returns the exact move arguments if legal, or null if it should be cancelled.
 */
export function tryValidatePremoveExecution(
  fen: string,
  premove: PremoveMove,
  myColor: PieceColor,
): PremoveMove | null {
  if (premove.from === premove.to) return null;
  if (!VALID_SQUARE_RE.test(premove.from) || !VALID_SQUARE_RE.test(premove.to)) return null;
  try {
    const chess = new Chess(fen);
    if (chess.isGameOver() || chess.turn() !== myColor) return null;
    const piece = chess.get(premove.from);
    if (!piece || piece.color !== myColor) return null;
    const promotion = resolvePremovePromotion(fen, premove.from, premove.to, myColor, premove.promotion);
    const legal = chess.move({
      from: premove.from,
      to: premove.to,
      ...(promotion ? { promotion } : {}),
    });
    if (!legal) return null;
    return {
      from: premove.from,
      to: premove.to,
      ...(legal.promotion ? { promotion: legal.promotion as PieceSymbol } : {}),
    };
  } catch {
    return null;
  }
}
