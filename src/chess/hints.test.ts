import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  attemptUseHint,
  computeDailyHintsStatus,
  HINT_COST_GEMS,
  MAX_DAILY_HINTS,
} from './hints';

test('hints cost exactly 10 gems and daily limit is 3 hints', () => {
  assert.equal(HINT_COST_GEMS, 10);
  assert.equal(MAX_DAILY_HINTS, 3);
});

test('fresh day provides 3 hints remaining', () => {
  const status = computeDailyHintsStatus('', 0, Date.parse('2026-12-17T10:00:00Z'));
  assert.equal(status.dateUtc, '2026-12-17');
  assert.equal(status.hintsUsedToday, 0);
  assert.equal(status.hintsRemainingToday, 3);
  assert.equal(status.canUseHint, true);
  assert.equal(status.costGems, 10);
});

test('attemptUseHint blocks when user has fewer than 10 gems', () => {
  const res = attemptUseHint(9, '2026-12-17', 0, Date.parse('2026-12-17T10:00:00Z'));
  assert.equal(res.success, false);
  assert.equal(res.error, 'INSUFFICIENT_GEMS');
  assert.match(res.errorMessage || '', /need 1 more Gems/);
  assert.equal(res.hintsRemaining, 3);
});

test('attemptUseHint succeeds, deducts 10 gems, and increments daily usage', () => {
  const res = attemptUseHint(35, '2026-12-17', 0, Date.parse('2026-12-17T10:00:00Z'));
  assert.equal(res.success, true);
  assert.equal(res.nextGems, 25);
  assert.equal(res.nextUsedToday, 1);
  assert.equal(res.hintsRemaining, 2);
  assert.equal(res.nextDateUtc, '2026-12-17');
});

test('attemptUseHint allows 3 hints maximum per day and blocks the 4th attempt', () => {
  const now = Date.parse('2026-12-17T12:00:00Z');
  // First hint
  const h1 = attemptUseHint(50, '2026-12-17', 0, now);
  assert.equal(h1.success, true);
  assert.equal(h1.nextGems, 40);
  assert.equal(h1.nextUsedToday, 1);
  assert.equal(h1.hintsRemaining, 2);

  // Second hint
  const h2 = attemptUseHint(h1.nextGems!, '2026-12-17', h1.nextUsedToday!, now);
  assert.equal(h2.success, true);
  assert.equal(h2.nextGems, 30);
  assert.equal(h2.nextUsedToday, 2);
  assert.equal(h2.hintsRemaining, 1);

  // Third hint
  const h3 = attemptUseHint(h2.nextGems!, '2026-12-17', h2.nextUsedToday!, now);
  assert.equal(h3.success, true);
  assert.equal(h3.nextGems, 20);
  assert.equal(h3.nextUsedToday, 3);
  assert.equal(h3.hintsRemaining, 0);

  // Fourth hint attempt in same day -> blocked by daily limit
  const h4 = attemptUseHint(h3.nextGems!, '2026-12-17', h3.nextUsedToday!, now);
  assert.equal(h4.success, false);
  assert.equal(h4.error, 'DAILY_LIMIT_REACHED');
  assert.match(h4.errorMessage || '', /Daily hint limit reached/);
});

test('quota resets to 3 on the next UTC calendar day', () => {
  const day1 = Date.parse('2026-12-17T23:55:00Z');
  const day2 = Date.parse('2026-12-18T00:05:00Z');

  // Exhaust day 1
  const statusDay1 = computeDailyHintsStatus('2026-12-17', 3, day1);
  assert.equal(statusDay1.canUseHint, false);
  assert.equal(statusDay1.hintsRemainingToday, 0);

  // Same stored date and count checked on day 2 -> resets to 3 remaining
  const statusDay2 = computeDailyHintsStatus('2026-12-17', 3, day2);
  assert.equal(statusDay2.dateUtc, '2026-12-18');
  assert.equal(statusDay2.hintsUsedToday, 0);
  assert.equal(statusDay2.hintsRemainingToday, 3);
  assert.equal(statusDay2.canUseHint, true);

  const resDay2 = attemptUseHint(25, '2026-12-17', 3, day2);
  assert.equal(resDay2.success, true);
  assert.equal(resDay2.nextGems, 15);
  assert.equal(resDay2.nextUsedToday, 1);
  assert.equal(resDay2.hintsRemaining, 2);
});
