/**
 * Pure logic and state helpers for Full Screen Pass & Play offline 1v1 chess.
 */

const PIECE_VALUES: Record<string, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
};

export interface CapturedPiecesSummary {
  /** Black pieces captured by White (lowercase: p, n, b, r, q) */
  whiteCaptures: string[];
  /** White pieces captured by Black (uppercase: P, N, B, R, Q) */
  blackCaptures: string[];
  /** Material difference from White's perspective (+ positive if White leads, - negative if Black leads) */
  materialScore: number;
}

/**
 * Computes captured pieces and material imbalance by comparing current FEN to standard initial army.
 */
export function computeCapturedPieces(fen: string): CapturedPiecesSummary {
  const boardPart = fen.trim().split(' ')[0] || '';

  const initialCounts: Record<string, number> = {
    P: 8,
    N: 2,
    B: 2,
    R: 2,
    Q: 1,
    p: 8,
    n: 2,
    b: 2,
    r: 2,
    q: 1,
  };

  const currentCounts: Record<string, number> = {
    P: 0,
    N: 0,
    B: 0,
    R: 0,
    Q: 0,
    p: 0,
    n: 0,
    b: 0,
    r: 0,
    q: 0,
  };

  for (const char of boardPart) {
    if (currentCounts[char] !== undefined) {
      currentCounts[char]++;
    }
  }

  const whiteCaptures: string[] = [];
  const blackCaptures: string[] = [];

  // Pieces captured by White are missing black pieces (p, n, b, r, q)
  const pieceOrder = ['q', 'r', 'b', 'n', 'p'];
  for (const piece of pieceOrder) {
    const missing = Math.max(0, (initialCounts[piece] || 0) - (currentCounts[piece] || 0));
    for (let i = 0; i < missing; i++) {
      whiteCaptures.push(piece);
    }
  }

  // Pieces captured by Black are missing white pieces (P, N, B, R, Q)
  const whitePieceOrder = ['Q', 'R', 'B', 'N', 'P'];
  for (const piece of whitePieceOrder) {
    const missing = Math.max(0, (initialCounts[piece] || 0) - (currentCounts[piece] || 0));
    for (let i = 0; i < missing; i++) {
      blackCaptures.push(piece);
    }
  }

  // Calculate material difference
  let whiteMaterial = 0;
  let blackMaterial = 0;

  for (const p of ['P', 'N', 'B', 'R', 'Q']) {
    whiteMaterial += (currentCounts[p] || 0) * (PIECE_VALUES[p.toLowerCase()] || 0);
  }
  for (const p of ['p', 'n', 'b', 'r', 'q']) {
    blackMaterial += (currentCounts[p] || 0) * (PIECE_VALUES[p] || 0);
  }

  return {
    whiteCaptures,
    blackCaptures,
    materialScore: whiteMaterial - blackMaterial,
  };
}

export interface NotationMovePair {
  num: number;
  white: string;
  black?: string;
}

/**
 * Transforms an array of move SANs into paired notation rows for the sidebar.
 */
export function buildNotationMovePairs(sans: string[]): NotationMovePair[] {
  const pairs: NotationMovePair[] = [];
  for (let i = 0; i < sans.length; i += 2) {
    pairs.push({
      num: Math.floor(i / 2) + 1,
      white: sans[i],
      black: sans[i + 1],
    });
  }
  return pairs;
}

/**
 * Determines whether a player can undo the last move in offline pass & play.
 */
export function canUndoOfflineMove(moveCount: number, isGameOver: boolean): boolean {
  return moveCount > 0 && !isGameOver;
}

/**
 * Determines whether a player can redo an undone move in offline pass & play.
 */
export function canRedoOfflineMove(redoCount: number, isGameOver: boolean): boolean {
  return redoCount > 0 && !isGameOver;
}

/**
 * Formats remaining milliseconds into a prominent chess clock string.
 */
export function formatClockTime(ms: number, isUnlimited: boolean): string {
  if (isUnlimited) return '∞';
  const clamped = Math.max(0, ms);
  const totalSeconds = Math.floor(clamped / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  const mm = minutes.toString().padStart(2, '0');
  const ss = seconds.toString().padStart(2, '0');

  // If under 20 seconds, show tenth of second for high-stakes tension
  if (totalSeconds < 20 && clamped > 0) {
    const tenths = Math.floor((clamped % 1000) / 100);
    return `${minutes}:${ss}.${tenths}`;
  }

  return `${mm}:${ss}`;
}
