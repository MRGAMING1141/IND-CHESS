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
