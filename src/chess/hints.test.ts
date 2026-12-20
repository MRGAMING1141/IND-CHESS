import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  attemptUseHint,
  computeDailyHintsStatus,
  HINT_COST_GEMS,
  MAX_DAILY_HINTS,
} from './hints';

test('hints cost exactly 25 gems and daily limit is 3 hints', () => {
  assert.equal(HINT_COST_GEMS, 25);
  assert.equal(MAX_DAILY_HINTS, 3);
});

test('fresh day provides 3 hints remaining', () => {
  const status = computeDailyHintsStatus('', 0, Date.parse('2026-12-17T10:00:00Z'));
  assert.equal(status.dateUtc, '2026-12-17');
  assert.equal(status.hintsUsedToday, 0);
  assert.equal(status.hintsRemainingToday, 3);
  assert.equal(status.canUseHint, true);
  assert.equal(status.costGems, 25);
});

test('attemptUseHint blocks when user has fewer than 25 gems', () => {
  const res = attemptUseHint(24, '2026-12-17', 0, Date.parse('2026-12-17T10:00:00Z'));
  assert.equal(res.success, false);
  assert.equal(res.error, 'INSUFFICIENT_GEMS');
  assert.match(res.errorMessage || '', /need 1 more Gems/);
  assert.equal(res.hintsRemaining, 3);
});

test('attemptUseHint succeeds, deducts 25 gems, and increments daily usage', () => {
  const res = attemptUseHint(35, '2026-12-17', 0, Date.parse('2026-12-17T10:00:00Z'));
  assert.equal(res.success, true);
  assert.equal(res.nextGems, 10);
  assert.equal(res.nextUsedToday, 1);
  assert.equal(res.hintsRemaining, 2);
  assert.equal(res.nextDateUtc, '2026-12-17');
});

test('attemptUseHint allows 3 hints maximum per day and blocks the 4th attempt', () => {
  const now = Date.parse('2026-12-17T12:00:00Z');
  const h1 = attemptUseHint(100, '2026-12-17', 0, now);
  assert.equal(h1.success, true);
  assert.equal(h1.nextGems, 75);
  assert.equal(h1.hintsRemaining, 2);

  const h2 = attemptUseHint(h1.nextGems!, '2026-12-17', h1.nextUsedToday!, now);
  assert.equal(h2.success, true);
  assert.equal(h2.nextGems, 50);
  assert.equal(h2.hintsRemaining, 1);

  const h3 = attemptUseHint(h2.nextGems!, '2026-12-17', h2.nextUsedToday!, now);
  assert.equal(h3.success, true);
  assert.equal(h3.nextGems, 25);
  assert.equal(h3.hintsRemaining, 0);

  const h4 = attemptUseHint(h3.nextGems!, '2026-12-17', h3.nextUsedToday!, now);
  assert.equal(h4.success, false);
  assert.equal(h4.error, 'DAILY_LIMIT_REACHED');
  assert.match(h4.errorMessage || '', /Daily hint limit reached/);
});

test('quota resets to 3 on the next UTC calendar day', () => {
  const day1 = Date.parse('2026-12-17T23:55:00Z');
  const day2 = Date.parse('2026-12-18T00:05:00Z');

  const statusDay1 = computeDailyHintsStatus('2026-12-17', 3, day1);
  assert.equal(statusDay1.canUseHint, false);
  assert.equal(statusDay1.hintsRemainingToday, 0);

  const statusDay2 = computeDailyHintsStatus('2026-12-17', 3, day2);
  assert.equal(statusDay2.dateUtc, '2026-12-18');
  assert.equal(statusDay2.hintsUsedToday, 0);
  assert.equal(statusDay2.hintsRemainingToday, 3);
  assert.equal(statusDay2.canUseHint, true);

  const resDay2 = attemptUseHint(60, '2026-12-17', 3, day2);
  assert.equal(resDay2.success, true);
  assert.equal(resDay2.nextGems, 35);
  assert.equal(resDay2.nextUsedToday, 1);
  assert.equal(resDay2.hintsRemaining, 2);
});
