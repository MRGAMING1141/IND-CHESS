import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAdaptiveBotProfile,
  DEFAULT_BOT_STREAK_STATS,
  recordBotMatchOutcome,
  type BotStreakStats,
} from './adaptiveBot';

test('new beginner at 400 ELO starts against a 400 ELO Starter Bot (not 1400)', () => {
  const bot = computeAdaptiveBotProfile(400, DEFAULT_BOT_STREAK_STATS);
  assert.equal(bot.targetElo, 400);
  assert.equal(bot.difficulty, 'Beginner');
  assert.equal(bot.tierLabel, 'Starter Bot');
  assert.equal(bot.maxDepth, 1);
  assert.equal(bot.skipQuiescence, true);
  assert.equal(bot.useBook, false);
  assert.ok(bot.noiseCp >= 380);
  assert.ok(bot.blunderRate >= 0.3);
});

test('bot hardness increases smoothly as user ELO increases', () => {
  const bot400 = computeAdaptiveBotProfile(400, DEFAULT_BOT_STREAK_STATS);
  const bot800 = computeAdaptiveBotProfile(800, DEFAULT_BOT_STREAK_STATS);
  const bot1200 = computeAdaptiveBotProfile(1200, DEFAULT_BOT_STREAK_STATS);
  const bot1700 = computeAdaptiveBotProfile(1700, DEFAULT_BOT_STREAK_STATS);

  assert.equal(bot400.targetElo, 400);
  assert.equal(bot800.targetElo, 800);
  assert.equal(bot1200.targetElo, 1200);
  assert.equal(bot1700.targetElo, 1700);

  assert.ok(bot800.noiseCp < bot400.noiseCp);
  assert.ok(bot1200.noiseCp < bot800.noiseCp);
  assert.ok(bot1700.maxDepth > bot400.maxDepth);
  assert.equal(bot1200.useBook, true);
});

test('win streaks ramp up bot hardness progressively', () => {
  const win1: BotStreakStats = { ...DEFAULT_BOT_STREAK_STATS, winStreak: 1, wins: 1 };
  const win3: BotStreakStats = { ...DEFAULT_BOT_STREAK_STATS, winStreak: 3, wins: 3 };
  const win5: BotStreakStats = { ...DEFAULT_BOT_STREAK_STATS, winStreak: 5, wins: 5 };

  const b0 = computeAdaptiveBotProfile(600, DEFAULT_BOT_STREAK_STATS);
  const b1 = computeAdaptiveBotProfile(600, win1);
  const b3 = computeAdaptiveBotProfile(600, win3);
  const b5 = computeAdaptiveBotProfile(600, win5);

  assert.ok(b1.targetElo > b0.targetElo);
  assert.ok(b3.targetElo > b1.targetElo);
  assert.ok(b5.targetElo > b3.targetElo);
  assert.equal(b3.streakAdjustment, 150);
  assert.match(b3.streakStatus, /3-win streak/);
});

test('loss streaks soften bot hardness and add extra beginner gentleness at 400 ELO floor', () => {
  const loss2: BotStreakStats = { ...DEFAULT_BOT_STREAK_STATS, lossStreak: 2, losses: 2 };
  const midNormal = computeAdaptiveBotProfile(900, DEFAULT_BOT_STREAK_STATS);
  const midEased = computeAdaptiveBotProfile(900, loss2);

  assert.ok(midEased.targetElo < midNormal.targetElo);
  assert.ok(midEased.streakAdjustment < 0);
  assert.match(midEased.streakStatus, /2-loss streak/);

  // At 400 floor, targetElo stays clamped at 400 while blunderRate increases gently
  const floorNormal = computeAdaptiveBotProfile(400, DEFAULT_BOT_STREAK_STATS);
  const floorEased = computeAdaptiveBotProfile(400, loss2);
  assert.equal(floorEased.targetElo, 400);
  assert.ok(floorEased.blunderRate > floorNormal.blunderRate);
});

test('recordBotMatchOutcome tracks win/loss streaks and practice ELO accurately', () => {
  let stats = { ...DEFAULT_BOT_STREAK_STATS };
  stats = recordBotMatchOutcome(stats, 'win', 400);
  assert.equal(stats.winStreak, 1);
  assert.equal(stats.lossStreak, 0);
  assert.equal(stats.wins, 1);
  assert.ok(stats.practiceElo > 400);

  stats = recordBotMatchOutcome(stats, 'win', 450);
  assert.equal(stats.winStreak, 2);
  assert.equal(stats.wins, 2);

  stats = recordBotMatchOutcome(stats, 'loss', 520);
  assert.equal(stats.winStreak, 0);
  assert.equal(stats.lossStreak, 1);
  assert.equal(stats.losses, 1);

  stats = recordBotMatchOutcome(stats, 'draw', 480);
  assert.equal(stats.winStreak, 0);
  assert.equal(stats.lossStreak, 0);
  assert.equal(stats.draws, 1);
});
