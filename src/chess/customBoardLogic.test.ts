import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createEmptyBoard,
  createStartingBoard,
  boardToFen,
  fenToBoard,
  validateCustomPosition,
  HARD_POSITION_PRESETS,
} from './customBoardLogic';

describe('Custom Board Logic & Position Editor', () => {
  it('creates an empty 8x8 board and serializes to all-empty FEN', () => {
    const board = createEmptyBoard();
    assert.equal(board.length, 8);
    assert.equal(board[0].length, 8);
    assert.equal(board[0][0], null);

    const fen = boardToFen(board, 'w');
    assert.ok(fen.startsWith('8/8/8/8/8/8/8/8 w - - 0 1'));
  });

  it('creates standard starting board and round-trips to standard FEN', () => {
    const board = createStartingBoard();
    const fen = boardToFen(board, 'w');
    assert.ok(fen.startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'));

    const parsed = fenToBoard(fen);
    assert.equal(parsed.turn, 'w');
    assert.deepEqual(parsed.board[7][4], { type: 'k', color: 'w' });
    assert.deepEqual(parsed.board[0][4], { type: 'k', color: 'b' });
  });

  it('validates custom positions correctly: missing kings and pawns on 1st/8th rank', () => {
    // Missing white king
    const noWhiteKing = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQ1BNR w KQkq - 0 1';
    const res1 = validateCustomPosition(noWhiteKing);
    assert.equal(res1.valid, false);
    assert.ok(res1.error?.includes('White King is missing'));

    // Missing black king
    const noBlackKing = 'rnbq1bnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const res2 = validateCustomPosition(noBlackKing);
    assert.equal(res2.valid, false);
    assert.ok(res2.error?.includes('Black King is missing'));

    // Pawn on 8th rank
    const pawnOn8th = 'rnbqkbnP/pppppppp/8/8/8/8/PPPPPPP1/RNBQKBNR w KQkq - 0 1';
    const res3 = validateCustomPosition(pawnOn8th);
    assert.equal(res3.valid, false);
    assert.ok(res3.error?.includes('8th rank'));

    // Valid standard position
    const valid = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const res4 = validateCustomPosition(valid);
    assert.equal(res4.valid, true);
  });

  it('all HARD_POSITION_PRESETS have valid, playable FENs in chess.js', () => {
    assert.ok(HARD_POSITION_PRESETS.length >= 6);
    for (const preset of HARD_POSITION_PRESETS) {
      const parsed = fenToBoard(preset.fen);
      assert.ok(parsed.board.length === 8);
      const validation = validateCustomPosition(preset.fen);
      assert.equal(
        validation.valid,
        true,
        `Preset ${preset.id} (${preset.title}) failed validation: ${validation.error}`,
      );
    }
  });
});
