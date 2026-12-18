import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CREATOR_MONTHLY_COINS,
  CREATOR_MONTHLY_GEMS,
  canClaimCreatorMonthlyStipend,
  getCurrentUtcMonthKey,
  getNextCreatorClaimDateText,
} from './creatorTick';

test('creator tick rewards match 40k coins and 3k gems per month', () => {
  assert.equal(CREATOR_MONTHLY_COINS, 40_000);
  assert.equal(CREATOR_MONTHLY_GEMS, 3_000);
});

test('canClaimCreatorMonthlyStipend enforces creatorTick, monthly key, and 28d cooldown', () => {
  const jan15 = Date.UTC(2026, 0, 15, 12, 0, 0);
  assert.equal(getCurrentUtcMonthKey(jan15), '2026-01');

  // Must have creatorTick enabled
  assert.equal(canClaimCreatorMonthlyStipend({ creatorTick: false, nowMs: jan15 }), false);

  // First-time claim succeeds
  assert.equal(canClaimCreatorMonthlyStipend({ creatorTick: true, nowMs: jan15 }), true);

  // Same month blocked
  assert.equal(
    canClaimCreatorMonthlyStipend({
      creatorTick: true,
      lastCreatorClaimMonth: '2026-01',
      lastCreatorClaimAtMs: jan15,
      nowMs: Date.UTC(2026, 0, 28),
    }),
    false,
  );

  // Next month but within 28d cooldown blocked
  assert.equal(
    canClaimCreatorMonthlyStipend({
      creatorTick: true,
      lastCreatorClaimMonth: '2026-01',
      lastCreatorClaimAtMs: jan15,
      nowMs: Date.UTC(2026, 1, 2), // 18 days later
    }),
    false,
  );

  // Next month AND >= 28 days later allowed
  const feb14 = Date.UTC(2026, 1, 14, 12, 0, 0); // 30 days later
  assert.equal(
    canClaimCreatorMonthlyStipend({
      creatorTick: true,
      lastCreatorClaimMonth: '2026-01',
      lastCreatorClaimAtMs: jan15,
      nowMs: feb14,
    }),
    true,
  );
});

test('getNextCreatorClaimDateText reports Available now vs formatted future date', () => {
  const jan15 = Date.UTC(2026, 0, 15, 12, 0, 0);
  assert.equal(getNextCreatorClaimDateText({ nowMs: jan15 }), 'Available now');
  const futureText = getNextCreatorClaimDateText({
    lastCreatorClaimMonth: '2026-01',
    lastCreatorClaimAtMs: jan15,
    nowMs: Date.UTC(2026, 0, 20),
  });
  assert.notEqual(futureText, 'Available now');
  assert.ok(futureText.length > 0);
});
