import test from 'node:test';
import assert from 'node:assert/strict';
import {
  claimWeeklyAllClearBonus,
  claimWeeklyChallenge,
  createInitialWeeklyState,
  getUtcWeekKey,
  getWeeklySummary,
  normalizeWeeklyState,
  recordWeeklyProgress,
} from './weeklyChallenges';

test('getUtcWeekKey stays constant within the same UTC week and rolls over on Monday', () => {
  const sunday = Date.UTC(2026, 11, 20, 23, 59, 0); // Sun Dec 20 2026
  const monday = Date.UTC(2026, 11, 21, 0, 1, 0); // Mon Dec 21 2026
  assert.equal(getUtcWeekKey(sunday), '2026-W51');
  assert.equal(getUtcWeekKey(monday), '2026-W52');
});

test('tracks progress, individual claims, and all-clear chest bonus', () => {
  const now = Date.UTC(2026, 11, 21, 12, 0, 0);
  let state = createInitialWeeklyState(now);

  for (let i = 0; i < 5; i++) state = recordWeeklyProgress(state, 'match_played', now).nextState;
  for (let i = 0; i < 8; i++) state = recordWeeklyProgress(state, 'puzzle_solved', now).nextState;
  state = recordWeeklyProgress(state, 'lesson_completed', now).nextState;
  state = recordWeeklyProgress(state, 'lesson_completed', now).nextState;
  const lastStudy = recordWeeklyProgress(state, 'analysis_run', now);
  state = lastStudy.nextState;
  assert.equal(lastStudy.newlyCompleted?.id, 'weekly_study');

  const summary = getWeeklySummary(state, now);
  assert.equal(summary.completedCount, 3);
  assert.equal(summary.bonusReady, true);

  const claimMatch = claimWeeklyChallenge(state, 'weekly_matches', now);
  assert.equal(claimMatch.claimed, true);
  assert.equal(claimMatch.reward?.coins, 110);
  state = claimMatch.nextState;

  const bonus = claimWeeklyAllClearBonus(state, now);
  assert.equal(bonus.claimed, true);
  assert.equal(bonus.nextState.weeksCompleted, 1);
});

test('normalizeWeeklyState resets progress on a new UTC week while keeping weeksCompleted', () => {
  const week1 = Date.UTC(2026, 11, 14, 12, 0, 0);
  const week2 = Date.UTC(2026, 11, 21, 12, 0, 0);
  const old = {
    ...createInitialWeeklyState(week1),
    progress: { weekly_matches: 3, weekly_puzzles: 5, weekly_study: 2 },
    bonusClaimed: true,
    weeksCompleted: 4,
  };
  const next = normalizeWeeklyState(old, week2);
  assert.equal(next.weekUtc, getUtcWeekKey(week2));
  assert.equal(next.progress.weekly_matches, 0);
  assert.equal(next.bonusClaimed, false);
  assert.equal(next.weeksCompleted, 4);
});
