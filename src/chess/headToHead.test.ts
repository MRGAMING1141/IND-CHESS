import assert from 'node:assert/strict';
import test from 'node:test';
import { computeHeadToHeadStats } from './headToHead.ts';

test('computeHeadToHeadStats calculates W/L/D, scorePct, and last outcome between two UIDs', () => {
  const games = [
    { whiteUid: 'me', blackUid: 'opp', result: '1-0', playedAt: 100 },
    { whiteUid: 'opp', blackUid: 'me', result: '1-0', playedAt: 200 },
    { whiteUid: 'me', blackUid: 'opp', result: '1/2-1/2', playedAt: 300 },
    { whiteUid: 'opp', blackUid: 'me', result: '0-1', playedAt: 400 },
    { whiteUid: 'me', blackUid: 'someone-else', result: '1-0', playedAt: 500 },
  ];

  const stats = computeHeadToHeadStats(games, 'me', 'opp');
  assert.deepEqual(stats, {
    games: 4,
    wins: 2,
    losses: 1,
    draws: 1,
    scorePct: 63,
    lastOutcome: 'win',
  });
});

test('computeHeadToHeadStats returns zeroes for empty or self matchup', () => {
  assert.equal(computeHeadToHeadStats([], 'me', 'me').games, 0);
  assert.equal(computeHeadToHeadStats([], 'me', 'opp').lastOutcome, null);
});
