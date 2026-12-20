import { getUtcDateKey } from './progression';

export type DailyQuestId = 'play_match' | 'solve_puzzle' | 'study_review';

export type QuestEventKind =
  | 'match_played'
  | 'puzzle_solved'
  | 'lesson_completed'
  | 'analysis_run';

export interface DailyQuestDefinition {
  id: DailyQuestId;
  title: string;
  description: string;
  target: number;
  coins: number;
  gems: number;
  exp: number;
}

export const DAILY_QUEST_DEFINITIONS: readonly DailyQuestDefinition[] = [
  {
    id: 'play_match',
    title: 'Play 1 Match',
    description: 'Finish any computer, local, or online chess game.',
    target: 1,
    coins: 30,
    gems: 4,
    exp: 30,
  },
  {
    id: 'solve_puzzle',
    title: 'Solve 1 Puzzle',
    description: 'Crack today’s daily or any tactical puzzle.',
    target: 1,
    coins: 25,
    gems: 5,
    exp: 35,
  },
  {
    id: 'study_review',
    title: 'Study or Analyze',
    description: 'Complete 1 Academy lesson or run a game analysis.',
    target: 1,
    coins: 25,
    gems: 4,
    exp: 30,
  },
] as const;

export interface DailyQuestProgressRecord {
  dateUtc: string;
  progress: Record<DailyQuestId, number>;
  claimed: Record<DailyQuestId, boolean>;
  bonusClaimed: boolean;
  questStreak: number;
  bestQuestStreak: number;
  lastAllClearDateUtc: string;
}

export interface QuestRewardBundle {
  coins: number;
  gems: number;
  exp: number;
}

export interface QuestStreakSummary {
  effectiveStreak: number;
  bestStreak: number;
  completedCount: number;
  claimedCount: number;
  allCompletedToday: boolean;
  allClearBonusReady: boolean;
  allClearBonusClaimedToday: boolean;
  bonusReward: QuestRewardBundle;
}

function emptyProgress(): Record<DailyQuestId, number> {
  return { play_match: 0, solve_puzzle: 0, study_review: 0 };
}

function emptyClaimed(): Record<DailyQuestId, boolean> {
  return { play_match: false, solve_puzzle: false, study_review: false };
}

export function createInitialQuestState(nowMs: number = Date.now()): DailyQuestProgressRecord {
  return {
    dateUtc: getUtcDateKey(nowMs),
    progress: emptyProgress(),
    claimed: emptyClaimed(),
    bonusClaimed: false,
    questStreak: 0,
    bestQuestStreak: 0,
    lastAllClearDateUtc: '',
  };
}

function getPreviousUtcDateKey(todayUtc: string): string {
  const [y, m, d] = todayUtc.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) - 1));
  return getUtcDateKey(dt.getTime());
}

/** Keeps streak intact when rolling to a new UTC day; resets only daily progress/claim flags. */
export function normalizeQuestState(
  raw: Partial<DailyQuestProgressRecord> | null | undefined,
  nowMs: number = Date.now(),
): DailyQuestProgressRecord {
  const todayUtc = getUtcDateKey(nowMs);
  if (!raw || typeof raw !== 'object') {
    return createInitialQuestState(nowMs);
  }
  const safeStreak =
    typeof raw.questStreak === 'number' && Number.isFinite(raw.questStreak) && raw.questStreak >= 0
      ? Math.floor(raw.questStreak)
      : 0;
  const safeBest =
    typeof raw.bestQuestStreak === 'number' && Number.isFinite(raw.bestQuestStreak) && raw.bestQuestStreak >= 0
      ? Math.floor(raw.bestQuestStreak)
      : 0;
  const lastAllClear =
    typeof raw.lastAllClearDateUtc === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.lastAllClearDateUtc)
      ? raw.lastAllClearDateUtc
      : '';

  if (raw.dateUtc !== todayUtc) {
    return {
      dateUtc: todayUtc,
      progress: emptyProgress(),
      claimed: emptyClaimed(),
      bonusClaimed: false,
      questStreak: safeStreak,
      bestQuestStreak: Math.max(safeBest, safeStreak),
      lastAllClearDateUtc: lastAllClear,
    };
  }

  return {
    dateUtc: todayUtc,
    progress: {
      play_match: Math.max(0, Math.floor(Number(raw.progress?.play_match) || 0)),
      solve_puzzle: Math.max(0, Math.floor(Number(raw.progress?.solve_puzzle) || 0)),
      study_review: Math.max(0, Math.floor(Number(raw.progress?.study_review) || 0)),
    },
    claimed: {
      play_match: Boolean(raw.claimed?.play_match),
      solve_puzzle: Boolean(raw.claimed?.solve_puzzle),
      study_review: Boolean(raw.claimed?.study_review),
    },
    bonusClaimed: Boolean(raw.bonusClaimed),
    questStreak: safeStreak,
    bestQuestStreak: Math.max(safeBest, safeStreak),
    lastAllClearDateUtc: lastAllClear,
  };
}

export function getQuestBonusRewardForStreak(nextStreak: number): QuestRewardBundle {
  const s = Math.max(1, Math.floor(nextStreak));
  const bonusCoins = Math.min(50, (s - 1) * 10);
  const bonusGems = Math.min(10, (s - 1) * 2);
  return {
    coins: 50 + bonusCoins,
    gems: 10 + bonusGems,
    exp: 60 + Math.min(40, (s - 1) * 10),
  };
}

function mapEventToQuestId(event: QuestEventKind): DailyQuestId {
  if (event === 'match_played') return 'play_match';
  if (event === 'puzzle_solved') return 'solve_puzzle';
  return 'study_review';
}

export function recordQuestProgress(
  state: DailyQuestProgressRecord,
  event: QuestEventKind,
  nowMs: number = Date.now(),
): { nextState: DailyQuestProgressRecord; newlyCompletedQuest: DailyQuestDefinition | null } {
  const norm = normalizeQuestState(state, nowMs);
  const questId = mapEventToQuestId(event);
  const def = DAILY_QUEST_DEFINITIONS.find((q) => q.id === questId)!;
  const prevCount = norm.progress[questId];
  if (prevCount >= def.target) {
    return { nextState: norm, newlyCompletedQuest: null };
  }
  const nextCount = Math.min(def.target, prevCount + 1);
  const nextState: DailyQuestProgressRecord = {
    ...norm,
    progress: {
      ...norm.progress,
      [questId]: nextCount,
    },
  };
  return {
    nextState,
    newlyCompletedQuest: prevCount < def.target && nextCount >= def.target ? def : null,
  };
}

export function claimQuestReward(
  state: DailyQuestProgressRecord,
  questId: DailyQuestId,
  nowMs: number = Date.now(),
): { nextState: DailyQuestProgressRecord; claimed: boolean; reward: QuestRewardBundle | null } {
  const norm = normalizeQuestState(state, nowMs);
  const def = DAILY_QUEST_DEFINITIONS.find((q) => q.id === questId);
  if (!def || norm.claimed[questId] || norm.progress[questId] < def.target) {
    return { nextState: norm, claimed: false, reward: null };
  }
  const nextState: DailyQuestProgressRecord = {
    ...norm,
    claimed: {
      ...norm.claimed,
      [questId]: true,
    },
  };
  return {
    nextState,
    claimed: true,
    reward: { coins: def.coins, gems: def.gems, exp: def.exp },
  };
}

export function getQuestStreakSummary(
  state: DailyQuestProgressRecord,
  nowMs: number = Date.now(),
): QuestStreakSummary {
  const norm = normalizeQuestState(state, nowMs);
  const todayUtc = getUtcDateKey(nowMs);
  const yesterdayUtc = getPreviousUtcDateKey(todayUtc);
  const effectiveStreak =
    norm.lastAllClearDateUtc === todayUtc || norm.lastAllClearDateUtc === yesterdayUtc
      ? norm.questStreak
      : 0;

  const completedCount = DAILY_QUEST_DEFINITIONS.filter((q) => norm.progress[q.id] >= q.target).length;
  const claimedCount = DAILY_QUEST_DEFINITIONS.filter((q) => norm.claimed[q.id]).length;
  const allCompletedToday = completedCount === DAILY_QUEST_DEFINITIONS.length;
  const allClearBonusClaimedToday = norm.bonusClaimed || norm.lastAllClearDateUtc === todayUtc;
  const allClearBonusReady = allCompletedToday && !allClearBonusClaimedToday;
  const nextStreakIfClaimedToday = allClearBonusClaimedToday ? Math.max(1, effectiveStreak) : effectiveStreak + 1;

  return {
    effectiveStreak,
    bestStreak: Math.max(norm.bestQuestStreak, effectiveStreak),
    completedCount,
    claimedCount,
    allCompletedToday,
    allClearBonusReady,
    allClearBonusClaimedToday,
    bonusReward: getQuestBonusRewardForStreak(nextStreakIfClaimedToday),
  };
}

export function claimAllQuestsBonus(
  state: DailyQuestProgressRecord,
  nowMs: number = Date.now(),
): {
  nextState: DailyQuestProgressRecord;
  claimed: boolean;
  reward: QuestRewardBundle | null;
  newStreak: number;
} {
  const norm = normalizeQuestState(state, nowMs);
  const summary = getQuestStreakSummary(norm, nowMs);
  if (!summary.allClearBonusReady) {
    return { nextState: norm, claimed: false, reward: null, newStreak: summary.effectiveStreak };
  }
  const todayUtc = getUtcDateKey(nowMs);
  const newStreak = summary.effectiveStreak + 1;
  const reward = getQuestBonusRewardForStreak(newStreak);
  const nextState: DailyQuestProgressRecord = {
    ...norm,
    bonusClaimed: true,
    questStreak: newStreak,
    bestQuestStreak: Math.max(norm.bestQuestStreak, newStreak),
    lastAllClearDateUtc: todayUtc,
  };
  return { nextState, claimed: true, reward, newStreak };
}
