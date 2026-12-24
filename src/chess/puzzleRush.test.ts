import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PUZZLE_RUSH_DURATION_SEC,
  PUZZLE_RUSH_MAX_STRIKES,
  formatRushClock,
  recordRushSolve,
  recordRushStrike,
  startPuzzleRush,
  tickPuzzleRush,
} from './puzzleRush.ts';

const SAMPLE = [
  { id: 'hard', rating: 1700 },
  { id: 'easy', rating: 850 },
  { id: 'mid', rating: 1200 },
  { id: 'expert', rating: 2000 },
];

test('startPuzzleRush orders puzzles ascending by rating', () => {
  const s = startPuzzleRush(SAMPLE);
  assert.equal(s.phase, 'active');
  assert.equal(s.secondsRemaining, PUZZLE_RUSH_DURATION_SEC);
  assert.deepEqual(s.queueIds, ['easy', 'mid', 'hard', 'expert']);
});

test('Puzzle Rush tracks score, streak, strikes, and ends cleanly on 3 strikes or timeout', () => {
  let s = startPuzzleRush(SAMPLE);
  s = recordRushSolve(s);
  s = recordRushSolve(s);
  assert.equal(s.score, 2);
  assert.equal(s.streak, 2);
  assert.equal(s.bestStreakInRun, 2);
  assert.equal(s.queueIndex, 2);

  s = recordRushStrike(s);
  assert.equal(s.strikes, 1);
  assert.equal(s.streak, 0);
  assert.equal(s.phase, 'active');

  const timedOut = tickPuzzleRush(s, 500);
  assert.equal(timedOut.phase, 'finished');
  assert.equal(timedOut.endReason, 'timeout');
  assert.equal(timedOut.secondsRemaining, 0);

  s = startPuzzleRush(SAMPLE);
  s = recordRushStrike(s);
  s = recordRushStrike(s);
  s = recordRushStrike(s);
  assert.equal(s.strikes, PUZZLE_RUSH_MAX_STRIKES);
  assert.equal(s.phase, 'finished');
  assert.equal(s.endReason, 'strikes');
});

test('formatRushClock formats mm:ss cleanly', () => {
  assert.equal(formatRushClock(180), '3:00');
  assert.equal(formatRushClock(300), '5:00');
  assert.equal(formatRushClock(65), '1:05');
  assert.equal(formatRushClock(-3), '0:00');
});

test('5-min mode uses 300s clock and Survival mode never times out', () => {
  const five = startPuzzleRush(SAMPLE, '5min');
  assert.equal(five.mode, '5min');
  assert.equal(five.secondsRemaining, 300);

  let survival = startPuzzleRush(SAMPLE, 'survival');
  assert.equal(survival.mode, 'survival');
  survival = tickPuzzleRush(survival, 999);
  assert.equal(survival.phase, 'active');
  assert.equal(survival.endReason, null);

  survival = recordRushStrike(survival);
  survival = recordRushStrike(survival);
  survival = recordRushStrike(survival);
  assert.equal(survival.phase, 'finished');
  assert.equal(survival.endReason, 'strikes');
});
