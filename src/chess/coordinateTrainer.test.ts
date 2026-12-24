import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALL_SQUARES,
  computeCoordinateAccuracy,
  formatCoordTimer,
  getDisplayBoardSquares,
  isLightSquare,
  pickRandomTargetSquare,
  updateBestCoordinateScore,
} from './coordinateTrainer.ts';

test('ALL_SQUARES has 64 unique algebraic coordinates and correct square colors', () => {
  assert.equal(ALL_SQUARES.length, 64);
  assert.equal(new Set(ALL_SQUARES).size, 64);
  assert.equal(isLightSquare('a1'), false);
  assert.equal(isLightSquare('h1'), true);
  assert.equal(isLightSquare('e4'), true);
  assert.equal(isLightSquare('d4'), false);
});

test('pickRandomTargetSquare avoids immediate repeat and display orientation flips cleanly', () => {
  const sq = pickRandomTargetSquare('a1', () => 0);
  assert.notEqual(sq, 'a1');

  const whiteGrid = getDisplayBoardSquares('white');
  assert.equal(whiteGrid[0], 'a8');
  assert.equal(whiteGrid[63], 'h1');

  const blackGrid = getDisplayBoardSquares('black');
  assert.equal(blackGrid[0], 'h1');
  assert.equal(blackGrid[63], 'a8');
});

test('accuracy, timer formatting, and best score updates work properly', () => {
  assert.equal(computeCoordinateAccuracy(0, 0), 0);
  assert.equal(computeCoordinateAccuracy(9, 1), 90);
  assert.equal(formatCoordTimer(65), '1:05');
  assert.deepEqual(
    updateBestCoordinateScore({ white: 14, black: 9 }, 'white', 12),
    { white: 14, black: 9 },
  );
  assert.deepEqual(
    updateBestCoordinateScore({ white: 14, black: 9 }, 'black', 18),
    { white: 14, black: 18 },
  );
});
