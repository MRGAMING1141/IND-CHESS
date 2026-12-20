export type StandardPiece = 'p' | 'n' | 'b' | 'r' | 'q';

export const STANDARD_STARTING_COUNTS: Record<StandardPiece, number> = {
  p: 8,
  n: 2,
  b: 2,
  r: 2,
  q: 1,
};

export const MATERIAL_POINTS: Record<StandardPiece, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
};

export const CAPTURED_DISPLAY_ORDER: StandardPiece[] = ['q', 'r', 'b', 'n', 'p'];

export interface CapturedMaterialSummary {
  /** Black pieces captured by White, sorted Q -> R -> B -> N -> P */
  whiteCaptured: StandardPiece[];
  /** White pieces captured by Black, sorted Q -> R -> B -> N -> P */
  blackCaptured: StandardPiece[];
  whiteMaterialPoints: number;
  blackMaterialPoints: number;
  /** Positive means White is ahead, negative means Black is ahead */
  whiteAdvantage: number;
  whiteLead: number;
  blackLead: number;
}

/**
 * Computes captured pieces and net material balance from a standard chess FEN string.
 * Promotions are handled accurately: board points reflect all live pieces on board,
 * while captured arrays clamp missing counts at >= 0.
 */
export function computeCapturedMaterial(fen: string): CapturedMaterialSummary {
  const placement = (fen || '').trim().split(/\s+/)[0] || '';
  const whiteOnBoard: Record<StandardPiece, number> = { p: 0, n: 0, b: 0, r: 0, q: 0 };
  const blackOnBoard: Record<StandardPiece, number> = { p: 0, n: 0, b: 0, r: 0, q: 0 };

  for (let i = 0; i < placement.length; i++) {
    const ch = placement[i];
    if (ch === '/' || (ch >= '1' && ch <= '8')) continue;
    const lower = ch.toLowerCase();
    if (lower === 'p' || lower === 'n' || lower === 'b' || lower === 'r' || lower === 'q') {
      if (ch === lower) blackOnBoard[lower]++;
      else whiteOnBoard[lower]++;
    }
  }

  let whiteMaterialPoints = 0;
  let blackMaterialPoints = 0;
  const whiteCaptured: StandardPiece[] = [];
  const blackCaptured: StandardPiece[] = [];

  for (const piece of CAPTURED_DISPLAY_ORDER) {
    whiteMaterialPoints += whiteOnBoard[piece] * MATERIAL_POINTS[piece];
    blackMaterialPoints += blackOnBoard[piece] * MATERIAL_POINTS[piece];

    const missingBlack = Math.max(0, STANDARD_STARTING_COUNTS[piece] - blackOnBoard[piece]);
    const missingWhite = Math.max(0, STANDARD_STARTING_COUNTS[piece] - whiteOnBoard[piece]);

    for (let i = 0; i < missingBlack; i++) whiteCaptured.push(piece);
    for (let i = 0; i < missingWhite; i++) blackCaptured.push(piece);
  }

  const whiteAdvantage = whiteMaterialPoints - blackMaterialPoints;
  return {
    whiteCaptured,
    blackCaptured,
    whiteMaterialPoints,
    blackMaterialPoints,
    whiteAdvantage,
    whiteLead: Math.max(0, whiteAdvantage),
    blackLead: Math.max(0, -whiteAdvantage),
  };
}

export function groupCapturedPieces(pieces: StandardPiece[]): { piece: StandardPiece; count: number }[] {
  const counts: Partial<Record<StandardPiece, number>> = {};
  for (const p of pieces) {
    counts[p] = (counts[p] ?? 0) + 1;
  }
  const out: { piece: StandardPiece; count: number }[] = [];
  for (const p of CAPTURED_DISPLAY_ORDER) {
    const count = counts[p] ?? 0;
    if (count > 0) out.push({ piece: p, count });
  }
  return out;
}
