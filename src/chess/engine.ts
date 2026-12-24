import { Chess, type Move, type PieceSymbol } from 'chess.js';
import type { AiDifficulty, AnalyzedMove, MoveClassification } from './types';
import {
  getBotPersonalityById,
  pickBotPreferredOpeningMove,
  type BotEvalBias,
  type BotPersonalityId,
} from './bots';

export const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

// Piece-square tables from White's perspective (rank 8 at index 0, rank 1 at index 7)
const PAWN_PST = [
  0, 0, 0, 0, 0, 0, 0, 0,
  50, 50, 50, 50, 50, 50, 50, 50,
  12, 12, 22, 32, 32, 22, 12, 12,
  5, 5, 10, 27, 27, 10, 5, 5,
  0, 0, 0, 24, 24, 0, 0, 0,
  5, -5, -10, 0, 0, -10, -5, 5,
  5, 10, 10, -22, -22, 10, 10, 5,
  0, 0, 0, 0, 0, 0, 0, 0,
];

const KNIGHT_PST = [
  -50, -40, -30, -30, -30, -30, -40, -50,
  -40, -20, 0, 0, 0, 0, -20, -40,
  -30, 0, 12, 16, 16, 12, 0, -30,
  -30, 6, 16, 22, 22, 16, 6, -30,
  -30, 0, 16, 22, 22, 16, 0, -30,
  -30, 6, 12, 16, 16, 12, 6, -30,
  -40, -20, 0, 6, 6, 0, -20, -40,
  -50, -40, -30, -30, -30, -30, -40, -50,
];

const BISHOP_PST = [
  -20, -10, -10, -10, -10, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 6, 12, 12, 6, 0, -10,
  -10, 6, 6, 12, 12, 6, 6, -10,
  -10, 0, 12, 12, 12, 12, 0, -10,
  -10, 10, 10, 10, 10, 10, 10, -10,
  -10, 6, 0, 0, 0, 0, 6, -10,
  -20, -10, -10, -10, -10, -10, -10, -20,
];

const ROOK_PST = [
  0, 0, 0, 0, 0, 0, 0, 0,
  6, 12, 12, 12, 12, 12, 12, 6,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  0, 0, 2, 8, 8, 2, 0, 0,
];

const QUEEN_PST = [
  -20, -10, -10, -5, -5, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 5, 5, 5, 5, 0, -10,
  -5, 0, 5, 5, 5, 5, 0, -5,
  0, 0, 5, 5, 5, 5, 0, -5,
  -10, 5, 5, 5, 5, 5, 0, -10,
  -10, 0, 5, 0, 0, 0, 0, -10,
  -20, -10, -10, -5, -5, -10, -10, -20,
];

const KING_MG_PST = [
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -20, -30, -30, -40, -40, -30, -30, -20,
  -10, -20, -20, -20, -20, -20, -20, -10,
  20, 20, 0, 0, 0, 0, 20, 20,
  20, 32, 10, 0, 0, 10, 32, 20,
];

const KING_EG_PST = [
  -50, -40, -30, -20, -20, -30, -40, -50,
  -30, -20, -10, 0, 0, -10, -20, -30,
  -30, -10, 20, 30, 30, 20, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 20, 30, 30, 20, -10, -30,
  -30, -30, 0, 0, 0, 0, -30, -30,
  -50, -30, -30, -30, -30, -30, -30, -50,
];

const PST_MAP: Record<PieceSymbol, number[]> = {
  p: PAWN_PST,
  n: KNIGHT_PST,
  b: BISHOP_PST,
  r: ROOK_PST,
  q: QUEEN_PST,
  k: KING_MG_PST,
};

// Expanded classical opening book keyed by first 4 FEN fields for authentic 1000–2200+ ELO openings
const OPENING_BOOK: Record<string, string[]> = {
  // Starting position
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -': ['e2e4', 'd2d4', 'c2c4', 'g1f3'],
  // vs 1. e4
  'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -': ['e7e5', 'c7c5', 'e7e6', 'c7c6'],
  'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -': ['g1f3', 'f1c4', 'b1c3'],
  'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq -': ['b8c6', 'g8f6'],
  // Ruy Lopez & Italian & Scotch
  'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq -': ['f1b5', 'f1c4', 'd2d4'],
  'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq -': ['a7a6', 'g8f6'],
  'r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq -': ['b5a4', 'b5c6'],
  'r1bqkbnr/1ppp1ppp/p1n5/4p3/B3P3/5N2/PPPP1PPP/RNBQK2R b KQkq -': ['g8f6', 'd7d6'],
  'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq -': ['f8c5', 'g8f6'],
  'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq -': ['c2c3', 'd2d3', 'e1g1'],
  'r1bqkbnr/pppp1ppp/2n5/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R b KQkq -': ['e5d4'],
  // Sicilian
  'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -': ['g1f3', 'b1c3', 'c2c3'],
  'rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq -': ['d7d6', 'b8c6', 'e7e6'],
  'rnbqkbnr/pp2pppp/3p4/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq -': ['d2d4', 'f1b5'],
  'rnbqkbnr/pp2pppp/3p4/2p5/3PP3/5N2/PPP2PPP/RNBQKB1R b KQkq -': ['c5d4'],
  'rnbqkbnr/pp2pppp/3p4/8/3pP3/5N2/PPP2PPP/RNBQKB1R w KQkq -': ['f3d4'],
  // French & Caro-Kann
  'rnbqkbnr/pppp1ppp/4p3/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -': ['d2d4', 'd2d3'],
  'rnbqkbnr/pppp1ppp/4p3/8/3PP3/8/PPP2PPP/RNBQKBNR b KQkq -': ['d7d5'],
  'rnbqkbnr/ppp2ppp/4p3/3p4/3PP3/8/PPP2PPP/RNBQKBNR w KQkq -': ['b1c3', 'b1d2', 'e4e5'],
  'rnbqkbnr/pp1ppppp/2p5/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -': ['d2d4', 'b1c3'],
  'rnbqkbnr/pp1ppppp/2p5/8/3PP3/8/PPP2PPP/RNBQKBNR b KQkq -': ['d7d5'],
  // vs 1. d4 (Queen's Gambit, London, KID)
  'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq -': ['d7d5', 'g8f6', 'e7e6'],
  'rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq -': ['c2c4', 'g1f3', 'c1f4'],
  'rnbqkbnr/ppp1pppp/8/3p4/2PP4/8/PP2PPPP/RNBQKBNR b KQkq -': ['e7e6', 'c7c6', 'd5c4'],
  'rnbqkbnr/ppp2ppp/4p3/3p4/2PP4/8/PP2PPPP/RNBQKBNR w KQkq -': ['b1c3', 'g1f3'],
  'rnbqkbnr/pp2pppp/2p5/3p4/2PP4/8/PP2PPPP/RNBQKBNR w KQkq -': ['g1f3', 'b1c3'],
  'rnbqkb1r/pppppppp/5n2/8/3P4/8/PPP1PPPP/RNBQKBNR w KQkq -': ['c2c4', 'g1f3', 'c1f4'],
  'rnbqkb1r/pppppppp/5n2/8/2PP4/8/PP2PPPP/RNBQKBNR b KQkq -': ['e7e6', 'g7g6', 'c7c5'],
  'rnbqkb1r/pppppp1p/5np1/8/2PP4/8/PP2PPPP/RNBQKBNR w KQkq -': ['b1c3', 'g1f3'],
  // vs 1. c4 / 1. Nf3
  'rnbqkbnr/pppppppp/8/8/2P5/8/PP1PPPPP/RNBQKBNR b KQkq -': ['e7e5', 'g8f6', 'e7e6'],
  'rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq -': ['d7d5', 'g8f6', 'c7c5'],
};

const MATE_SCORE = 100000;
const MATE_BOUND = MATE_SCORE - 500;

function scoreToTt(score: number, ply: number): number {
  if (score >= MATE_BOUND) return score + ply;
  if (score <= -MATE_BOUND) return score - ply;
  return score;
}

function scoreFromTt(score: number, ply: number): number {
  if (score >= MATE_BOUND) return score - ply;
  if (score <= -MATE_BOUND) return score + ply;
  return score;
}

/**
 * Converts a centipawn evaluation (from a single player's perspective) to an
 * expected winning probability in [0, 100], matching standard Lichess/Chess.com scaling.
 */
export function cpToWinPercent(cp: number): number {
  if (!Number.isFinite(cp)) return 50;
  const clamped = Math.max(-10000, Math.min(10000, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

/**
 * Computes a 0..100 move accuracy score from expected win-percentage loss.
 * A 0% loss scores 100; balanced-position blunders drop steeply, while minor
 * slips in already-won positions stay appropriately mild.
 */
export function computeMoveAccuracyFromWinLoss(winPctLoss: number): number {
  if (!Number.isFinite(winPctLoss) || winPctLoss <= 0.1) return 100;
  const raw = 103.1668 * Math.exp(-0.04354 * winPctLoss) - 3.1669;
  return Math.max(0, Math.min(100, raw));
}

/**
 * Classifies a move using both expected win-percentage loss and raw centipawn
 * loss so winning-side cushions (+8 -> +6.5) aren't falsely flagged as blunders
 * while mate swings and game-flipping mistakes are always caught accurately.
 */
export function classifyMoveByWinLoss(
  winPctLoss: number,
  cpLoss: number,
  isBest: boolean,
  context?: MoveClassifyContext & {
    missedForcedMate?: boolean;
    allowedForcedMate?: boolean;
  },
): MoveClassification {
  if (isBest) {
    if (context?.isSacrifice) return 'brilliant';
    return 'best';
  }
  if (context?.allowedForcedMate) return 'blunder';
  if (context?.missedForcedMate && winPctLoss >= 8) return 'mistake';

  const isTactical = Boolean(context?.isCheck || context?.isCapture || context?.isPromotion);
  if (winPctLoss <= 1.2 || cpLoss <= 15) {
    if (context?.isSacrifice) return 'brilliant';
    return 'best';
  }
  if (winPctLoss <= 2.8 || cpLoss <= 30) {
    return isTactical ? 'tricky' : 'excellent';
  }
  if (winPctLoss <= 5.5) {
    return isTactical && winPctLoss <= 4.5 ? 'tricky' : 'good';
  }
  if (winPctLoss <= 10.5) return 'inaccuracy';
  if (winPctLoss <= 20.5) return 'mistake';
  return 'blunder';
}

const DEFAULT_EVAL_BIAS: BotEvalBias = {
  centerWeight: 1.0,
  attackWeight: 1.0,
  endgameWeight: 1.0,
  bishopPairBonus: 32,
  knightOutpostBonus: 12,
};

/**
 * Fast static evaluation without triggering full legal move generation (checkmate/stalemate).
 * Used at search leaves and quiescence stand-pat for 3x–5x search throughput.
 */
function evaluateStaticWhiteCp(game: Chess, bias: BotEvalBias = DEFAULT_EVAL_BIAS): number {
  const board = game.board();
  let whiteMaterial = 0;
  let blackMaterial = 0;
  let whiteBishops = 0;
  let blackBishops = 0;
  let whiteQueens = 0;
  let blackQueens = 0;

  const whitePawnsPerFile = [0, 0, 0, 0, 0, 0, 0, 0];
  const blackPawnsPerFile = [0, 0, 0, 0, 0, 0, 0, 0];
  const whitePawnRanks: { r: number; c: number }[] = [];
  const blackPawnRanks: { r: number; c: number }[] = [];
  const whiteRooks: { r: number; c: number }[] = [];
  const blackRooks: { r: number; c: number }[] = [];
  let whiteKing: { r: number; c: number } | null = null;
  let blackKing: { r: number; c: number } | null = null;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece) continue;
      if (piece.type === 'k') {
        if (piece.color === 'w') whiteKing = { r, c };
        else blackKing = { r, c };
        continue;
      }
      if (piece.color === 'w') {
        whiteMaterial += PIECE_VALUES[piece.type];
        if (piece.type === 'b') whiteBishops++;
        else if (piece.type === 'q') whiteQueens++;
        else if (piece.type === 'p') {
          whitePawnsPerFile[c]++;
          whitePawnRanks.push({ r, c });
        } else if (piece.type === 'r') {
          whiteRooks.push({ r, c });
        }
      } else {
        blackMaterial += PIECE_VALUES[piece.type];
        if (piece.type === 'b') blackBishops++;
        else if (piece.type === 'q') blackQueens++;
        else if (piece.type === 'p') {
          blackPawnsPerFile[c]++;
          blackPawnRanks.push({ r, c });
        } else if (piece.type === 'r') {
          blackRooks.push({ r, c });
        }
      }
    }
  }

  const isEndgame = whiteMaterial + blackMaterial <= 2600;
  let score = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece) continue;
      const idx = piece.color === 'w' ? r * 8 + c : (7 - r) * 8 + c;
      const table = piece.type === 'k' ? (isEndgame ? KING_EG_PST : KING_MG_PST) : PST_MAP[piece.type];
      const val = PIECE_VALUES[piece.type] + table[idx];
      score += piece.color === 'w' ? val : -val;
    }
  }

  // Bishop pair bonus (scaled by bot personality)
  if (whiteBishops >= 2) score += bias.bishopPairBonus;
  if (blackBishops >= 2) score -= bias.bishopPairBonus;

  // Center control (pawns and minor pieces occupying central 4 squares)
  const centerBonus = Math.round(10 * bias.centerWeight);
  for (let cr = 3; cr <= 4; cr++) {
    for (let cc = 3; cc <= 4; cc++) {
      const cp = board[cr][cc];
      if (!cp) continue;
      if (cp.type === 'p') score += cp.color === 'w' ? centerBonus : -centerBonus;
      else if (cp.type === 'n' || cp.type === 'b') {
        const minorCenter = Math.round(centerBonus * 0.6);
        score += cp.color === 'w' ? minorCenter : -minorCenter;
      }
    }
  }

  // Knight outposts (ranks 4-6 for White, 3-5 for Black, supported by own pawn)
  for (let r = 2; r <= 4; r++) {
    for (let c = 1; c <= 6; c++) {
      const pc = board[r][c];
      if (pc?.type === 'n' && pc.color === 'w') {
        const supported =
          (c > 0 && board[r + 1][c - 1]?.type === 'p' && board[r + 1][c - 1]?.color === 'w') ||
          (c < 7 && board[r + 1][c + 1]?.type === 'p' && board[r + 1][c + 1]?.color === 'w');
        if (supported) score += bias.knightOutpostBonus;
      }
    }
  }
  for (let r = 3; r <= 5; r++) {
    for (let c = 1; c <= 6; c++) {
      const pc = board[r][c];
      if (pc?.type === 'n' && pc.color === 'b') {
        const supported =
          (c > 0 && board[r - 1][c - 1]?.type === 'p' && board[r - 1][c - 1]?.color === 'b') ||
          (c < 7 && board[r - 1][c + 1]?.type === 'p' && board[r - 1][c + 1]?.color === 'b');
        if (supported) score -= bias.knightOutpostBonus;
      }
    }
  }

  // Pawn structure: doubled, isolated, and passed pawns
  for (let c = 0; c < 8; c++) {
    if (whitePawnsPerFile[c] > 1) score -= (whitePawnsPerFile[c] - 1) * 14;
    if (blackPawnsPerFile[c] > 1) score += (blackPawnsPerFile[c] - 1) * 14;
  }

  for (const p of whitePawnRanks) {
    const hasLeft = p.c > 0 && whitePawnsPerFile[p.c - 1] > 0;
    const hasRight = p.c < 7 && whitePawnsPerFile[p.c + 1] > 0;
    if (!hasLeft && !hasRight) score -= 12;

    // Passed pawn check
    let blocked = false;
    for (const ep of blackPawnRanks) {
      if (Math.abs(ep.c - p.c) <= 1 && ep.r < p.r) {
        blocked = true;
        break;
      }
    }
    if (!blocked) {
      const advance = 6 - p.r; // 0..5
      const passedScale = isEndgame ? bias.endgameWeight : 1.0;
      score += Math.round(((isEndgame ? 24 : 12) + advance * advance * (isEndgame ? 4.5 : 2)) * passedScale);
    }
  }

  for (const p of blackPawnRanks) {
    const hasLeft = p.c > 0 && blackPawnsPerFile[p.c - 1] > 0;
    const hasRight = p.c < 7 && blackPawnsPerFile[p.c + 1] > 0;
    if (!hasLeft && !hasRight) score += 12;

    let blocked = false;
    for (const ep of whitePawnRanks) {
      if (Math.abs(ep.c - p.c) <= 1 && ep.r > p.r) {
        blocked = true;
        break;
      }
    }
    if (!blocked) {
      const advance = p.r - 1; // 0..5
      const passedScale = isEndgame ? bias.endgameWeight : 1.0;
      score -= Math.round(((isEndgame ? 24 : 12) + advance * advance * (isEndgame ? 4.5 : 2)) * passedScale);
    }
  }

  // Rooks on open / semi-open files and 7th rank
  for (const rk of whiteRooks) {
    if (whitePawnsPerFile[rk.c] === 0) {
      score += blackPawnsPerFile[rk.c] === 0 ? 22 : 11;
    }
    if (rk.r === 1) score += 24;
  }
  for (const rk of blackRooks) {
    if (blackPawnsPerFile[rk.c] === 0) {
      score -= whitePawnsPerFile[rk.c] === 0 ? 22 : 11;
    }
    if (rk.r === 6) score -= 24;
  }
  // Connected rooks bonus on same rank or file
  if (whiteRooks.length >= 2) {
    const [r1, r2] = whiteRooks;
    if (r1.r === r2.r || r1.c === r2.c) score += 10;
  }
  if (blackRooks.length >= 2) {
    const [r1, r2] = blackRooks;
    if (r1.r === r2.r || r1.c === r2.c) score -= 10;
  }

  // Middlegame King safety (pawn shield vs exposed center king)
  if (!isEndgame) {
    const kingPen = Math.round(24 * bias.attackWeight);
    if (whiteKing && blackQueens > 0) {
      if (whiteKing.r === 7 && (whiteKing.c <= 2 || whiteKing.c >= 5)) {
        for (let dc = -1; dc <= 1; dc++) {
          const sc = whiteKing.c + dc;
          if (sc >= 0 && sc < 8) {
            if (board[6][sc]?.type === 'p' && board[6][sc]?.color === 'w') score += 12;
            else if (board[5][sc]?.type === 'p' && board[5][sc]?.color === 'w') score += 5;
          }
        }
      } else if (whiteKing.c >= 3 && whiteKing.c <= 4) {
        score -= kingPen;
      }
    }
    if (blackKing && whiteQueens > 0) {
      if (blackKing.r === 0 && (blackKing.c <= 2 || blackKing.c >= 5)) {
        for (let dc = -1; dc <= 1; dc++) {
          const sc = blackKing.c + dc;
          if (sc >= 0 && sc < 8) {
            if (board[1][sc]?.type === 'p' && board[1][sc]?.color === 'b') score -= 12;
            else if (board[2][sc]?.type === 'p' && board[2][sc]?.color === 'b') score -= 5;
          }
        }
      } else if (blackKing.c >= 3 && blackKing.c <= 4) {
        score += kingPen;
      }
    }
  }

  // Light tempo bonus for side to move
  score += game.turn() === 'w' ? 8 : -8;

  return score;
}

/**
 * Static board evaluation in centipawns from White's perspective (+ = White better, - = Black better).
 */
export function evaluatePositionWhiteCp(game: Chess): number {
  if (game.isCheckmate()) {
    return game.turn() === 'w' ? -MATE_SCORE : MATE_SCORE;
  }
  if (game.isDraw() || game.isStalemate() || game.isThreefoldRepetition() || game.isInsufficientMaterial()) {
    return 0;
  }
  if (
    game.board().every((row) =>
      row.every(
        (sq) => !sq || sq.type === 'k',
      ),
    )
  ) {
    return 0;
  }
  return evaluateStaticWhiteCp(game) - (game.turn() === 'w' ? 8 : -8);
}

type TTFlag = 0 | 1 | 2; // 0 = EXACT, 1 = LOWER (beta cutoff), 2 = UPPER (fail low)

interface TTEntry {
  depth: number;
  score: number;
  flag: TTFlag;
  bestUci: string;
}

interface SearchContext {
  nodes: number;
  deadlineMs: number;
  aborted: boolean;
  skipQuiescence: boolean;
  bias: BotEvalBias;
  tt: Map<string, TTEntry>;
  killers: string[][];
  history: Map<string, number>;
}

function moveUci(move: Move): string {
  return move.from + move.to + (move.promotion ?? '');
}

function scoreMove(move: Move, ttBestUci: string | undefined, killers: string[], ctx: SearchContext): number {
  const uci = moveUci(move);
  if (ttBestUci && uci === ttBestUci) return 1_000_000;
  let score = 0;
  if (move.captured) {
    score += 100_000 + 10 * PIECE_VALUES[move.captured] - PIECE_VALUES[move.piece];
  }
  if (move.promotion) {
    score += 90_000 + PIECE_VALUES[move.promotion];
  }
  if (!move.captured && killers.includes(uci)) {
    score += 50_000;
  }
  if (move.san.includes('+')) score += 450;
  if (move.san === 'O-O' || move.san === 'O-O-O') score += 320;
  score += Math.min(25_000, ctx.history.get(uci) ?? 0);
  return score;
}

function orderMoves(moves: Move[], ttBestUci: string | undefined, ply: number, ctx: SearchContext): Move[] {
  const killers = ctx.killers[ply] ?? [];
  return moves.sort((a, b) => scoreMove(b, ttBestUci, killers, ctx) - scoreMove(a, ttBestUci, killers, ctx));
}

function quiescence(
  game: Chess,
  alpha: number,
  beta: number,
  ply: number,
  ctx: SearchContext,
  qDepth: number,
): number {
  ctx.nodes++;
  if ((ctx.nodes & 31) === 0 && Date.now() >= ctx.deadlineMs) {
    ctx.aborted = true;
    return 0;
  }

  const inCheck = game.inCheck();
  const sideSign = game.turn() === 'w' ? 1 : -1;

  if (!inCheck) {
    const standPat = sideSign * evaluateStaticWhiteCp(game, ctx.bias);
    if (standPat >= beta) return beta;
    if (standPat > alpha) alpha = standPat;
    if (qDepth <= 0) return alpha;

    const allMoves = game.moves({ verbose: true });
    const captures = allMoves.filter((m) => m.captured || m.promotion);
    if (captures.length === 0) return alpha;
    captures.sort((a, b) => scoreMove(b, undefined, [], ctx) - scoreMove(a, undefined, [], ctx));

    const DELTA_MARGIN = 220;
    for (const move of captures) {
      // Delta pruning: skip captures that cannot possibly raise alpha even with a positional swing
      if (!move.promotion && move.captured) {
        if (standPat + PIECE_VALUES[move.captured] + DELTA_MARGIN < alpha) {
          continue;
        }
      }
      game.move(move);
      const score = -quiescence(game, -beta, -alpha, ply + 1, ctx, qDepth - 1);
      game.undo();
      if (ctx.aborted) return 0;
      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    }
    return alpha;
  }

  // When in check at horizon, must check ALL legal evasions (prevents missed mates / bogus stand-pat)
  const evasions = orderMoves(game.moves({ verbose: true }), undefined, ply, ctx);
  if (evasions.length === 0) {
    return -(MATE_SCORE - ply);
  }
  if (qDepth <= -1) {
    return sideSign * evaluateStaticWhiteCp(game, ctx.bias);
  }

  for (const move of evasions) {
    game.move(move);
    const score = -quiescence(game, -beta, -alpha, ply + 1, ctx, qDepth - 1);
    game.undo();
    if (ctx.aborted) return 0;
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }

  return alpha;
}

function negamax(
  game: Chess,
  depth: number,
  alpha: number,
  beta: number,
  ply: number,
  ctx: SearchContext,
): number {
  ctx.nodes++;
  if ((ctx.nodes & 31) === 0 && Date.now() >= ctx.deadlineMs) {
    ctx.aborted = true;
    return 0;
  }

  // Only check expensive history-based draw rules near the root (never on every inner node).
  if (ply <= 1 && (game.isThreefoldRepetition() || game.isInsufficientMaterial())) {
    return 0;
  }

  const origAlpha = alpha;
  const fenParts = game.fen().split(' ');
  const key = `${fenParts[0]} ${fenParts[1]} ${fenParts[2]} ${fenParts[3]}`;
  const cached = ctx.tt.get(key);
  if (cached && cached.depth >= depth) {
    const ttScore = scoreFromTt(cached.score, ply);
    if (cached.flag === 0) return ttScore;
    if (cached.flag === 1 && ttScore >= beta) return ttScore;
    if (cached.flag === 2 && ttScore <= alpha) return ttScore;
    if (cached.flag === 1 && ttScore > alpha) alpha = ttScore;
    else if (cached.flag === 2 && ttScore < beta) beta = ttScore;
    if (alpha >= beta) return ttScore;
  }

  const inCheck = game.inCheck();
  if (depth <= 0 && !inCheck) {
    if (ctx.skipQuiescence) {
      const sideSign = game.turn() === 'w' ? 1 : -1;
      return sideSign * evaluateStaticWhiteCp(game, ctx.bias);
    }
    return quiescence(game, alpha, beta, ply, ctx, 3);
  }

  const effectiveDepth = inCheck && ply < 8 ? Math.max(1, depth) : depth;
  const moves = orderMoves(game.moves({ verbose: true }), cached?.bestUci, ply, ctx);
  if (moves.length === 0) {
    return inCheck ? -(MATE_SCORE - ply) : 0;
  }

  let bestScore = -Infinity;
  let bestUci = moveUci(moves[0]);

  for (const move of moves) {
    game.move(move);
    // Bounded check extension near root so forcing tactical lines (e.g. Qh5+ g6 Qxe5+) aren't truncated
    const givesCheck = move.san.includes('+');
    const childDepth =
      givesCheck && effectiveDepth >= 1 && ply <= 3 ? effectiveDepth : effectiveDepth - 1;
    const score = -negamax(game, childDepth, -beta, -alpha, ply + 1, ctx);
    game.undo();

    if (ctx.aborted) return 0;

    if (score > bestScore) {
      bestScore = score;
      bestUci = moveUci(move);
    }
    if (score > alpha) {
      alpha = score;
    }
    if (alpha >= beta) {
      if (!move.captured) {
        const killers = (ctx.killers[ply] ??= []);
        if (killers[0] !== bestUci) {
          killers[1] = killers[0];
          killers[0] = bestUci;
        }
        ctx.history.set(bestUci, (ctx.history.get(bestUci) ?? 0) + depth * depth);
      }
      break;
    }
  }

  if (!ctx.aborted && ctx.tt.size < 65000) {
    const flag: TTFlag = bestScore <= origAlpha ? 2 : bestScore >= beta ? 1 : 0;
    ctx.tt.set(key, {
      depth: effectiveDepth,
      score: scoreToTt(bestScore, ply),
      flag,
      bestUci,
    });
  }
  return bestScore;
}

export interface EngineSearchResult {
  bestMoveUci: string;
  bestMoveSan: string;
  evalCpWhite: number;
  mateIn: number | null;
  depthReached: number;
  nodes: number;
}

export interface EngineSearchOptions {
  difficulty?: AiDifficulty;
  maxDepth?: number;
  timeLimitMs?: number;
  deterministic?: boolean;
  noiseCp?: number;
  blunderRate?: number;
  skipQuiescence?: boolean;
  useBook?: boolean;
  personalityId?: BotPersonalityId;
}

export const DIFFICULTY_CONFIG: Record<
  AiDifficulty,
  {
    maxDepth: number;
    defaultTimeMs: number;
    noiseCp: number;
    blunderRate: number;
    skipQuiescence: boolean;
    useBook: boolean;
    estimatedElo: number;
  }
> = {
  Beginner: {
    maxDepth: 1,
    defaultTimeMs: 160,
    noiseCp: 380,
    blunderRate: 0.34,
    skipQuiescence: true,
    useBook: false,
    estimatedElo: 400,
  },
  Easy: {
    maxDepth: 2,
    defaultTimeMs: 280,
    noiseCp: 145,
    blunderRate: 0.12,
    skipQuiescence: false,
    useBook: false,
    estimatedElo: 750,
  },
  Medium: {
    maxDepth: 2,
    defaultTimeMs: 460,
    noiseCp: 45,
    blunderRate: 0.03,
    skipQuiescence: false,
    useBook: true,
    estimatedElo: 1100,
  },
  Hard: {
    maxDepth: 3,
    defaultTimeMs: 900,
    noiseCp: 6,
    blunderRate: 0,
    skipQuiescence: false,
    useBook: true,
    estimatedElo: 1450,
  },
  Expert: {
    maxDepth: 5,
    defaultTimeMs: 1800,
    noiseCp: 0,
    blunderRate: 0,
    skipQuiescence: false,
    useBook: true,
    estimatedElo: 1950,
  },
  Max: {
    maxDepth: 6,
    defaultTimeMs: 2800,
    noiseCp: 0,
    blunderRate: 0,
    skipQuiescence: false,
    useBook: true,
    estimatedElo: 2300,
  },
};

export function findBestMove(
  fen: string,
  options: EngineSearchOptions = {},
): EngineSearchResult | null {
  const game = new Chess(fen);
  const legalMoves = game.moves({ verbose: true });
  if (legalMoves.length === 0) return null;

  const difficulty = options.difficulty ?? 'Hard';
  const preset = DIFFICULTY_CONFIG[difficulty];
  const targetDepth = options.maxDepth ?? preset.maxDepth;
  const timeLimitMs = options.timeLimitMs ?? preset.defaultTimeMs;
  const noiseCp = options.deterministic ? 0 : (options.noiseCp ?? preset.noiseCp);
  const blunderRate = options.deterministic ? 0 : (options.blunderRate ?? preset.blunderRate);
  const skipQuiescence = options.deterministic ? false : (options.skipQuiescence ?? preset.skipQuiescence);
  const useBook = options.deterministic ? false : (options.useBook ?? preset.useBook);
  const personality = options.personalityId ? getBotPersonalityById(options.personalityId) : null;
  const activeBias = personality?.evalBias ?? DEFAULT_EVAL_BIAS;

  // Check personality opening repertoire first, then general opening book
  if (useBook && personality) {
    const legalUcis = legalMoves.map(moveUci);
    const prefUci = pickBotPreferredOpeningMove(fen, personality, legalUcis, false);
    if (prefUci) {
      const match = legalMoves.find((m) => moveUci(m) === prefUci);
      if (match) {
        return {
          bestMoveUci: prefUci,
          bestMoveSan: match.san,
          evalCpWhite: evaluatePositionWhiteCp(game),
          mateIn: null,
          depthReached: 1,
          nodes: 1,
        };
      }
    }
  }

  if (useBook) {
    const bookKey = fen.split(' ').slice(0, 4).join(' ');
    const bookMoves = OPENING_BOOK[bookKey];
    if (bookMoves && bookMoves.length > 0) {
      const chosenUci = bookMoves[Math.floor(Math.random() * bookMoves.length)];
      const match = legalMoves.find((m) => moveUci(m) === chosenUci);
      if (match) {
        return {
          bestMoveUci: chosenUci,
          bestMoveSan: match.san,
          evalCpWhite: evaluatePositionWhiteCp(game),
          mateIn: null,
          depthReached: 1,
          nodes: 1,
        };
      }
    }
  }

  const sideSign = game.turn() === 'w' ? 1 : -1;
  const ctx: SearchContext = {
    nodes: 0,
    deadlineMs: Date.now() + Math.max(80, timeLimitMs),
    aborted: false,
    skipQuiescence,
    bias: activeBias,
    tt: new Map(),
    killers: [],
    history: new Map(),
  };

  let bestMove = legalMoves[0];
  let bestScoreSide = -Infinity;
  let depthReached = 1;

  // Iterative deepening
  for (let depth = 1; depth <= targetDepth; depth++) {
    const ordered = orderMoves([...legalMoves], moveUci(bestMove), 0, ctx);
    let iterBestMove = ordered[0];
    let iterBestScore = -Infinity;
    const moveScores: { move: Move; score: number }[] = [];

    for (const move of ordered) {
      game.move(move);
      const score = -negamax(game, depth - 1, -Infinity, Infinity, 1, ctx);
      game.undo();

      if (ctx.aborted && depth > 1) break;
      moveScores.push({ move, score });

      if (score > iterBestScore) {
        iterBestScore = score;
        iterBestMove = move;
      }
      // Instant mate-in-1 shortcut
      if (score >= MATE_SCORE - 2) {
        break;
      }
    }

    if (ctx.aborted && depth > 1) break;

    depthReached = depth;
    const sorted = [...moveScores].sort((a, b) => b.score - a.score);
    if (blunderRate > 0 && sorted.length > 2 && iterBestScore < MATE_SCORE - 10 && Math.random() < blunderRate) {
      // Bounded ELO-matched oversight: pick from top plausible imperfect moves rather than total random hangs
      const maxDropCp = Math.max(120, Math.min(480, noiseCp + 120));
      const plausible = sorted.filter((m, idx) => idx > 0 && iterBestScore - m.score <= maxDropCp);
      const fallbackPool = sorted.slice(1, Math.min(sorted.length, 4));
      const pool = plausible.length > 0 ? plausible : fallbackPool;
      const picked = pool[Math.floor(Math.random() * pool.length)];
      bestMove = picked.move;
      bestScoreSide = picked.score;
    } else if (noiseCp > 0 && sorted.length > 1 && iterBestScore < MATE_SCORE - 10) {
      const noisy = sorted.map((item) => ({
        move: item.move,
        score: item.score,
        noisyScore: item.score + (Math.random() * 2 - 1) * noiseCp,
      }));
      noisy.sort((a, b) => b.noisyScore - a.noisyScore);
      bestMove = noisy[0].move;
      bestScoreSide = noisy[0].score;
    } else {
      bestMove = iterBestMove;
      bestScoreSide = iterBestScore;
    }

    if (Math.abs(bestScoreSide) >= MATE_SCORE - 20) break;
    if (Date.now() >= ctx.deadlineMs) break;
  }

  const evalCpWhite = Math.round(sideSign * bestScoreSide);
  let mateIn: number | null = null;
  if (Math.abs(bestScoreSide) >= MATE_SCORE - 100) {
    const plies = MATE_SCORE - Math.abs(bestScoreSide);
    mateIn = Math.max(1, Math.ceil(plies / 2)) * (evalCpWhite > 0 ? 1 : -1);
  }

  return {
    bestMoveUci: moveUci(bestMove),
    bestMoveSan: bestMove.san,
    evalCpWhite,
    mateIn,
    depthReached,
    nodes: ctx.nodes,
  };
}

export interface MoveClassifyContext {
  isCheck?: boolean;
  isCheckmate?: boolean;
  isCapture?: boolean;
  isPromotion?: boolean;
  isSacrifice?: boolean;
  ply?: number;
}

export function classifyMoveLoss(
  cpLoss: number,
  isBest: boolean,
  context?: MoveClassifyContext,
): MoveClassification {
  if (isBest || cpLoss <= 12) {
    if (context?.isSacrifice) return 'brilliant';
    return 'best';
  }
  const isTactical = Boolean(context?.isCheck || context?.isCapture || context?.isPromotion);
  if (cpLoss <= 25) {
    return isTactical ? 'tricky' : 'best';
  }
  if (cpLoss <= 42) {
    return isTactical ? 'tricky' : 'excellent';
  }
  if (cpLoss <= 70) {
    if (isTactical && cpLoss <= 55) return 'tricky';
    return 'good';
  }
  if (cpLoss <= 140) return 'inaccuracy';
  if (cpLoss <= 260) return 'mistake';
  return 'blunder';
}

function fastEvaluateSinglePosition(
  game: Chess,
  maxDepth: number,
  timeLimitMs: number,
  tt: Map<string, TTEntry>,
  sharedHistory: Map<string, number>,
): { bestMoveUci: string; bestMoveSan: string; evalCpWhite: number; depthReached: number } | null {
  const legalMoves = game.moves({ verbose: true });
  if (legalMoves.length === 0) {
    return {
      bestMoveUci: '',
      bestMoveSan: '',
      evalCpWhite: evaluatePositionWhiteCp(game),
      depthReached: maxDepth,
    };
  }

  const sideSign = game.turn() === 'w' ? 1 : -1;
  const ctx: SearchContext = {
    nodes: 0,
    deadlineMs: Date.now() + Math.max(10, timeLimitMs),
    aborted: false,
    // Fast depth-1 mode skips quiescence to stay crisp; depth >= 2 always runs quiescence.
    skipQuiescence: maxDepth <= 1,
    bias: DEFAULT_EVAL_BIAS,
    tt,
    killers: [],
    history: sharedHistory,
  };

  const key = game.fen().split(' ').slice(0, 4).join(' ');
  const ttHit = tt.get(key);

  let bestMove = legalMoves[0];
  let bestScoreSide = -Infinity;
  let depthReached = 1;

  for (let d = 1; d <= maxDepth; d++) {
    const ordered = orderMoves(
      [...legalMoves],
      d > 1 ? moveUci(bestMove) : ttHit?.bestUci,
      0,
      ctx,
    );
    let iterBestMove = ordered[0];
    let iterBestScore = -Infinity;
    let alpha = -Infinity;

    for (const move of ordered) {
      game.move(move);
      const score = -negamax(game, d - 1, -Infinity, -alpha, 1, ctx);
      game.undo();

      if (ctx.aborted && d > 1) break;
      if (score > iterBestScore) {
        iterBestScore = score;
        iterBestMove = move;
      }
      if (score > alpha) {
        alpha = score;
      }
      if (score >= MATE_BOUND) break;
    }

    if (ctx.aborted && d > 1) break;
    bestMove = iterBestMove;
    bestScoreSide = iterBestScore;
    depthReached = d;
    if (Math.abs(bestScoreSide) >= MATE_BOUND) break;
    if (Date.now() >= ctx.deadlineMs) break;
  }

  if (sharedHistory.size > 400) {
    for (const [hKey, val] of sharedHistory) {
      const nextVal = val >> 1;
      if (nextVal <= 1) sharedHistory.delete(hKey);
      else sharedHistory.set(hKey, nextVal);
    }
  }

  return {
    bestMoveUci: moveUci(bestMove),
    bestMoveSan: bestMove.san,
    evalCpWhite: Math.round(sideSign * bestScoreSide),
    depthReached,
  };
}

export function analyzeGamePgn(pgn: string, depth: number = 3): {
  moves: AnalyzedMove[];
  whiteAccuracy: number;
  blackAccuracy: number;
  countsWhite: import('./types').MoveQualityCounts;
  countsBlack: import('./types').MoveQualityCounts;
  countsTotal: import('./types').MoveQualityCounts;
  bestMoment: AnalyzedMove | null;
  biggestBlunder: AnalyzedMove | null;
  analysisMs: number;
} {
  const startedMs = Date.now();
  const emptyCounts = (): import('./types').MoveQualityCounts => ({
    brilliant: 0,
    best: 0,
    excellent: 0,
    tricky: 0,
    good: 0,
    inaccuracy: 0,
    mistake: 0,
    blunder: 0,
  });

  const countsWhite = emptyCounts();
  const countsBlack = emptyCounts();
  const countsTotal = emptyCounts();

  const source = new Chess();
  try {
    source.loadPgn(pgn, { strict: false });
  } catch {
    return {
      moves: [],
      whiteAccuracy: 100,
      blackAccuracy: 100,
      countsWhite,
      countsBlack,
      countsTotal,
      bestMoment: null,
      biggestBlunder: null,
      analysisMs: 0,
    };
  }
  const verbose = source.history({ verbose: true });

  if (verbose.length === 0) {
    return {
      moves: [],
      whiteAccuracy: 100,
      blackAccuracy: 100,
      countsWhite,
      countsBlack,
      countsTotal,
      bestMoment: null,
      biggestBlunder: null,
      analysisMs: 0,
    };
  }

  const clampedDepth = Math.max(1, Math.min(4, Math.round(depth)));
  const totalBudgetMs =
    clampedDepth >= 4 ? 7200 : clampedDepth === 3 ? 4200 : clampedDepth === 2 ? 2000 : 800;
  const maxPerPlyMs =
    clampedDepth >= 4 ? 420 : clampedDepth === 3 ? 280 : clampedDepth === 2 ? 120 : 30;
  const minPerPlyMs = clampedDepth >= 4 ? 50 : clampedDepth === 3 ? 40 : clampedDepth === 2 ? 20 : 10;
  const perPlyMs = Math.max(
    minPerPlyMs,
    Math.min(maxPerPlyMs, Math.floor(totalBudgetMs / (verbose.length + 1))),
  );
  // Keep uniform search depth across the game; cap ultra-long games only gently so budget holds.
  const effectiveDepth =
    verbose.length > 70 && clampedDepth > 2 ? 2 : clampedDepth;
  const hardDeadlineMs = startedMs + totalBudgetMs + 1400;
  const sharedTt = new Map<string, TTEntry>();
  const sharedHistory = new Map<string, number>();

  const initialFen = source.header().FEN || (verbose[0] ? verbose[0].before : new Chess().fen());
  let replay: Chess;
  try {
    replay = new Chess(initialFen);
  } catch {
    replay = new Chess();
  }
  const positionSnapshots: Array<{
    fen: string;
    bestMoveUci: string;
    bestMoveSan: string;
    evalCpWhite: number;
    isBookMovePlayed: boolean;
  }> = [];

  for (let i = 0; i <= verbose.length; i++) {
    const fen = replay.fen();
    const bookKey = fen.split(' ').slice(0, 4).join(' ');
    const bookMoves = i < 8 ? OPENING_BOOK[bookKey] : undefined;
    const isTerminal = replay.isGameOver();
    const nextMv = i < verbose.length ? verbose[i] : null;
    const playedUci = nextMv ? nextMv.from + nextMv.to + (nextMv.promotion ?? '') : '';
    const isBookMovePlayed = Boolean(bookMoves && playedUci && bookMoves.includes(playedUci));
    const remainingMs = hardDeadlineMs - Date.now();
    const pliesLeft = Math.max(1, verbose.length - i + 1);
    const adaptivePlyMs =
      remainingMs <= 120
        ? 12
        : Math.max(12, Math.min(perPlyMs, Math.floor(remainingMs / pliesLeft)));
    const adaptiveDepth =
      remainingMs <= 350 ? Math.min(2, effectiveDepth) : effectiveDepth;

    if (isTerminal) {
      positionSnapshots.push({
        fen,
        bestMoveUci: '',
        bestMoveSan: '',
        evalCpWhite: evaluatePositionWhiteCp(replay),
        isBookMovePlayed: false,
      });
    } else if (isBookMovePlayed && nextMv) {
      // Theory moves are genuinely sound; record a fast consistent eval so the graph stays smooth.
      const bookEval = fastEvaluateSinglePosition(
        replay,
        Math.min(2, effectiveDepth),
        Math.min(45, adaptivePlyMs),
        sharedTt,
        sharedHistory,
      );
      positionSnapshots.push({
        fen,
        bestMoveUci: playedUci,
        bestMoveSan: nextMv.san,
        evalCpWhite: bookEval?.evalCpWhite ?? evaluatePositionWhiteCp(replay),
        isBookMovePlayed: true,
      });
    } else {
      const evalRes = fastEvaluateSinglePosition(
        replay,
        adaptiveDepth,
        adaptivePlyMs,
        sharedTt,
        sharedHistory,
      );
      positionSnapshots.push({
        fen,
        bestMoveUci: evalRes?.bestMoveUci ?? '',
        bestMoveSan: evalRes?.bestMoveSan ?? '',
        evalCpWhite: evalRes?.evalCpWhite ?? evaluatePositionWhiteCp(replay),
        isBookMovePlayed: false,
      });
    }

    if (nextMv) {
      try {
        replay.move({
          from: nextMv.from,
          to: nextMv.to,
          promotion: nextMv.promotion,
        });
      } catch {
        try {
          if (nextMv.after) {
            replay.load(nextMv.after);
          }
        } catch {
          // Maintain analysis continuity on custom variant boards
        }
      }
    }
  }

  const analyzed: AnalyzedMove[] = [];
  let whiteAccSum = 0;
  let whiteCount = 0;
  let blackAccSum = 0;
  let blackCount = 0;
  let bestMoment: AnalyzedMove | null = null;
  let biggestBlunder: AnalyzedMove | null = null;
  let biggestBlunderWinLoss = -1;

  for (let i = 0; i < verbose.length; i++) {
    const mv = verbose[i];
    const before = positionSnapshots[i];
    const after = positionSnapshots[i + 1];

    const playedUci = mv.from + mv.to + (mv.promotion ?? '');
    let bestMoveUci = before.bestMoveUci || playedUci;
    let bestMoveSan = before.bestMoveSan || mv.san;
    let isBest = before.isBookMovePlayed || playedUci === bestMoveUci;

    const sideEvalBefore = mv.color === 'w' ? before.evalCpWhite : -before.evalCpWhite;
    const sideEvalAfter = mv.color === 'w' ? after.evalCpWhite : -after.evalCpWhite;
    const rawDelta = sideEvalBefore - sideEvalAfter;

    // If the played move actually evaluated equal or better than the engine's prior best
    // (due to horizon effect), don't falsely penalize the player or recommend a weaker move.
    if (!isBest && !before.isBookMovePlayed && rawDelta <= 0) {
      isBest = true;
      bestMoveUci = playedUci;
      bestMoveSan = mv.san;
    }

    // Conversely, if a non-book move matched the engine's shallower bestMoveUci but the deeper
    // post-move search revealed a major tactical loss (>= 140cp), trust the deeper evaluation!
    if (isBest && !before.isBookMovePlayed && rawDelta >= 140) {
      isBest = false;
    }

    const missedForcedMate = sideEvalBefore >= MATE_BOUND && sideEvalAfter < MATE_BOUND;
    const allowedForcedMate = sideEvalBefore > -MATE_BOUND && sideEvalAfter <= -MATE_BOUND;

    const clampedBefore = Math.max(-10000, Math.min(10000, sideEvalBefore));
    const clampedAfter = Math.max(-10000, Math.min(10000, sideEvalAfter));
    const cpLoss = isBest
      ? 0
      : Math.max(0, Math.min(10000, Math.round(Math.max(0, clampedBefore - clampedAfter))));

    const winBefore = cpToWinPercent(clampedBefore);
    const winAfter = cpToWinPercent(clampedAfter);
    const winPctLoss = isBest ? 0 : Math.max(0, winBefore - winAfter);
    const moveAcc = computeMoveAccuracyFromWinLoss(winPctLoss);

    const pieceVal = PIECE_VALUES[mv.piece] ?? 100;
    const capturedVal = mv.captured ? PIECE_VALUES[mv.captured] ?? 100 : 0;
    const isSacrifice = Boolean(
      isBest &&
        !before.isBookMovePlayed &&
        i >= 8 &&
        pieceVal >= 320 &&
        (!mv.captured || capturedVal < pieceVal) &&
        (mv.san.includes('+') || mv.san.includes('#')) &&
        sideEvalAfter >= 80,
    );

    const classification = classifyMoveByWinLoss(winPctLoss, cpLoss, isBest, {
      isCheck: mv.san.includes('+'),
      isCheckmate: mv.san.includes('#'),
      isCapture: Boolean(mv.captured),
      isPromotion: Boolean(mv.promotion),
      isSacrifice,
      ply: i + 1,
      missedForcedMate,
      allowedForcedMate,
    });

    countsTotal[classification] += 1;
    if (mv.color === 'w') {
      countsWhite[classification] += 1;
      whiteAccSum += moveAcc;
      whiteCount++;
    } else {
      countsBlack[classification] += 1;
      blackAccSum += moveAcc;
      blackCount++;
    }

    const entry: AnalyzedMove = {
      ply: i + 1,
      moveNumber: Math.floor(i / 2) + 1,
      color: mv.color,
      san: mv.san,
      uci: playedUci,
      fenBefore: before.fen,
      fenAfter: after.fen,
      evalBeforeCp: before.evalCpWhite,
      evalAfterCp: after.evalCpWhite,
      bestMoveUci,
      bestMoveSan,
      cpLoss: Math.min(1000, cpLoss),
      classification,
    };
    analyzed.push(entry);

    if (
      classification === 'brilliant' ||
      (classification === 'best' &&
        (!bestMoment ||
          entry.san.includes('#') ||
          (mv.captured && !bestMoment.san.includes('#') && !before.isBookMovePlayed))) ||
      (classification === 'tricky' && !bestMoment)
    ) {
      if (!bestMoment || classification === 'brilliant' || entry.san.includes('#')) {
        bestMoment = entry;
      }
    }
    if (
      (classification === 'blunder' || classification === 'mistake') &&
      (!biggestBlunder ||
        winPctLoss > biggestBlunderWinLoss ||
        (Math.abs(winPctLoss - biggestBlunderWinLoss) < 0.5 && entry.cpLoss > biggestBlunder.cpLoss))
    ) {
      biggestBlunder = entry;
      biggestBlunderWinLoss = winPctLoss;
    }
  }

  const roundAccuracy = (accSum: number, count: number) => {
    if (count === 0) return 100;
    return Math.max(0, Math.min(100, Math.round(accSum / count)));
  };

  return {
    moves: analyzed,
    whiteAccuracy: roundAccuracy(whiteAccSum, whiteCount),
    blackAccuracy: roundAccuracy(blackAccSum, blackCount),
    countsWhite,
    countsBlack,
    countsTotal,
    bestMoment,
    biggestBlunder,
    analysisMs: Date.now() - startedMs,
  };
}

export interface MultiPvLine {
  rank: number;
  bestMoveUci: string;
  bestMoveSan: string;
  evalCpWhite: number;
  mateIn: number | null;
  pvSan: string[];
  depthReached: number;
}

/**
 * Computes the top `count` (1..5) candidate moves and short principal variations
 * for a position, powering Multi-PV Candidate Lines and live variation evaluation.
 */
export function findTopLines(
  fen: string,
  count: number = 3,
  maxDepth: number = 3,
  timeLimitMs: number = 900,
): MultiPvLine[] {
  let game: Chess;
  try {
    game = new Chess(fen);
  } catch {
    return [];
  }
  const legalMoves = game.moves({ verbose: true });
  if (legalMoves.length === 0) return [];

  const targetCount = Math.max(1, Math.min(5, Math.min(count, legalMoves.length)));
  const clampedDepth = Math.max(1, Math.min(4, Math.round(maxDepth)));
  const sideSign = game.turn() === 'w' ? 1 : -1;
  const deadlineMs = Date.now() + Math.max(120, timeLimitMs);

  const ctx: SearchContext = {
    nodes: 0,
    deadlineMs,
    aborted: false,
    skipQuiescence: clampedDepth <= 1,
    bias: DEFAULT_EVAL_BIAS,
    tt: new Map(),
    killers: [],
    history: new Map(),
  };

  let scored: Array<{ move: Move; scoreSide: number; depth: number }> = legalMoves.map((move) => ({
    move,
    scoreSide: 0,
    depth: 1,
  }));

  for (let d = 1; d <= clampedDepth; d++) {
    const ordered = [...scored].sort((a, b) => b.scoreSide - a.scoreSide);
    const candidates = d === 1 ? ordered : ordered.slice(0, Math.min(ordered.length, Math.max(targetCount + 5, 8)));
    const nextScored: Array<{ move: Move; scoreSide: number; depth: number }> = [];
    for (const item of candidates) {
      game.move(item.move);
      const score = -negamax(game, d - 1, -Infinity, Infinity, 1, ctx);
      game.undo();
      if (ctx.aborted && d > 1) break;
      nextScored.push({ move: item.move, scoreSide: score, depth: d });
    }
    if (ctx.aborted && d > 1) break;
    scored = nextScored.sort((a, b) => b.scoreSide - a.scoreSide);
    if (Date.now() >= deadlineMs) break;
  }

  const top = scored.slice(0, targetCount);

  return top.map((item, idx) => {
    const evalCpWhite = Math.round(sideSign * item.scoreSide);
    let mateIn: number | null = null;
    if (Math.abs(item.scoreSide) >= MATE_BOUND) {
      const plies = Math.max(0, MATE_SCORE - Math.abs(item.scoreSide));
      mateIn = Math.max(1, Math.ceil(plies / 2)) * (evalCpWhite > 0 ? 1 : -1);
    }

    // Extract a short 4-ply principal variation using TT best moves
    const pvSan: string[] = [item.move.san];
    const pvBoard = new Chess(fen);
    try {
      pvBoard.move(item.move);
      for (let step = 0; step < 3; step++) {
        if (pvBoard.isGameOver()) break;
        const fp = pvBoard.fen().split(' ');
        const ttKey = `${fp[0]} ${fp[1]} ${fp[2]} ${fp[3]}`;
        const hit = ctx.tt.get(ttKey);
        if (!hit?.bestUci) break;
        const mv = pvBoard.move({
          from: hit.bestUci.slice(0, 2),
          to: hit.bestUci.slice(2, 4),
          promotion: hit.bestUci[4] || undefined,
        });
        if (!mv) break;
        pvSan.push(mv.san);
      }
    } catch {
      // Keep verified root move if PV walk hits an edge case
    }

    return {
      rank: idx + 1,
      bestMoveUci: moveUci(item.move),
      bestMoveSan: item.move.san,
      evalCpWhite,
      mateIn,
      pvSan,
      depthReached: item.depth,
    };
  });
}
