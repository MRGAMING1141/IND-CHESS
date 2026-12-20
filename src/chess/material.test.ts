import test from 'node:test';
import assert from 'node:assert/strict';
import { computeCapturedMaterial, groupCapturedPieces } from './material';

test('starting position has zero captures and equal material', () => {
  const res = computeCapturedMaterial('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  assert.deepEqual(res.whiteCaptured, []);
  assert.deepEqual(res.blackCaptured, []);
  assert.equal(res.whiteMaterialPoints, 39);
  assert.equal(res.blackMaterialPoints, 39);
  assert.equal(res.whiteAdvantage, 0);
  assert.equal(res.whiteLead, 0);
  assert.equal(res.blackLead, 0);
});

test('tracks captures sorted Q -> R -> B -> N -> P and material advantage', () => {
  // White captured Black queen, rook, pawn; Black captured White knight, bishop
  const fen = '1nb1kbnr/1ppppppp/8/8/8/8/PPPPPPPP/RN1QKB1R w KQkq - 0 1';
  const res = computeCapturedMaterial(fen);
  assert.deepEqual(res.whiteCaptured, ['q', 'r', 'p']);
  assert.deepEqual(res.blackCaptured, ['b', 'n']);
  // White missing N+B (6), Black missing Q+R+P (15) => White +9
  assert.equal(res.whiteAdvantage, 9);
  assert.equal(res.whiteLead, 9);
  assert.equal(res.blackLead, 0);
});

test('handles promotions without negative capture counts', () => {
  // White has two queens and 7 pawns; Black has full starting army
  const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPP1/RNBQQKBNR w KQkq - 0 1';
  const res = computeCapturedMaterial(fen);
  assert.equal(res.whiteAdvantage, 8); // +9 queen -1 pawn
  assert.deepEqual(res.blackCaptured, ['p']);
  assert.deepEqual(res.whiteCaptured, []);
});

test('groupCapturedPieces summarizes duplicate pieces in display order', () => {
  const grouped = groupCapturedPieces(['p', 'r', 'p', 'p', 'n']);
  assert.deepEqual(grouped, [
    { piece: 'r', count: 1 },
    { piece: 'n', count: 1 },
    { piece: 'p', count: 3 },
  ]);
});
