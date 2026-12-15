import { Chess, type Move, type PieceSymbol } from 'chess.js';
import type { AiDifficulty, AnalyzedMove, MoveClassification } from './types';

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

// Small classical opening book keyed by first 4 FEN fields
const OPENING_BOOK: Record<string, string[]> = {
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -': ['e2e4', 'd2d4', 'c2c4', 'g1f3'],
  'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -': ['e7e5', 'c7c5', 'e7e6', 'c7c6'],
  'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq -': ['d7d5', 'g8f6', 'e7e6'],
  'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -': ['g1f3', 'f1c4', 'b1c3'],
  'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq -': ['b8c6', 'g8f6'],
  'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq -': ['f1b5', 'f1c4', 'd2d4'],
  'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -': ['g1f3', 'b1c3', 'c2c3'],
  'rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq -': ['c2c4', 'g1f3', 'c1f4'],
};

const MATE_SCORE = 100000;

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

  const board = game.board();
  let whiteMaterial = 0;
  let blackMaterial = 0;
  let whiteBishops = 0;
  let blackBishops = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece || piece.type === 'k') continue;
      if (piece.color === 'w') {
        whiteMaterial += PIECE_VALUES[piece.type];
        if (piece.type === 'b') whiteBishops++;
      } else {
        blackMaterial += PIECE_VALUES[piece.type];
        if (piece.type === 'b') blackBishops++;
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

  // Bishop pair bonus
  if (whiteBishops >= 2) score += 30;
  if (blackBishops >= 2) score -= 30;

  return score;
}

function orderMoves(moves: Move[], ttBestUci?: string): Move[] {
  return moves.sort((a, b) => scoreMove(b, ttBestUci) - scoreMove(a, ttBestUci));
}

function scoreMove(move: Move, ttBestUci?: string): number {
  const uci = move.from + move.to + (move.promotion ?? '');
  if (ttBestUci && uci === ttBestUci) return 100000;
  let score = 0;
  if (move.captured) {
    score += 10 * PIECE_VALUES[move.captured] - PIECE_VALUES[move.piece] + 1000;
  }
  if (move.promotion) {
    score += PIECE_VALUES[move.promotion] + 800;
  }
  if (move.san.includes('+')) score += 60;
  if (move.san === 'O-O' || move.san === 'O-O-O') score += 45;
  return score;
}

interface SearchContext {
  nodes: number;
  deadlineMs: number;
  aborted: boolean;
  skipQuiescence: boolean;
  tt: Map<string, { depth: number; score: number; bestUci: string }>;
}

function quiescence(game: Chess, alpha: number, beta: number, ctx: SearchContext, qDepth: number): number {
  ctx.nodes++;
  if ((ctx.nodes & 511) === 0 && Date.now() >= ctx.deadlineMs) {
    ctx.aborted = true;
    return 0;
  }

  const sideSign = game.turn() === 'w' ? 1 : -1;
  const standPat = sideSign * evaluatePositionWhiteCp(game);
  if (standPat >= beta) return beta;
  if (standPat > alpha) alpha = standPat;
  if (qDepth <= 0) return alpha;

  const captures = game.moves({ verbose: true }).filter((m) => m.captured || m.promotion);
  orderMoves(captures);

  for (const move of captures) {
    game.move(move);
    const score = -quiescence(game, -beta, -alpha, ctx, qDepth - 1);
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
  if ((ctx.nodes & 511) === 0 && Date.now() >= ctx.deadlineMs) {
    ctx.aborted = true;
    return 0;
  }

  if (game.isCheckmate()) {
    return -(MATE_SCORE - ply);
  }
  if (game.isDraw() || game.isStalemate() || game.isThreefoldRepetition() || game.isInsufficientMaterial()) {
    return 0;
  }
  if (depth <= 0) {
    if (ctx.skipQuiescence) {
      const sideSign = game.turn() === 'w' ? 1 : -1;
      return sideSign * evaluatePositionWhiteCp(game);
    }
    return quiescence(game, alpha, beta, ctx, 4);
  }

  const key = game.fen().split(' ').slice(0, 4).join(' ');
  const cached = ctx.tt.get(key);
  if (cached && cached.depth >= depth) {
    return cached.score;
  }

  const moves = orderMoves(game.moves({ verbose: true }), cached?.bestUci);
  if (moves.length === 0) return 0;

  let bestScore = -Infinity;
  let bestUci = '';

  for (const move of moves) {
    game.move(move);
    const score = -negamax(game, depth - 1, -beta, -alpha, ply + 1, ctx);
    game.undo();

    if (ctx.aborted) return 0;

    if (score > bestScore) {
      bestScore = score;
      bestUci = move.from + move.to + (move.promotion ?? '');
    }
    if (score > alpha) {
      alpha = score;
    }
    if (alpha >= beta) {
      break;
    }
  }

  if (ctx.tt.size < 25000) {
    ctx.tt.set(key, { depth, score: bestScore, bestUci });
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
    noiseCp: 430,
    blunderRate: 0.36,
    skipQuiescence: true,
    useBook: false,
    estimatedElo: 400,
  },
  Easy: {
    maxDepth: 1,
    defaultTimeMs: 260,
    noiseCp: 200,
    blunderRate: 0.14,
    skipQuiescence: false,
    useBook: false,
    estimatedElo: 750,
  },
  Medium: {
    maxDepth: 2,
    defaultTimeMs: 420,
    noiseCp: 85,
    blunderRate: 0.04,
    skipQuiescence: false,
    useBook: true,
    estimatedElo: 1100,
  },
  Hard: {
    maxDepth: 3,
    defaultTimeMs: 850,
    noiseCp: 14,
    blunderRate: 0,
    skipQuiescence: false,
    useBook: true,
    estimatedElo: 1450,
  },
  Expert: {
    maxDepth: 4,
    defaultTimeMs: 1450,
    noiseCp: 0,
    blunderRate: 0,
    skipQuiescence: false,
    useBook: true,
    estimatedElo: 1800,
  },
  Max: {
    maxDepth: 5,
    defaultTimeMs: 2400,
    noiseCp: 0,
    blunderRate: 0,
    skipQuiescence: false,
    useBook: true,
    estimatedElo: 2150,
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

  // Check opening book for natural varied openings
  if (useBook) {
    const bookKey = fen.split(' ').slice(0, 4).join(' ');
    const bookMoves = OPENING_BOOK[bookKey];
    if (bookMoves && bookMoves.length > 0) {
      const chosenUci = bookMoves[Math.floor(Math.random() * bookMoves.length)];
      const match = legalMoves.find((m) => m.from + m.to + (m.promotion ?? '') === chosenUci);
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
    tt: new Map(),
  };

  let bestMove = legalMoves[0];
  let bestScoreSide = -Infinity;
  let depthReached = 1;

  // Iterative deepening
  for (let depth = 1; depth <= targetDepth; depth++) {
    const ordered = orderMoves([...legalMoves], bestMove.from + bestMove.to + (bestMove.promotion ?? ''));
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
    if (blunderRate > 0 && moveScores.length > 2 && Math.random() < blunderRate) {
      // Simulate realistic low-ELO beginner oversight by choosing from top-to-mid candidate moves
      const sorted = [...moveScores].sort((a, b) => b.score - a.score);
      const poolEnd = Math.min(sorted.length, Math.max(3, Math.ceil(sorted.length * 0.65)));
      const pickIdx = 1 + Math.floor(Math.random() * Math.max(1, poolEnd - 1));
      const picked = sorted[Math.min(pickIdx, sorted.length - 1)];
      bestMove = picked.move;
      bestScoreSide = picked.score;
    } else if (noiseCp > 0 && moveScores.length > 1 && iterBestScore < MATE_SCORE - 10) {
      const noisy = moveScores.map((item) => ({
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
    bestMoveUci: bestMove.from + bestMove.to + (bestMove.promotion ?? ''),
    bestMoveSan: bestMove.san,
    evalCpWhite,
    mateIn,
    depthReached,
    nodes: ctx.nodes,
  };
}

export function classifyMoveLoss(cpLoss: number, isBest: boolean): MoveClassification {
  if (isBest || cpLoss <= 25) return 'best';
  if (cpLoss <= 70) return 'good';
  if (cpLoss <= 140) return 'inaccuracy';
  if (cpLoss <= 260) return 'mistake';
  return 'blunder';
}

export function analyzeGamePgn(pgn: string, depth: number = 2): {
  moves: AnalyzedMove[];
  whiteAccuracy: number;
  blackAccuracy: number;
} {
  const source = new Chess();
  source.loadPgn(pgn);
  const verbose = source.history({ verbose: true });

  const replay = new Chess();
  const analyzed: AnalyzedMove[] = [];
  let whiteLossTotal = 0;
  let whiteCount = 0;
  let blackLossTotal = 0;
  let blackCount = 0;

  for (let i = 0; i < verbose.length; i++) {
    const mv = verbose[i];
    const fenBefore = replay.fen();
    const bestRes = findBestMove(fenBefore, {
      maxDepth: depth,
      timeLimitMs: 45,
      deterministic: true,
    });
    const evalBeforeCp = bestRes ? bestRes.evalCpWhite : evaluatePositionWhiteCp(replay);

    replay.move(mv);
    const fenAfter = replay.fen();
    const afterRes =
      depth > 1
        ? findBestMove(fenAfter, {
            maxDepth: 1,
            timeLimitMs: 35,
            deterministic: true,
          })
        : null;
    const evalAfterCp = afterRes ? afterRes.evalCpWhite : evaluatePositionWhiteCp(replay);

    const playedUci = mv.from + mv.to + (mv.promotion ?? '');
    const bestMoveUci = bestRes?.bestMoveUci ?? playedUci;
    const bestMoveSan = bestRes?.bestMoveSan ?? mv.san;
    const isBest = playedUci === bestMoveUci;

    // Centipawn loss from the moving player's perspective
    const rawDelta = mv.color === 'w' ? evalBeforeCp - evalAfterCp : evalAfterCp - evalBeforeCp;
    const cpLoss = isBest ? 0 : Math.max(0, Math.min(1000, Math.round(rawDelta)));
    const classification = classifyMoveLoss(cpLoss, isBest);

    if (mv.color === 'w') {
      whiteLossTotal += Math.min(350, cpLoss);
      whiteCount++;
    } else {
      blackLossTotal += Math.min(350, cpLoss);
      blackCount++;
    }

    analyzed.push({
      ply: i + 1,
      moveNumber: Math.floor(i / 2) + 1,
      color: mv.color,
      san: mv.san,
      uci: playedUci,
      fenBefore,
      fenAfter,
      evalBeforeCp,
      evalAfterCp,
      bestMoveUci,
      bestMoveSan,
      cpLoss,
      classification,
    });
  }

  const toAccuracy = (totalLoss: number, count: number) => {
    if (count === 0) return 100;
    const avgLoss = totalLoss / count;
    return Math.max(10, Math.min(100, Math.round(100 * Math.exp(-avgLoss / 220))));
  };

  return {
    moves: analyzed,
    whiteAccuracy: toAccuracy(whiteLossTotal, whiteCount),
    blackAccuracy: toAccuracy(blackLossTotal, blackCount),
  };
}
