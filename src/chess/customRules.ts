import type { PieceSymbol, Square } from 'chess.js';
import type { AiDifficulty, PieceColor } from './types';

export interface CustomPiece {
  type: PieceSymbol;
  color: PieceColor;
}

export interface CustomArmyCounts {
  k: number;
  q: number;
  r: number;
  b: number;
  n: number;
  p: number;
}

export interface CustomMove {
  from: Square;
  to: Square;
  piece: PieceSymbol;
  color: PieceColor;
  captured?: PieceSymbol;
  promotion?: PieceSymbol;
  isEnPassant?: boolean;
  san: string;
}

export interface CustomGameState {
  board: (CustomPiece | null)[][]; // [rankIdx 0..7 where 0=rank 8, 7=rank 1][fileIdx 0..7 where 0=a, 7=h]
  initialFen?: string;
  turn: PieceColor;
  enPassantTarget: Square | null;
  halfMoveClock: number;
  fullMoveNumber: number;
  history: CustomMove[];
  startingMultiKing: boolean;
  whiteArmy: CustomArmyCounts;
  blackArmy: CustomArmyCounts;
  result: '*' | '1-0' | '0-1' | '1/2-1/2';
  resultReason: string;
  prevState?: CustomGameState;
}

export const STANDARD_ARMY: CustomArmyCounts = {
  k: 1,
  q: 1,
  r: 2,
  b: 2,
  n: 2,
  p: 8,
};

export interface CustomArmyPreset {
  id: string;
  label: string;
  white: CustomArmyCounts;
  black: CustomArmyCounts;
}

export const CUSTOM_ARMY_PRESETS: CustomArmyPreset[] = [
  {
    id: 'standard',
    label: 'Standard',
    white: { k: 1, q: 1, r: 2, b: 2, n: 2, p: 8 },
    black: { k: 1, q: 1, r: 2, b: 2, n: 2, p: 8 },
  },
  {
    id: 'three_kings',
    label: '3 Kings Royal',
    white: { k: 3, q: 1, r: 2, b: 2, n: 2, p: 8 },
    black: { k: 3, q: 1, r: 2, b: 2, n: 2, p: 8 },
  },
  {
    id: 'all_queens',
    label: 'Queen Chaos',
    white: { k: 1, q: 7, r: 0, b: 0, n: 0, p: 8 },
    black: { k: 1, q: 7, r: 0, b: 0, n: 0, p: 8 },
  },
  {
    id: 'boss_fight',
    label: 'Boss Fight',
    white: { k: 2, q: 3, r: 2, b: 2, n: 2, p: 8 },
    black: { k: 4, q: 2, r: 4, b: 2, n: 2, p: 8 },
  },
  {
    id: 'knight_horde',
    label: 'Knight Horde',
    white: { k: 1, q: 0, r: 0, b: 0, n: 12, p: 4 },
    black: { k: 1, q: 1, r: 2, b: 2, n: 2, p: 8 },
  },
  {
    id: 'pawn_swarm',
    label: 'Pawn Swarm',
    white: { k: 2, q: 0, r: 0, b: 0, n: 0, p: 16 },
    black: { k: 1, q: 1, r: 2, b: 2, n: 2, p: 4 },
  },
];

const FILES = 'abcdefgh';
const CENTER_FILE_ORDER = [4, 3, 5, 2, 6, 1, 7, 0];

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 1200,
};

export function totalArmyPieces(army: CustomArmyCounts): number {
  return army.k + army.q + army.r + army.b + army.n + army.p;
}

export function isStandardArmyConfig(white: CustomArmyCounts, black: CustomArmyCounts): boolean {
  const keys: (keyof CustomArmyCounts)[] = ['k', 'q', 'r', 'b', 'n', 'p'];
  return keys.every((k) => white[k] === STANDARD_ARMY[k] && black[k] === STANDARD_ARMY[k]);
}

export function clampArmyCounts(raw: CustomArmyCounts): CustomArmyCounts {
  const safe: CustomArmyCounts = {
    k: Math.max(1, Math.min(8, Math.floor(raw.k || 1))),
    q: Math.max(0, Math.min(15, Math.floor(raw.q || 0))),
    r: Math.max(0, Math.min(15, Math.floor(raw.r || 0))),
    b: Math.max(0, Math.min(15, Math.floor(raw.b || 0))),
    n: Math.max(0, Math.min(15, Math.floor(raw.n || 0))),
    p: Math.max(0, Math.min(16, Math.floor(raw.p || 0))),
  };
  // Trim excess pieces if over 32 squares (4 ranks per side)
  const trimOrder: (keyof CustomArmyCounts)[] = ['p', 'n', 'b', 'r', 'q', 'k'];
  while (totalArmyPieces(safe) > 32) {
    let trimmed = false;
    for (const key of trimOrder) {
      const min = key === 'k' ? 1 : 0;
      if (safe[key] > min) {
        safe[key]--;
        trimmed = true;
        break;
      }
    }
    if (!trimmed) break;
  }
  return safe;
}

export function squareToCoords(sq: Square): { r: number; c: number } {
  const c = FILES.indexOf(sq[0]);
  const rank = Number(sq[1]);
  return { r: 8 - rank, c };
}

export function coordsToSquare(r: number, c: number): Square {
  return `${FILES[c]}${8 - r}` as Square;
}

function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

function cloneBoard(board: (CustomPiece | null)[][]): (CustomPiece | null)[][] {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

function placeTeamOnBoard(
  board: (CustomPiece | null)[][],
  army: CustomArmyCounts,
  color: PieceColor,
): void {
  const isStandard =
    army.k === 1 && army.q === 1 && army.r === 2 && army.b === 2 && army.n === 2 && army.p === 8;

  if (isStandard) {
    const backRow: PieceSymbol[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
    const backRank = color === 'w' ? 7 : 0;
    const pawnRank = color === 'w' ? 6 : 1;
    for (let c = 0; c < 8; c++) {
      board[backRank][c] = { type: backRow[c], color };
      board[pawnRank][c] = { type: 'p', color };
    }
    return;
  }

  // Non-pawn pieces placed from back rank forward, centered symmetrically
  const majorPieces: PieceSymbol[] = [];
  for (let i = 0; i < army.k; i++) majorPieces.push('k');
  for (let i = 0; i < army.q; i++) majorPieces.push('q');
  for (let i = 0; i < army.r; i++) majorPieces.push('r');
  for (let i = 0; i < army.b; i++) majorPieces.push('b');
  for (let i = 0; i < army.n; i++) majorPieces.push('n');

  const pawns: PieceSymbol[] = [];
  for (let i = 0; i < army.p; i++) pawns.push('p');

  // Ranks available for each side: White uses [7, 6, 5, 4], Black uses [0, 1, 2, 3]
  const sideRanks = color === 'w' ? [7, 6, 5, 4] : [0, 1, 2, 3];

  const occupied = new Set<string>();
  const placePiece = (r: number, c: number, type: PieceSymbol) => {
    board[r][c] = { type, color };
    occupied.add(`${r},${c}`);
  };

  // Place major pieces starting from back rank
  let majorIdx = 0;
  for (const r of sideRanks) {
    if (majorIdx >= majorPieces.length) break;
    for (const c of CENTER_FILE_ORDER) {
      if (majorIdx >= majorPieces.length) break;
      placePiece(r, c, majorPieces[majorIdx++]);
    }
  }

  // Place pawns in front of major pieces (starting on rank 2 / rank 7 if available, or next free rank)
  const pawnRankPreference = color === 'w' ? [6, 5, 4, 7] : [1, 2, 3, 0];
  let pawnIdx = 0;
  for (const r of pawnRankPreference) {
    if (pawnIdx >= pawns.length) break;
    for (const c of CENTER_FILE_ORDER) {
      if (pawnIdx >= pawns.length) break;
      if (!occupied.has(`${r},${c}`)) {
        placePiece(r, c, pawns[pawnIdx++]);
      }
    }
  }
}

export function buildCustomBoard(white: CustomArmyCounts, black: CustomArmyCounts): (CustomPiece | null)[][] {
  const safeWhite = clampArmyCounts(white);
  const safeBlack = clampArmyCounts(black);
  const board: (CustomPiece | null)[][] = Array.from({ length: 8 }, () =>
    Array.from({ length: 8 }, () => null),
  );
  placeTeamOnBoard(board, safeWhite, 'w');
  placeTeamOnBoard(board, safeBlack, 'b');
  return board;
}

export function countKingsOnBoard(board: (CustomPiece | null)[][], color: PieceColor): number {
  let count = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.color === color && p.type === 'k') count++;
    }
  }
  return count;
}

export function createCustomGame(white: CustomArmyCounts, black: CustomArmyCounts): CustomGameState {
  const safeWhite = clampArmyCounts(white);
  const safeBlack = clampArmyCounts(black);
  const board = buildCustomBoard(safeWhite, safeBlack);
  const state: CustomGameState = {
    board,
    turn: 'w',
    enPassantTarget: null,
    halfMoveClock: 0,
    fullMoveNumber: 1,
    history: [],
    startingMultiKing: safeWhite.k > 1 || safeBlack.k > 1,
    whiteArmy: safeWhite,
    blackArmy: safeBlack,
    result: '*',
    resultReason: '',
  };
  state.initialFen = customStateToFen(state);
  return state;
}

export function isSquareAttackedBy(
  board: (CustomPiece | null)[][],
  targetR: number,
  targetC: number,
  attackerColor: PieceColor,
): boolean {
  // Pawn attacks
  const pawnSourceRow = attackerColor === 'w' ? targetR + 1 : targetR - 1;
  if (inBounds(pawnSourceRow, targetC - 1)) {
    const p = board[pawnSourceRow][targetC - 1];
    if (p && p.color === attackerColor && p.type === 'p') return true;
  }
  if (inBounds(pawnSourceRow, targetC + 1)) {
    const p = board[pawnSourceRow][targetC + 1];
    if (p && p.color === attackerColor && p.type === 'p') return true;
  }

  // Knight attacks
  const knightOffsets = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1],
  ];
  for (const [dr, dc] of knightOffsets) {
    const nr = targetR + dr;
    const nc = targetC + dc;
    if (inBounds(nr, nc)) {
      const p = board[nr][nc];
      if (p && p.color === attackerColor && p.type === 'n') return true;
    }
  }

  // King attacks
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = targetR + dr;
      const nc = targetC + dc;
      if (inBounds(nr, nc)) {
        const p = board[nr][nc];
        if (p && p.color === attackerColor && p.type === 'k') return true;
      }
    }
  }

  // Orthogonal sliding (rook / queen)
  const orthoDirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (const [dr, dc] of orthoDirs) {
    let nr = targetR + dr;
    let nc = targetC + dc;
    while (inBounds(nr, nc)) {
      const p = board[nr][nc];
      if (p) {
        if (p.color === attackerColor && (p.type === 'r' || p.type === 'q')) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  // Diagonal sliding (bishop / queen)
  const diagDirs = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  for (const [dr, dc] of diagDirs) {
    let nr = targetR + dr;
    let nc = targetC + dc;
    while (inBounds(nr, nc)) {
      const p = board[nr][nc];
      if (p) {
        if (p.color === attackerColor && (p.type === 'b' || p.type === 'q')) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  return false;
}

export function getAttackedKingSquares(state: CustomGameState, color: PieceColor): Square[] {
  const enemy: PieceColor = color === 'w' ? 'b' : 'w';
  const attacked: Square[] = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = state.board[r][c];
      if (p && p.color === color && p.type === 'k') {
        if (isSquareAttackedBy(state.board, r, c, enemy)) {
          attacked.push(coordsToSquare(r, c));
        }
      }
    }
  }
  return attacked;
}

function generatePseudoLegalMoves(state: CustomGameState, onlySquare?: Square): CustomMove[] {
  const moves: CustomMove[] = [];
  const color = state.turn;
  const enemy: PieceColor = color === 'w' ? 'b' : 'w';

  const startCoord = onlySquare ? squareToCoords(onlySquare) : null;
  const rMin = startCoord ? startCoord.r : 0;
  const rMax = startCoord ? startCoord.r : 7;
  const cMin = startCoord ? startCoord.c : 0;
  const cMax = startCoord ? startCoord.c : 7;

  const pushMove = (
    fromR: number,
    fromC: number,
    toR: number,
    toC: number,
    piece: PieceSymbol,
    captured?: PieceSymbol,
    promotion?: PieceSymbol,
    isEnPassant?: boolean,
  ) => {
    const from = coordsToSquare(fromR, fromC);
    const to = coordsToSquare(toR, toC);
    const piecePrefix = piece === 'p' ? (captured ? from[0] : '') : piece.toUpperCase();
    const captureMark = captured ? 'x' : '';
    const promoSuffix = promotion ? `=${promotion.toUpperCase()}` : '';
    const kingKill = captured === 'k' ? '†' : '';
    moves.push({
      from,
      to,
      piece,
      color,
      captured,
      promotion,
      isEnPassant,
      san: `${piecePrefix}${captureMark}${to}${promoSuffix}${kingKill}`,
    });
  };

  for (let r = rMin; r <= rMax; r++) {
    for (let c = cMin; c <= cMax; c++) {
      const cell = state.board[r][c];
      if (!cell || cell.color !== color) continue;

      if (cell.type === 'p') {
        const dir = color === 'w' ? -1 : 1;
        const startRow = color === 'w' ? 6 : 1;
        const promoRow = color === 'w' ? 0 : 7;
        const oneR = r + dir;

        if (inBounds(oneR, c) && !state.board[oneR][c]) {
          if (oneR === promoRow) {
            for (const promo of ['q', 'r', 'b', 'n'] as PieceSymbol[]) {
              pushMove(r, c, oneR, c, 'p', undefined, promo);
            }
          } else {
            pushMove(r, c, oneR, c, 'p');
            const twoR = r + dir * 2;
            if (r === startRow && inBounds(twoR, c) && !state.board[twoR][c]) {
              pushMove(r, c, twoR, c, 'p');
            }
          }
        }

        // Captures + En Passant
        for (const dc of [-1, 1]) {
          const capC = c + dc;
          if (!inBounds(oneR, capC)) continue;
          const target = state.board[oneR][capC];
          if (target && target.color === enemy) {
            if (oneR === promoRow) {
              for (const promo of ['q', 'r', 'b', 'n'] as PieceSymbol[]) {
                pushMove(r, c, oneR, capC, 'p', target.type, promo);
              }
            } else {
              pushMove(r, c, oneR, capC, 'p', target.type);
            }
          } else if (state.enPassantTarget && coordsToSquare(oneR, capC) === state.enPassantTarget) {
            pushMove(r, c, oneR, capC, 'p', 'p', undefined, true);
          }
        }
      } else if (cell.type === 'n') {
        const offsets = [
          [-2, -1], [-2, 1], [-1, -2], [-1, 2],
          [1, -2], [1, 2], [2, -1], [2, 1],
        ];
        for (const [dr, dc] of offsets) {
          const nr = r + dr;
          const nc = c + dc;
          if (!inBounds(nr, nc)) continue;
          const target = state.board[nr][nc];
          if (!target) pushMove(r, c, nr, nc, 'n');
          else if (target.color === enemy) pushMove(r, c, nr, nc, 'n', target.type);
        }
      } else if (cell.type === 'k') {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) continue;
            const nr = r + dr;
            const nc = c + dc;
            if (!inBounds(nr, nc)) continue;
            const target = state.board[nr][nc];
            if (!target) pushMove(r, c, nr, nc, 'k');
            else if (target.color === enemy) pushMove(r, c, nr, nc, 'k', target.type);
          }
        }
      } else {
        const dirs =
          cell.type === 'b'
            ? [[-1, -1], [-1, 1], [1, -1], [1, 1]]
            : cell.type === 'r'
              ? [[-1, 0], [1, 0], [0, -1], [0, 1]]
              : [[-1, -1], [-1, 1], [1, -1], [1, 1], [-1, 0], [1, 0], [0, -1], [0, 1]];

        for (const [dr, dc] of dirs) {
          let nr = r + dr;
          let nc = c + dc;
          while (inBounds(nr, nc)) {
            const target = state.board[nr][nc];
            if (!target) {
              pushMove(r, c, nr, nc, cell.type);
            } else {
              if (target.color === enemy) {
                pushMove(r, c, nr, nc, cell.type, target.type);
              }
              break;
            }
            nr += dr;
            nc += dc;
          }
        }
      }
    }
  }

  return moves;
}

function applyMoveOnBoard(board: (CustomPiece | null)[][], move: CustomMove): (CustomPiece | null)[][] {
  const next = cloneBoard(board);
  const from = squareToCoords(move.from);
  const to = squareToCoords(move.to);
  const moving = next[from.r][from.c];
  next[from.r][from.c] = null;

  if (move.isEnPassant) {
    next[from.r][to.c] = null;
  }

  if (moving) {
    next[to.r][to.c] = {
      type: move.promotion ?? moving.type,
      color: moving.color,
    };
  }
  return next;
}

export function getCustomLegalMoves(state: CustomGameState, onlySquare?: Square): CustomMove[] {
  if (state.result !== '*') return [];
  const pseudo = generatePseudoLegalMoves(state, onlySquare);
  const myKings = countKingsOnBoard(state.board, state.turn);

  // In multi-king mode (when the side to move has > 1 king), kings are capturable directly.
  if (myKings > 1) {
    return pseudo;
  }

  // When a side has exactly 1 king left, enforce king safety (cannot leave last king in check)
  // unless the move immediately captures the opponent's last king!
  const enemy: PieceColor = state.turn === 'w' ? 'b' : 'w';
  const enemyKings = countKingsOnBoard(state.board, enemy);

  return pseudo.filter((move) => {
    if (move.captured === 'k' && enemyKings <= 1) {
      return true;
    }
    const nextBoard = applyMoveOnBoard(state.board, move);
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = nextBoard[r][c];
        if (p && p.color === state.turn && p.type === 'k') {
          if (isSquareAttackedBy(nextBoard, r, c, enemy)) {
            return false;
          }
        }
      }
    }
    return true;
  });
}

export function applyCustomMove(
  state: CustomGameState,
  from: Square,
  to: Square,
  promotion?: PieceSymbol,
): { nextState: CustomGameState; move: CustomMove } | null {
  const legal = getCustomLegalMoves(state, from).filter((m) => m.to === to);
  if (legal.length === 0) return null;

  const chosen =
    (promotion ? legal.find((m) => m.promotion === promotion) : legal.find((m) => !m.promotion || m.promotion === 'q')) ??
    legal[0];

  const nextBoard = applyMoveOnBoard(state.board, chosen);
  const nextTurn: PieceColor = state.turn === 'w' ? 'b' : 'w';

  let enPassantTarget: Square | null = null;
  if (chosen.piece === 'p') {
    const f = squareToCoords(chosen.from);
    const t = squareToCoords(chosen.to);
    if (Math.abs(f.r - t.r) === 2) {
      enPassantTarget = coordsToSquare((f.r + t.r) / 2, f.c);
    }
  }

  const nextState: CustomGameState = {
    board: nextBoard,
    turn: nextTurn,
    enPassantTarget,
    halfMoveClock: chosen.piece === 'p' || chosen.captured ? 0 : state.halfMoveClock + 1,
    fullMoveNumber: state.turn === 'b' ? state.fullMoveNumber + 1 : state.fullMoveNumber,
    history: [...state.history, chosen],
    startingMultiKing: state.startingMultiKing,
    initialFen: state.initialFen,
    whiteArmy: state.whiteArmy,
    blackArmy: state.blackArmy,
    result: '*',
    resultReason: '',
    prevState: state,
  };

  // Win condition 1: All enemy kings captured!
  const remainingEnemyKings = countKingsOnBoard(nextBoard, nextTurn);
  if (remainingEnemyKings === 0) {
    nextState.result = state.turn === 'w' ? '1-0' : '0-1';
    nextState.resultReason = state.startingMultiKing ? 'all_kings_captured' : 'king_captured';
    return { nextState, move: chosen };
  }

  // Win condition 2: Checkmate or Stalemate when next side has no legal moves
  const nextLegal = getCustomLegalMoves(nextState);
  if (nextLegal.length === 0) {
    const inCheck = getAttackedKingSquares(nextState, nextTurn).length > 0;
    if (inCheck) {
      nextState.result = state.turn === 'w' ? '1-0' : '0-1';
      nextState.resultReason = 'checkmate';
    } else {
      nextState.result = '1/2-1/2';
      nextState.resultReason = 'stalemate';
    }
  } else if (nextState.halfMoveClock >= 100) {
    nextState.result = '1/2-1/2';
    nextState.resultReason = 'fifty_move';
  }

  return { nextState, move: chosen };
}

export function undoCustomMove(state: CustomGameState): CustomGameState | null {
  return state.prevState ?? null;
}

export function evaluateCustomPositionWhiteCp(state: CustomGameState): number {
  if (state.result === '1-0') return 9999;
  if (state.result === '0-1') return -9999;
  if (state.result === '1/2-1/2') return 0;

  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = state.board[r][c];
      if (!p) continue;
      let val = PIECE_VALUES[p.type];
      // Slight central & advancement bonus
      const centerBonus = (3.5 - Math.abs(3.5 - c)) * 5 + (3.5 - Math.abs(3.5 - r)) * 4;
      if (p.type === 'p') {
        const advance = p.color === 'w' ? 6 - r : r - 1;
        val += Math.max(0, advance) * 14;
      } else if (p.type !== 'k') {
        val += centerBonus;
      }
      score += p.color === 'w' ? val : -val;
    }
  }
  return Math.round(score);
}

function scoreMoveOrder(move: CustomMove): number {
  let s = 0;
  if (move.captured === 'k') s += 50000;
  else if (move.captured) s += PIECE_VALUES[move.captured] * 10 - PIECE_VALUES[move.piece];
  if (move.promotion) s += PIECE_VALUES[move.promotion] * 8;
  return s;
}

function quiescenceCustom(
  state: CustomGameState,
  alpha: number,
  beta: number,
  deadlineMs: number,
  qDepth: number,
): number {
  if (state.result !== '*') {
    if (state.result === '1/2-1/2') return 0;
    const whiteWins = state.result === '1-0';
    const sideWins = (whiteWins && state.turn === 'w') || (!whiteWins && state.turn === 'b');
    return sideWins ? 50000 : -50000;
  }

  const cp = evaluateCustomPositionWhiteCp(state);
  const standPat = state.turn === 'w' ? cp : -cp;
  if (standPat >= beta) return beta;
  let a = Math.max(alpha, standPat);
  if (qDepth <= 0 || Date.now() > deadlineMs) return a;

  const captures = getCustomLegalMoves(state).filter((m) => m.captured || m.promotion);
  if (captures.length === 0) return a;
  captures.sort((aMv, bMv) => scoreMoveOrder(bMv) - scoreMoveOrder(aMv));

  const limit = Math.min(captures.length, 16);
  for (let i = 0; i < limit; i++) {
    const applied = applyCustomMove(state, captures[i].from, captures[i].to, captures[i].promotion);
    if (!applied) continue;
    const score = -quiescenceCustom(applied.nextState, -beta, -a, deadlineMs, qDepth - 1);
    if (score >= beta) return beta;
    if (score > a) a = score;
    if (Date.now() > deadlineMs) break;
  }
  return a;
}

function negamaxCustom(
  state: CustomGameState,
  depth: number,
  alpha: number,
  beta: number,
  deadlineMs: number,
  enableQ: boolean,
): number {
  if (state.result !== '*') {
    if (state.result === '1/2-1/2') return 0;
    const whiteWins = state.result === '1-0';
    const sideWins = (whiteWins && state.turn === 'w') || (!whiteWins && state.turn === 'b');
    return sideWins ? 50000 + depth * 10 : -50000 - depth * 10;
  }

  if (depth === 0 || Date.now() > deadlineMs) {
    if (enableQ && Date.now() <= deadlineMs) {
      return quiescenceCustom(state, alpha, beta, deadlineMs, 2);
    }
    const cp = evaluateCustomPositionWhiteCp(state);
    return state.turn === 'w' ? cp : -cp;
  }

  const moves = getCustomLegalMoves(state);
  if (moves.length === 0) return 0;

  moves.sort((a, b) => scoreMoveOrder(b) - scoreMoveOrder(a));

  let best = -Infinity;
  let a = alpha;
  const maxBranch = moves.length > 48 && depth >= 2 ? 36 : moves.length;

  for (let i = 0; i < maxBranch; i++) {
    const applied = applyCustomMove(state, moves[i].from, moves[i].to, moves[i].promotion);
    if (!applied) continue;
    const val = -negamaxCustom(applied.nextState, depth - 1, -beta, -a, deadlineMs, enableQ);
    if (val > best) best = val;
    if (val > a) a = val;
    if (a >= beta) break;
    if (Date.now() > deadlineMs) break;
  }

  return best;
}

export function chooseCustomAiMove(
  state: CustomGameState,
  difficulty: AiDifficulty,
  budgetMs = 350,
): { move: CustomMove; evalCpWhite: number } | null {
  const moves = getCustomLegalMoves(state);
  if (moves.length === 0) return null;

  moves.sort((a, b) => scoreMoveOrder(b) - scoreMoveOrder(a));

  if (difficulty === 'Beginner') {
    const pool = moves.slice(0, Math.min(6, moves.length));
    const pick = pool[Math.floor(Math.random() * pool.length)];
    const applied = applyCustomMove(state, pick.from, pick.to, pick.promotion);
    return {
      move: pick,
      evalCpWhite: applied ? evaluateCustomPositionWhiteCp(applied.nextState) : 0,
    };
  }

  const depth = difficulty === 'Easy' ? 1 : difficulty === 'Medium' ? 2 : 3;
  const enableQ = difficulty !== 'Easy';
  const deadlineMs = Date.now() + Math.max(150, Math.min(1100, budgetMs));

  let bestMove = moves[0];
  let bestScore = -Infinity;

  for (const move of moves) {
    const applied = applyCustomMove(state, move.from, move.to, move.promotion);
    if (!applied) continue;
    let score = -negamaxCustom(applied.nextState, depth - 1, -Infinity, Infinity, deadlineMs, enableQ);
    if (difficulty === 'Easy') {
      score += Math.random() * 80 - 40;
    }
    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
    if (Date.now() > deadlineMs) break;
  }

  const evalCpWhite = state.turn === 'w' ? bestScore : -bestScore;
  return {
    move: bestMove,
    evalCpWhite: Math.max(-9999, Math.min(9999, Math.round(evalCpWhite))),
  };
}

export function customStateToFen(state: CustomGameState): string {
  const rows: string[] = [];
  for (let r = 0; r < 8; r++) {
    let rowStr = '';
    let empty = 0;
    for (let c = 0; c < 8; c++) {
      const p = state.board[r][c];
      if (!p) {
        empty++;
      } else {
        if (empty > 0) {
          rowStr += String(empty);
          empty = 0;
        }
        rowStr += p.color === 'w' ? p.type.toUpperCase() : p.type;
      }
    }
    if (empty > 0) rowStr += String(empty);
    rows.push(rowStr);
  }
  return `${rows.join('/')} ${state.turn} - ${state.enPassantTarget ?? '-'} ${state.halfMoveClock} ${state.fullMoveNumber}`;
}

export function customGameToPgn(state: CustomGameState): string {
  const startFen = state.initialFen || customStateToFen(state);
  const moves = state.history
    .map((m, idx) => (idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}. ${m.san}` : m.san))
    .join(' ');
  const resultTag = state.result && state.result !== '*' ? state.result : '*';
  return `[Event "IND Chess Custom Match"]\n[SetUp "1"]\n[FEN "${startFen}"]\n[Result "${resultTag}"]\n\n${moves}${moves && resultTag !== '*' ? ` ${resultTag}` : resultTag !== '*' ? resultTag : ''}`;
}
