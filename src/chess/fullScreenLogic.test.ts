import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCapturedPieces,
  buildNotationMovePairs,
  canUndoOfflineMove,
  canRedoOfflineMove,
  formatClockTime,
} from './fullScreenLogic';

describe('FullScreen Pass & Play pure logic', () => {
  it('correctly reports 0 captures for the initial starting FEN', () => {
    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const summary = computeCapturedPieces(startFen);
    assert.deepEqual(summary.whiteCaptures, []);
    assert.deepEqual(summary.blackCaptures, []);
    assert.equal(summary.materialScore, 0);
  });

  it('correctly tracks captured pieces and material score when pieces are missing', () => {
    // White is missing 1 pawn (P) and 1 queen (Q); Black is missing 1 pawn (p) and 1 knight (n)
    // White material: 7*1 + 2*3 + 2*3 + 2*5 + 0 = 7 + 6 + 6 + 10 = 29
    // Black material: 7*1 + 1*3 + 2*3 + 2*5 + 9 = 7 + 3 + 6 + 10 + 9 = 35
    // Material score (White - Black) = 29 - 35 = -6
    const fen = 'r1bqkbnr/pppp1ppp/8/8/8/8/PPPP1PPP/RNB1KBNR w KQkq - 0 5';
    const summary = computeCapturedPieces(fen);

    assert.ok(summary.whiteCaptures.includes('p'));
    assert.ok(summary.whiteCaptures.includes('n'));
    assert.ok(summary.blackCaptures.includes('P'));
    assert.ok(summary.blackCaptures.includes('Q'));
    assert.equal(summary.materialScore, -6);
  });

  it('builds notation move pairs correctly', () => {
    const sans = ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'];
    const pairs = buildNotationMovePairs(sans);
    assert.equal(pairs.length, 3);
    assert.deepEqual(pairs[0], { num: 1, white: 'e4', black: 'e5' });
    assert.deepEqual(pairs[1], { num: 2, white: 'Nf3', black: 'Nc6' });
    assert.deepEqual(pairs[2], { num: 3, white: 'Bb5', black: undefined });
  });

  it('evaluates undo and redo eligibility strictly', () => {
    assert.equal(canUndoOfflineMove(0, false), false);
    assert.equal(canUndoOfflineMove(1, false), true);
    assert.equal(canUndoOfflineMove(5, true), false);

    assert.equal(canRedoOfflineMove(0, false), false);
    assert.equal(canRedoOfflineMove(1, false), true);
    assert.equal(canRedoOfflineMove(3, true), false);
  });

  it('formats clock times correctly including under 20 seconds and unlimited', () => {
    assert.equal(formatClockTime(0, true), '∞');
    assert.equal(formatClockTime(600000, false), '10:00');
    assert.equal(formatClockTime(65000, false), '01:05');
    // Under 20s shows tenths
    assert.equal(formatClockTime(15400, false), '0:15.4');
    assert.equal(formatClockTime(0, false), '00:00');
  });
});
