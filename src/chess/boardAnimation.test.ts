import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import {
  buildDustBurstParticles,
  buildPieceFlightKeyframes,
  computeHintArrowGeometry,
  computeMoveDeltaSquares,
  detectCapturedPieceForMove,
  getCastlingRookCompanionMove,
  snapshotBoardFromFen,
  squareToVisualCoords,
} from './boardAnimation';

test('squareToVisualCoords and computeMoveDeltaSquares account for white and black orientation', () => {
  assert.deepEqual(squareToVisualCoords('e2', 'white'), { col: 4, row: 6 });
  assert.deepEqual(squareToVisualCoords('e4', 'white'), { col: 4, row: 4 });
  assert.deepEqual(computeMoveDeltaSquares('e2', 'e4', 'white'), {
    dxSquares: 0,
    dySquares: 2,
    manhattan: 2,
  });

  // In black orientation e2 -> e4 moves down (+2 rows from black perspective, so start row - end row = -2)
  assert.deepEqual(computeMoveDeltaSquares('e2', 'e4', 'black'), {
    dxSquares: 0,
    dySquares: -2,
    manhattan: 2,
  });
});

test('detectCapturedPieceForMove detects normal captures and en passant captures', () => {
  const before = new Chess('rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2');
  const prevSnap = snapshotBoardFromFen(before.fen());
  before.move({ from: 'e4', to: 'd5' });
  const nextSnap = snapshotBoardFromFen(before.fen());

  const cap = detectCapturedPieceForMove(prevSnap, nextSnap, 'e4', 'd5');
  assert.ok(cap);
  assert.equal(cap.square, 'd5');
  assert.equal(cap.piece.type, 'p');
  assert.equal(cap.piece.color, 'b');

  // En passant capture
  const epBefore = new Chess('rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3');
  const epPrev = snapshotBoardFromFen(epBefore.fen());
  epBefore.move({ from: 'e5', to: 'd6' });
  const epNext = snapshotBoardFromFen(epBefore.fen());

  const epCap = detectCapturedPieceForMove(epPrev, epNext, 'e5', 'd6');
  assert.ok(epCap);
  assert.equal(epCap.square, 'd5');
  assert.equal(epCap.piece.type, 'p');
  assert.equal(epCap.piece.color, 'b');
});

test('buildPieceFlightKeyframes builds smooth slide and knight/jump arc keyframes within 250-400ms', () => {
  const slidePawn = buildPieceFlightKeyframes({
    dxSquares: 0,
    dySquares: 2,
    style: 'slide',
    pieceType: 'p',
  });
  assert.equal(slidePawn.keyframes.length, 2);
  assert.ok(slidePawn.durationMs >= 250 && slidePawn.durationMs <= 400);

  const slideKnight = buildPieceFlightKeyframes({
    dxSquares: 1,
    dySquares: 2,
    style: 'slide',
    pieceType: 'n',
  });
  assert.equal(slideKnight.keyframes.length, 3);
  assert.ok(slideKnight.durationMs >= 250 && slideKnight.durationMs <= 400);

  const jumpQueen = buildPieceFlightKeyframes({
    dxSquares: 3,
    dySquares: 3,
    style: 'jump',
    pieceType: 'q',
  });
  assert.equal(jumpQueen.keyframes.length, 3);
  assert.ok(jumpQueen.durationMs >= 250 && jumpQueen.durationMs <= 400);
});

test('buildDustBurstParticles returns non-empty radial particle specs', () => {
  const particles = buildDustBurstParticles(8);
  assert.equal(particles.length, 8);
  assert.ok(particles.some((p) => p.dxPx !== 0 || p.dyPx !== 0));
});

test('computeHintArrowGeometry calculates directional coordinates for white and black orientations', () => {
  const whiteArrow = computeHintArrowGeometry('e2', 'e4', 'white');
  assert.ok(whiteArrow);
  assert.equal(whiteArrow.x1, 450);
  assert.equal(whiteArrow.tipX, 450);
  assert.ok(whiteArrow.y1 > whiteArrow.tipY); // Points upward on white board

  const blackArrow = computeHintArrowGeometry('e2', 'e4', 'black');
  assert.ok(blackArrow);
  assert.equal(blackArrow.x1, 350);
  assert.equal(blackArrow.tipX, 350);
  assert.ok(blackArrow.y1 < blackArrow.tipY); // Points downward on black board

  assert.equal(computeHintArrowGeometry('e2', 'e2', 'white'), null);
  assert.equal(computeHintArrowGeometry('z9', 'e4', 'white'), null);
});

test('getCastlingRookCompanionMove returns companion rook move for all four castling directions', () => {
  assert.deepEqual(getCastlingRookCompanionMove('e1', 'g1', 'k'), { from: 'h1', to: 'f1' });
  assert.deepEqual(getCastlingRookCompanionMove('e1', 'c1', 'k'), { from: 'a1', to: 'd1' });
  assert.deepEqual(getCastlingRookCompanionMove('e8', 'g8', 'k'), { from: 'h8', to: 'f8' });
  assert.deepEqual(getCastlingRookCompanionMove('e8', 'c8', 'k'), { from: 'a8', to: 'd8' });
  assert.equal(getCastlingRookCompanionMove('e1', 'e2', 'k'), null);
  assert.equal(getCastlingRookCompanionMove('e1', 'g1', 'q'), null);
});

