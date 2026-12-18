import { Chess, type Square } from 'chess.js';
import type { MoveClassification, ReelModePreference, ReelSpeedMode } from './types';

export type ReelGameContext =
  | 'puzzles'
  | 'lessons'
  | 'analysis'
  | 'online_rated'
  | 'online_casual'
  | 'computer'
  | 'local';

export function isReelModeActiveForContext(
  pref: ReelModePreference | undefined,
  context: ReelGameContext,
): boolean {
  const mode = pref ?? 'auto';
  if (mode === 'on') return true;
  if (mode === 'off') return false;
  return context === 'puzzles' || context === 'lessons' || context === 'analysis';
}

export function getReelSpeedTiming(speed: ReelSpeedMode | undefined): {
  moveMs: number;
  capturePopMs: number;
  checkShakeMs: number;
  badgeMs: number;
  arrowFadeMs: number;
  textPopMs: number;
  checkmateMs: number;
} {
  if (speed === 'cinematic') {
    return {
      moveMs: 220,
      capturePopMs: 280,
      checkShakeMs: 200,
      badgeMs: 600,
      arrowFadeMs: 800,
      textPopMs: 650,
      checkmateMs: 800,
    };
  }
  return {
    moveMs: 180,
    capturePopMs: 240,
    checkShakeMs: 200,
    badgeMs: 520,
    arrowFadeMs: 800,
    textPopMs: 550,
    checkmateMs: 800,
  };
}

export function isLowEndReelDevice(
  hardwareConcurrency?: number,
  deviceMemoryGb?: number,
  prefersReducedMotion?: boolean,
): boolean {
  if (prefersReducedMotion) return true;
  if (typeof hardwareConcurrency === 'number' && hardwareConcurrency > 0 && hardwareConcurrency <= 2) {
    return true;
  }
  if (typeof deviceMemoryGb === 'number' && deviceMemoryGb > 0 && deviceMemoryGb <= 2) {
    return true;
  }
  return false;
}

export function shouldDisableReelAnimations(input: {
  pref?: ReelModePreference;
  context: ReelGameContext;
  prefersReducedMotion?: boolean;
  hardwareConcurrency?: number;
  deviceMemoryGb?: number;
}): boolean {
  if (isLowEndReelDevice(input.hardwareConcurrency, input.deviceMemoryGb, input.prefersReducedMotion)) {
    return true;
  }
  return !isReelModeActiveForContext(input.pref, input.context);
}

export interface ReelMemeEvent {
  text: string | null;
  badge: '!!' | '??' | null;
}

export function classifyReelMoveEvent(input: {
  san: string;
  pieceMoved?: string;
  capturedPiece?: string;
  isCheck?: boolean;
  isCheckmate?: boolean;
  classification?: MoveClassification;
  isSacrifice?: boolean;
}): ReelMemeEvent {
  if (input.isCheckmate || input.san.includes('#')) {
    return {
      text: '*CHECKMATE #*',
      badge: input.classification === 'best' || input.classification === 'brilliant' ? '!!' : null,
    };
  }
  if (input.classification === 'blunder' || input.classification === 'mistake') {
    return {
      text: input.capturedPiece === 'q' ? '*free queen*' : null,
      badge: '??',
    };
  }
  if (input.classification === 'brilliant') {
    return {
      text: input.pieceMoved === 'n' ? '*knight sac*' : '*BRILLIANT !!*',
      badge: '!!',
    };
  }
  if (input.isSacrifice && input.pieceMoved === 'n') {
    return {
      text: '*knight sac*',
      badge: '!!',
    };
  }
  if (
    input.capturedPiece === 'q' &&
    (input.classification === 'best' || input.classification === 'excellent' || input.classification === 'tricky')
  ) {
    return {
      text: '*free queen*',
      badge: '!!',
    };
  }
  if (input.classification === 'tricky') {
    return {
      text: input.isCheck ? '*tricky check!*' : '*tricky!*',
      badge: '!!',
    };
  }
  if (input.classification === 'best' || input.classification === 'excellent') {
    return {
      text: input.isCheck ? '*check!!*' : null,
      badge: '!!',
    };
  }
  return { text: null, badge: null };
}

/**
 * Finds the best red AttackArrow target square when the user selects a piece in Puzzle/Lesson mode.
 * Prefers the puzzle/lesson expected solution move if matching the selected square, otherwise highest tactical capture/check.
 */
export function findBestAttackArrowForSelectedSquare(
  fen: string,
  selectedSquare: string | null,
  expectedMoveUci?: string | null,
): { from: Square; to: Square } | null {
  if (!selectedSquare) return null;
  try {
    const chess = new Chess(fen);
    const legal = chess.moves({ square: selectedSquare as Square, verbose: true });
    if (legal.length === 0) return null;

    if (expectedMoveUci && expectedMoveUci.length >= 4) {
      const expFrom = expectedMoveUci.slice(0, 2);
      const expTo = expectedMoveUci.slice(2, 4);
      if (expFrom === selectedSquare) {
        const matched = legal.find((m) => m.to === expTo);
        if (matched) return { from: matched.from, to: matched.to };
      }
    }

    const pieceValues: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
    let bestMove = legal[0];
    let bestScore = -1;
    for (const m of legal) {
      let score = 0;
      if (m.san.includes('#')) score += 1000;
      else if (m.san.includes('+')) score += 40;
      if (m.captured) score += 20 + (pieceValues[m.captured] ?? 1) * 10;
      if (m.promotion) score += 25;
      if (score > bestScore) {
        bestScore = score;
        bestMove = m;
      }
    }
    return bestScore > 0 ? { from: bestMove.from, to: bestMove.to } : null;
  } catch {
    return null;
  }
}

export interface LiveReelFeedback {
  moveBadge: { square: string; badge: '!!' | '??'; key: string } | null;
  textPop: { text: string; key: string } | null;
}

/**
 * Generates punchy Reel Mode badge + meme text feedback for live moves (AI, Local, Custom, Online).
 */
export function buildLiveReelFeedbackForMove(input: {
  san: string;
  to: string;
  pieceMoved: string;
  capturedPiece?: string;
  isCheck?: boolean;
  isCheckmate?: boolean;
  moveKey: string;
}): LiveReelFeedback {
  if (input.isCheckmate || input.san.includes('#')) {
    return {
      moveBadge: { square: input.to, badge: '!!', key: `mate-${input.moveKey}` },
      textPop: { text: '*CHECKMATE #*', key: `mate-pop-${input.moveKey}` },
    };
  }
  if (input.capturedPiece === 'q') {
    return {
      moveBadge: { square: input.to, badge: '!!', key: `q-${input.moveKey}` },
      textPop: { text: '*free queen*', key: `q-pop-${input.moveKey}` },
    };
  }
  const isCheck = Boolean(input.isCheck || input.san.includes('+'));
  if (isCheck && input.pieceMoved === 'n' && input.capturedPiece) {
    return {
      moveBadge: { square: input.to, badge: '!!', key: `nsac-${input.moveKey}` },
      textPop: { text: '*knight sac*', key: `nsac-pop-${input.moveKey}` },
    };
  }
  if (isCheck) {
    return {
      moveBadge: { square: input.to, badge: '!!', key: `chk-${input.moveKey}` },
      textPop: { text: '*check!!*', key: `chk-pop-${input.moveKey}` },
    };
  }
  return { moveBadge: null, textPop: null };
}
