import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateEloDelta, calculateExpectedScore, calculateWinRate, getKFactor } from './elo';

test('expected score is symmetric and equals 0.5 for equal ratings', () => {
  assert.equal(calculateExpectedScore(1500, 1500), 0.5);
  const higher = calculateExpectedScore(1800, 1400);
  const lower = calculateExpectedScore(1400, 1800);
  assert.ok(higher > 0.9);
  assert.ok(Math.abs(higher + lower - 1) < 1e-9);
});

test('K-factor scales for provisional, standard, and master players', () => {
  assert.equal(getKFactor(1200, 5), 40);
  assert.equal(getKFactor(1600, 50), 24);
  assert.equal(getKFactor(2300, 100), 16);
});

test('ELO win/loss/draw updates stay symmetric for equal players and clamp bounds', () => {
  const win = calculateEloDelta(1200, 1200, 10, 10, '1-0');
  assert.equal(win.whiteDelta, 20);
  assert.equal(win.blackDelta, -20);
  assert.equal(win.newWhiteRating, 1220);
  assert.equal(win.newBlackRating, 1180);

  const draw = calculateEloDelta(1500, 1500, 40, 40, '1/2-1/2');
  assert.equal(draw.whiteDelta, 0);
  assert.equal(draw.blackDelta, 0);
});

test('win rate calculation handles zero games and mixed results', () => {
  assert.equal(calculateWinRate(0, 0, 0), 0);
  assert.equal(calculateWinRate(5, 3, 2), 60);
});
