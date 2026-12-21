import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isOwnPiecePremoveCandidate,
  isPotentialPremoveMove,
  resolvePremovePromotion,
  squareToBoardCenterPct,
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

test('isPotentialPremoveMove allows conditional shapes and rejects impossible geometry', () => {
  const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
  // Pawn forward / double push / diagonal recapture
  assert.equal(isPotentialPremoveMove(fen, 'e4', 'e5', 'w'), true);
  assert.equal(isPotentialPremoveMove(fen, 'd2', 'd4', 'w'), true);
  assert.equal(isPotentialPremoveMove(fen, 'e4', 'd5', 'w'), true);
  assert.equal(isPotentialPremoveMove(fen, 'e4', 'f6', 'w'), false);
  // Knight & sliding pieces (even through occupied squares for recaptures!)
  assert.equal(isPotentialPremoveMove(fen, 'g1', 'f3', 'w'), true);
  assert.equal(isPotentialPremoveMove(fen, 'g1', 'g3', 'w'), false);
  assert.equal(isPotentialPremoveMove(fen, 'f1', 'c4', 'w'), true);
  assert.equal(isPotentialPremoveMove(fen, 'a1', 'a5', 'w'), true);
  assert.equal(isPotentialPremoveMove(fen, 'a1', 'b2', 'w'), false);
  // King castling destination
  assert.equal(isPotentialPremoveMove(fen, 'e1', 'g1', 'w'), true);
  assert.equal(isPotentialPremoveMove(fen, 'e1', 'c1', 'w'), true);
  assert.equal(isPotentialPremoveMove(fen, 'e1', 'e3', 'w'), false);
  // Cannot premove opponent's piece or stay on same square
  assert.equal(isPotentialPremoveMove(fen, 'e7', 'e5', 'w'), false);
  assert.equal(isPotentialPremoveMove(fen, 'e4', 'e4', 'w'), false);
});

test('squareToBoardCenterPct maps white and black orientations accurately', () => {
  assert.deepEqual(squareToBoardCenterPct('a8', 'white'), { x: 6.25, y: 6.25 });
  assert.deepEqual(squareToBoardCenterPct('h1', 'white'), { x: 93.75, y: 93.75 });
  assert.deepEqual(squareToBoardCenterPct('a8', 'black'), { x: 93.75, y: 93.75 });
  assert.deepEqual(squareToBoardCenterPct('h1', 'black'), { x: 6.25, y: 6.25 });
  assert.equal(squareToBoardCenterPct('z9', 'white'), null);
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
