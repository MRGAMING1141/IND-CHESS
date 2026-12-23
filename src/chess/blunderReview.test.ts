import assert from 'node:assert/strict';
import test from 'node:test';
import { findFirstBlunderIndex, getNextCriticalMoveIndex } from './blunderReview.ts';

test('findFirstBlunderIndex prioritizes blunder, then mistake, then inaccuracy', () => {
  const moves = [
    { plyIndex: 0, quality: 'best' as const },
    { plyIndex: 1, quality: 'inaccuracy' as const },
    { plyIndex: 2, quality: 'mistake' as const },
    { plyIndex: 3, quality: 'blunder' as const },
    { plyIndex: 4, quality: 'blunder' as const },
  ];

  assert.equal(findFirstBlunderIndex(moves), 3);
  assert.equal(findFirstBlunderIndex(moves, { playerColor: 'w' }), 4);
  assert.equal(getNextCriticalMoveIndex(moves, 1), 2);
  assert.equal(getNextCriticalMoveIndex(moves, 4), 1);
  assert.equal(findFirstBlunderIndex([{ plyIndex: 0, quality: 'best' as const }]), null);
});
