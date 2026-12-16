import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canClaimDailyReward,
  computeDailyPuzzleStreakUpdate,
  computePlayerLevel,
  estimateBaselineExpFromStats,
  formatAbbreviatedNumber,
  getDailyPuzzleBonusForStreak,
  getDailyPuzzleStreakStatus,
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

test('daily puzzle streak increments across consecutive UTC days, stays idempotent same day, and resets after missed day', () => {
  const day1 = Date.UTC(2026, 11, 10, 10, 0, 0);
  const day2 = Date.UTC(2026, 11, 11, 18, 0, 0);
  const day4 = Date.UTC(2026, 11, 13, 12, 0, 0);

  // Day 1 first solve
  const u1 = computeDailyPuzzleStreakUpdate({
    currentStreak: 0,
    bestStreak: 0,
    lastSolvedUtcDate: '',
    nowMs: day1,
  });
  assert.equal(u1.nextStreak, 1);
  assert.equal(u1.nextBestStreak, 1);
  assert.equal(u1.awardedToday, true);
  assert.deepEqual(u1.bonus, getDailyPuzzleBonusForStreak(1));

  // Same day repeat solve does not double-award
  const u1Repeat = computeDailyPuzzleStreakUpdate({
    currentStreak: u1.nextStreak,
    bestStreak: u1.nextBestStreak,
    lastSolvedUtcDate: u1.lastSolvedUtcDate,
    nowMs: day1 + 3600_000,
  });
  assert.equal(u1Repeat.nextStreak, 1);
  assert.equal(u1Repeat.awardedToday, false);
  assert.equal(u1Repeat.bonus, null);

  // Day 2 status before solve shows atRisk=true
  const s2Before = getDailyPuzzleStreakStatus({
    currentStreak: u1.nextStreak,
    bestStreak: u1.nextBestStreak,
    lastSolvedUtcDate: u1.lastSolvedUtcDate,
    nowMs: day2,
  });
  assert.equal(s2Before.effectiveStreak, 1);
  assert.equal(s2Before.completedToday, false);
  assert.equal(s2Before.atRisk, true);
  assert.equal(s2Before.nextStreakIfSolvedToday, 2);

  // Day 2 solve increments streak and bonus
  const u2 = computeDailyPuzzleStreakUpdate({
    currentStreak: u1.nextStreak,
    bestStreak: u1.nextBestStreak,
    lastSolvedUtcDate: u1.lastSolvedUtcDate,
    nowMs: day2,
  });
  assert.equal(u2.nextStreak, 2);
  assert.equal(u2.nextBestStreak, 2);
  assert.equal(u2.awardedToday, true);
  assert.ok((u2.bonus?.coins ?? 0) > (u1.bonus?.coins ?? 0));

  // Skipping day 3 resets active streak on day 4 while keeping bestStreak
  const s4 = getDailyPuzzleStreakStatus({
    currentStreak: u2.nextStreak,
    bestStreak: u2.nextBestStreak,
    lastSolvedUtcDate: u2.lastSolvedUtcDate,
    nowMs: day4,
  });
  assert.equal(s4.effectiveStreak, 0);
  assert.equal(s4.bestStreak, 2);
  assert.equal(s4.atRisk, false);

  const u4 = computeDailyPuzzleStreakUpdate({
    currentStreak: u2.nextStreak,
    bestStreak: u2.nextBestStreak,
    lastSolvedUtcDate: u2.lastSolvedUtcDate,
    nowMs: day4,
  });
  assert.equal(u4.nextStreak, 1);
  assert.equal(u4.nextBestStreak, 2);
  assert.equal(u4.awardedToday, true);
});

