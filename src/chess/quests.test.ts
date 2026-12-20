import test from 'node:test';
import assert from 'node:assert/strict';
import {
  claimAllQuestsBonus,
  claimQuestReward,
  createInitialQuestState,
  getQuestStreakSummary,
  normalizeQuestState,
  recordQuestProgress,
} from './quests';

test('daily quests track completion, claims, and all-clear streak across UTC days', () => {
  const day1Ms = Date.UTC(2026, 11, 18, 12, 0, 0);
  const day2Ms = Date.UTC(2026, 11, 19, 12, 0, 0);
  const day4Ms = Date.UTC(2026, 11, 21, 12, 0, 0);

  let state = createInitialQuestState(day1Ms);
  state = recordQuestProgress(state, 'match_played', day1Ms).nextState;
  state = recordQuestProgress(state, 'puzzle_solved', day1Ms).nextState;

  const partialSummary = getQuestStreakSummary(state, day1Ms);
  assert.equal(partialSummary.completedCount, 2);
  assert.equal(partialSummary.allClearBonusReady, false);

  const studyRes = recordQuestProgress(state, 'lesson_completed', day1Ms);
  assert.equal(studyRes.newlyCompletedQuest?.id, 'study_review');
  state = studyRes.nextState;

  const claimMatch = claimQuestReward(state, 'play_match', day1Ms);
  assert.equal(claimMatch.claimed, true);
  assert.ok((claimMatch.reward?.coins ?? 0) > 0);
  state = claimMatch.nextState;

  // Duplicate claim blocked
  assert.equal(claimQuestReward(state, 'play_match', day1Ms).claimed, false);

  // All-clear chest grants streak day 1
  const bonus1 = claimAllQuestsBonus(state, day1Ms);
  assert.equal(bonus1.claimed, true);
  assert.equal(bonus1.newStreak, 1);
  assert.equal(bonus1.reward?.coins, 50);
  state = bonus1.nextState;

  // Next day keeps streak alive and resets daily counts
  let day2 = normalizeQuestState(state, day2Ms);
  assert.equal(day2.progress.play_match, 0);
  assert.equal(getQuestStreakSummary(day2, day2Ms).effectiveStreak, 1);

  day2 = recordQuestProgress(day2, 'match_played', day2Ms).nextState;
  day2 = recordQuestProgress(day2, 'puzzle_solved', day2Ms).nextState;
  day2 = recordQuestProgress(day2, 'analysis_run', day2Ms).nextState;
  const bonus2 = claimAllQuestsBonus(day2, day2Ms);
  assert.equal(bonus2.newStreak, 2);
  assert.equal(bonus2.reward?.coins, 60);

  // Skipping a day breaks effective streak
  assert.equal(getQuestStreakSummary(bonus2.nextState, day4Ms).effectiveStreak, 0);
});
