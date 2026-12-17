import { Chess, type PieceSymbol } from 'chess.js';
import type { PieceColor } from './types';

export interface CustomBoardPiece {
  type: PieceSymbol;
  color: PieceColor;
}

export type CustomBoardMatrix = (CustomBoardPiece | null)[][];

export interface HardPositionPreset {
  id: string;
  title: string;
  category: 'Endgame' | 'Tactics' | 'Classic Study';
  description: string;
  fen: string;
  turn: 'w' | 'b';
}

export const HARD_POSITION_PRESETS: HardPositionPreset[] = [
  {
    id: 'lucena',
    title: 'Lucena Position (Building a Bridge)',
    category: 'Endgame',
    description: 'The fundamental winning Rook & Pawn endgame technique. White builds a bridge with Rf4 to promote the pawn.',
    fen: '1K1R4/4P3/8/8/5r2/8/8/4k3 w - - 0 1',
    turn: 'w',
  },
  {
    id: 'philidor',
    title: 'Philidor Defense (3rd Rank Barrier)',
    category: 'Endgame',
    description: 'The essential drawing defense in Rook & Pawn endgames. Black keeps the rook on the 6th rank until the pawn advances.',
    fen: '4k3/R7/8/4P3/8/8/6r1/4K3 b - - 0 1',
    turn: 'b',
  },
  {
    id: 'smothered_mate',
    title: 'Smothered Mate Combination',
    category: 'Tactics',
    description: 'A classic tactical pattern where the king is trapped behind its own pieces and executed by a knight.',
    fen: 'r5rk/5Npp/8/8/8/8/1Q4PP/6K1 w - - 0 1',
    turn: 'w',
  },
  {
    id: 'greek_gift',
    title: 'Greek Gift Sacrifice (Bxh7+)',
    category: 'Tactics',
    description: 'Instructive bishop sacrifice breaking open the kingside castled defenses.',
    fen: 'r1bq1rk1/ppp2ppp/2n1pn2/3p4/2PP4/2NBPN2/PP3PPP/R1BQK2R w KQ - 0 8',
    turn: 'w',
  },
  {
    id: 'reti_study',
    title: 'Réti Endgame Study (Dual Threat)',
    category: 'Classic Study',
    description: 'Famous 1921 study: White king maneuvers diagonally to simultaneously threaten catching the black pawn and supporting its own c-pawn.',
    fen: '7K/8/2P5/8/8/8/1p6/k7 w - - 0 1',
    turn: 'w',
  },
  {
    id: 'queen_vs_pawn7th',
    title: 'Queen vs Pawn on 7th Rank',
    category: 'Endgame',
    description: 'Tense theoretical endgame where the queen must check the king onto the pawn square to gain tempos for its own king.',
    fen: '8/8/8/8/8/2k5/4p3/1K1Q4 b - - 0 1',
    turn: 'b',
  },
  {
    id: 'opera_box',
    title: "Morphy's Opera House Mate",
    category: 'Tactics',
    description: 'Paul Morphy finishes with a queen sacrifice leading to Rd8# back-rank checkmate.',
    fen: '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 1',
    turn: 'w',
  },
];

/**
 * Creates an empty 8x8 board matrix.
 */
export function createEmptyBoard(): CustomBoardMatrix {
  return Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => null));
}

/**
 * Creates the standard 8x8 starting chess board matrix.
 */
export function createStartingBoard(): CustomBoardMatrix {
  return fenToBoard('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1').board;
}

/**
 * Converts an 8x8 custom board matrix and active turn into a standard FEN string.
 */
export function boardToFen(board: CustomBoardMatrix, turn: 'w' | 'b' = 'w'): string {
  const rows: string[] = [];

  for (let r = 0; r < 8; r++) {
    let rowStr = '';
    let emptyCount = 0;

    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece) {
        emptyCount++;
      } else {
        if (emptyCount > 0) {
          rowStr += String(emptyCount);
          emptyCount = 0;
        }
        const symbol = piece.type.toLowerCase();
        rowStr += piece.color === 'w' ? symbol.toUpperCase() : symbol;
      }
    }

    if (emptyCount > 0) {
      rowStr += String(emptyCount);
    }
    rows.push(rowStr);
  }

  // Deduce basic castling rights if kings and rooks are still on original squares
  let castling = '';
  const whiteKing = board[7][4];
  if (whiteKing && whiteKing.type === 'k' && whiteKing.color === 'w') {
    const rookH1 = board[7][7];
    if (rookH1 && rookH1.type === 'r' && rookH1.color === 'w') castling += 'K';
    const rookA1 = board[7][0];
    if (rookA1 && rookA1.type === 'r' && rookA1.color === 'w') castling += 'Q';
  }

  const blackKing = board[0][4];
  if (blackKing && blackKing.type === 'k' && blackKing.color === 'b') {
    const rookH8 = board[0][7];
    if (rookH8 && rookH8.type === 'r' && rookH8.color === 'b') castling += 'k';
    const rookA8 = board[0][0];
    if (rookA8 && rookA8.type === 'r' && rookA8.color === 'b') castling += 'q';
  }

  if (!castling) castling = '-';

  return `${rows.join('/')} ${turn} ${castling} - 0 1`;
}

/**
 * Converts a standard FEN string into an 8x8 custom board matrix and active turn.
 */
export function fenToBoard(fen: string): { board: CustomBoardMatrix; turn: 'w' | 'b' } {
  const parts = fen.trim().split(/\s+/);
  const placement = parts[0] || '';
  const turn = (parts[1] === 'b' ? 'b' : 'w') as 'w' | 'b';

  const board: CustomBoardMatrix = createEmptyBoard();
  const rows = placement.split('/');

  for (let r = 0; r < Math.min(8, rows.length); r++) {
    const row = rows[r];
    let col = 0;

    for (let i = 0; i < row.length && col < 8; i++) {
      const char = row[i];
      const num = parseInt(char, 10);

      if (!isNaN(num)) {
        col += num;
      } else {
        const isWhite = char === char.toUpperCase();
        const symbol = char.toLowerCase() as PieceSymbol;
        board[r][col] = {
          type: symbol,
          color: isWhite ? 'w' : 'b',
        };
        col++;
      }
    }
  }

  return { board, turn };
}

/**
 * Validates a custom board position for chess.js legality.
 */
export function validateCustomPosition(fen: string): { valid: boolean; error?: string } {
  const parts = fen.trim().split(/\s+/);
  if (parts.length === 0) return { valid: false, error: 'Empty FEN provided.' };

  const placement = parts[0];

  // Count kings
  let whiteKings = 0;
  let blackKings = 0;

  for (const char of placement) {
    if (char === 'K') whiteKings++;
    if (char === 'k') blackKings++;
  }

  if (whiteKings === 0) {
    return { valid: false, error: 'White King is missing. Place a White King on the board.' };
  }
  if (blackKings === 0) {
    return { valid: false, error: 'Black King is missing. Place a Black King on the board.' };
  }
  if (whiteKings > 1) {
    return { valid: false, error: 'Standard chess allows only 1 White King.' };
  }
  if (blackKings > 1) {
    return { valid: false, error: 'Standard chess allows only 1 Black King.' };
  }

  // Check that pawns are not on 1st or 8th rank
  const rows = placement.split('/');
  if (rows.length !== 8) {
    return { valid: false, error: 'Board must have exactly 8 ranks.' };
  }

  if (rows[0].includes('P') || rows[0].includes('p')) {
    return { valid: false, error: 'Pawns cannot be placed on the 8th rank.' };
  }
  if (rows[7].includes('P') || rows[7].includes('p')) {
    return { valid: false, error: 'Pawns cannot be placed on the 1st rank.' };
  }

  // Validate with chess.js parser
  try {
    const test = new Chess();
    test.load(fen);
    return { valid: true };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Invalid chess position.',
    };
  }
}
