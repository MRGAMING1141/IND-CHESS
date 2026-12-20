import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isOwnPiecePremoveCandidate,
  resolvePremovePromotion,
  tryValidatePremoveExecution,
} from './premoves';

test('isOwnPiecePremoveCandidate checks piece ownership in FEN', () => {
  const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
  assert.equal(isOwnPiecePremoveCandidate(fen, 'g1', 'w'), true);
  assert.equal(isOwnPiecePremoveCandidate(fen, 'e4', 'w'), true);
  assert.equal(isOwnPiecePremoveCandidate(fen, 'e7', 'w'), false);
  assert.equal(isOwnPiecePremoveCandidate(fen, 'e5', 'w'), false);
  assert.equal(isOwnPiecePremoveCandidate(fen, 'd7', 'b'), true);
});

test('tryValidatePremoveExecution executes legal premoves and rejects stale/illegal ones', () => {
  const whiteTurnFen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
  assert.deepEqual(
    tryValidatePremoveExecution(whiteTurnFen, { from: 'g1', to: 'f3' }, 'w'),
    { from: 'g1', to: 'f3' },
  );
  // Opponent moved onto f3 or pawn isn't allowed there
  assert.equal(tryValidatePremoveExecution(whiteTurnFen, { from: 'g1', to: 'g3' }, 'w'), null);
  // Wrong turn
  assert.equal(tryValidatePremoveExecution(whiteTurnFen, { from: 'b8', to: 'c6' }, 'b'), null);
  // Same square
  assert.equal(tryValidatePremoveExecution(whiteTurnFen, { from: 'g1', to: 'g1' }, 'w'), null);
});

test('resolvePremovePromotion defaults pawn reaching back rank to queen', () => {
  const promoFen = '8/4P3/8/8/8/8/6k1/4K3 w - - 0 1';
  assert.equal(resolvePremovePromotion(promoFen, 'e7', 'e8', 'w'), 'q');
  assert.deepEqual(
    tryValidatePremoveExecution(promoFen, { from: 'e7', to: 'e8' }, 'w'),
    { from: 'e7', to: 'e8', promotion: 'q' },
  );
});
