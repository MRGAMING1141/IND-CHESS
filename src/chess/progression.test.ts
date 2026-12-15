import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canClaimDailyReward,
  computePlayerLevel,
  estimateBaselineExpFromStats,
  formatAbbreviatedNumber,
  getUtcDateKey,
} from './progression';

test('formatAbbreviatedNumber renders small integers, K, and M abbreviations cleanly', () => {
  assert.equal(formatAbbreviatedNumber(0), '0');
  assert.equal(formatAbbreviatedNumber(450), '450');
  assert.equal(formatAbbreviatedNumber(999), '999');
  assert.equal(formatAbbreviatedNumber(1000), '1K');
  assert.equal(formatAbbreviatedNumber(1200), '1.2K');
  assert.equal(formatAbbreviatedNumber(15480), '15.5K');
  assert.equal(formatAbbreviatedNumber(1_250_000), '1.3M');
  assert.equal(formatAbbreviatedNumber(-50), '0');
});

test('computePlayerLevel scales levels and percentage progress deterministically', () => {
  const lv1 = computePlayerLevel(0);
  assert.equal(lv1.level, 1);
  assert.equal(lv1.expIntoLevel, 0);
  assert.equal(lv1.expForNextLevel, 100);
  assert.equal(lv1.progressPct, 0);

  const lv2 = computePlayerLevel(100);
  assert.equal(lv2.level, 2);
  assert.equal(lv2.expIntoLevel, 0);
  assert.equal(lv2.expForNextLevel, 150);

  const lv3 = computePlayerLevel(250);
  assert.equal(lv3.level, 3);
  assert.equal(lv3.expForNextLevel, 200);
});

test('daily reward eligibility resets strictly once per UTC day', () => {
  const day1 = Date.UTC(2026, 4, 10, 14, 0, 0);
  const key = getUtcDateKey(day1);
  assert.equal(canClaimDailyReward('', day1), true);
  assert.equal(canClaimDailyReward(key, day1), false);
  const day2 = Date.UTC(2026, 4, 11, 0, 5, 0);
  assert.equal(canClaimDailyReward(key, day2), true);
});

test('estimateBaselineExpFromStats calculates non-negative EXP from gameplay history', () => {
  const exp = estimateBaselineExpFromStats({
    gamesPlayed: 5,
    wins: 3,
    puzzlesSolved: 4,
    lessonsCompleted: 2,
  });
  assert.equal(exp, 5 * 30 + 3 * 25 + 4 * 20 + 2 * 35);
});
