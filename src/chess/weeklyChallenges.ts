import type { QuestEventKind } from './quests';

export type WeeklyChallengeId = 'weekly_matches' | 'weekly_puzzles' | 'weekly_study';

export interface WeeklyChallengeDefinition {
  id: WeeklyChallengeId;
  title: string;
  description: string;
  target: number;
  coins: number;
  gems: number;
  exp: number;
}

export interface WeeklyChallengeProgressRecord {
  weekUtc: string;
  progress: Record<WeeklyChallengeId, number>;
  claimed: Record<WeeklyChallengeId, boolean>;
  bonusClaimed: boolean;
  weeksCompleted: number;
}

export const WEEKLY_CHALLENGE_DEFINITIONS: WeeklyChallengeDefinition[] = [
  {
    id: 'weekly_matches',
    title: 'Play 3 Matches',
    description: 'Finish 3 games against friends, online players, or bots this week.',
    target: 3,
    coins: 120,
    gems: 20,
    exp: 120,
  },
  {
    id: 'weekly_puzzles',
    title: 'Solve 5 Puzzles',
    description: 'Sharpen your tactics by solving 5 puzzles before the UTC week resets.',
    target: 5,
    coins: 100,
    gems: 25,
    exp: 140,
  },
  {
    id: 'weekly_study',
    title: 'Study or Review 2',
    description: 'Complete 2 lessons or run 2 game analyses to lock in improvement.',
    target: 2,
    coins: 90,
    gems: 18,
    exp: 110,
  },
];

export const WEEKLY_ALL_CLEAR_BONUS = {
  coins: 150,
  gems: 30,
  exp: 200,
};

/** Returns ISO 8601 UTC week key, e.g. "2026-W51". Weeks start Monday 00:00 UTC. */
export function getUtcWeekKey(nowMs: number = Date.now()): string {
  const d = new Date(nowMs);
  const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function createInitialWeeklyState(nowMs: number = Date.now()): WeeklyChallengeProgressRecord {
  return {
    weekUtc: getUtcWeekKey(nowMs),
    progress: { weekly_matches: 0, weekly_puzzles: 0, weekly_study: 0 },
    claimed: { weekly_matches: false, weekly_puzzles: false, weekly_study: false },
    bonusClaimed: false,
    weeksCompleted: 0,
  };
}

export function normalizeWeeklyState(
  raw: Partial<WeeklyChallengeProgressRecord> | null | undefined,
  nowMs: number = Date.now(),
): WeeklyChallengeProgressRecord {
  const currentWeek = getUtcWeekKey(nowMs);
  if (!raw || typeof raw !== 'object') {
    return createInitialWeeklyState(nowMs);
  }
  const weeksCompleted =
    typeof raw.weeksCompleted === 'number' && Number.isFinite(raw.weeksCompleted)
      ? Math.max(0, Math.floor(raw.weeksCompleted))
      : 0;

  if (raw.weekUtc !== currentWeek) {
    return {
      weekUtc: currentWeek,
      progress: { weekly_matches: 0, weekly_puzzles: 0, weekly_study: 0 },
      claimed: { weekly_matches: false, weekly_puzzles: false, weekly_study: false },
      bonusClaimed: false,
      weeksCompleted,
    };
  }

  const p = raw.progress ?? ({} as Partial<Record<WeeklyChallengeId, number>>);
  const c = raw.claimed ?? ({} as Partial<Record<WeeklyChallengeId, boolean>>);

  return {
    weekUtc: currentWeek,
    progress: {
      weekly_matches: Math.max(0, Math.floor(Number(p.weekly_matches) || 0)),
      weekly_puzzles: Math.max(0, Math.floor(Number(p.weekly_puzzles) || 0)),
      weekly_study: Math.max(0, Math.floor(Number(p.weekly_study) || 0)),
    },
    claimed: {
      weekly_matches: Boolean(c.weekly_matches),
      weekly_puzzles: Boolean(c.weekly_puzzles),
      weekly_study: Boolean(c.weekly_study),
    },
    bonusClaimed: Boolean(raw.bonusClaimed),
    weeksCompleted,
  };
}

function mapEventToWeeklyId(event: QuestEventKind): WeeklyChallengeId | null {
  if (event === 'match_played') return 'weekly_matches';
  if (event === 'puzzle_solved') return 'weekly_puzzles';
  if (event === 'lesson_completed' || event === 'analysis_run') return 'weekly_study';
  return null;
}

export function recordWeeklyProgress(
  state: WeeklyChallengeProgressRecord,
  event: QuestEventKind,
  nowMs: number = Date.now(),
): {
  nextState: WeeklyChallengeProgressRecord;
  newlyCompleted: WeeklyChallengeDefinition | null;
} {
  const norm = normalizeWeeklyState(state, nowMs);
  const id = mapEventToWeeklyId(event);
  if (!id) return { nextState: norm, newlyCompleted: null };
  const def = WEEKLY_CHALLENGE_DEFINITIONS.find((d) => d.id === id);
  if (!def) return { nextState: norm, newlyCompleted: null };

  const prevCount = norm.progress[id];
  const nextCount = Math.min(def.target, prevCount + 1);
  if (nextCount === prevCount) {
    return { nextState: norm, newlyCompleted: null };
  }

  return {
    nextState: {
      ...norm,
      progress: {
        ...norm.progress,
        [id]: nextCount,
      },
    },
    newlyCompleted: prevCount < def.target && nextCount >= def.target ? def : null,
  };
}

export function claimWeeklyChallenge(
  state: WeeklyChallengeProgressRecord,
  id: WeeklyChallengeId,
  nowMs: number = Date.now(),
): {
  nextState: WeeklyChallengeProgressRecord;
  claimed: boolean;
  reward: { coins: number; gems: number; exp: number } | null;
} {
  const norm = normalizeWeeklyState(state, nowMs);
  const def = WEEKLY_CHALLENGE_DEFINITIONS.find((d) => d.id === id);
  if (!def || norm.claimed[id] || norm.progress[id] < def.target) {
    return { nextState: norm, claimed: false, reward: null };
  }
  return {
    nextState: {
      ...norm,
      claimed: {
        ...norm.claimed,
        [id]: true,
      },
    },
    claimed: true,
    reward: { coins: def.coins, gems: def.gems, exp: def.exp },
  };
}

export function claimWeeklyAllClearBonus(
  state: WeeklyChallengeProgressRecord,
  nowMs: number = Date.now(),
): {
  nextState: WeeklyChallengeProgressRecord;
  claimed: boolean;
  reward: { coins: number; gems: number; exp: number } | null;
} {
  const norm = normalizeWeeklyState(state, nowMs);
  const allComplete = WEEKLY_CHALLENGE_DEFINITIONS.every((d) => norm.progress[d.id] >= d.target);
  if (!allComplete || norm.bonusClaimed) {
    return { nextState: norm, claimed: false, reward: null };
  }
  return {
    nextState: {
      ...norm,
      bonusClaimed: true,
      weeksCompleted: norm.weeksCompleted + 1,
    },
    claimed: true,
    reward: { ...WEEKLY_ALL_CLEAR_BONUS },
  };
}

export interface WeeklySummary {
  weekUtc: string;
  completedCount: number;
  allComplete: boolean;
  bonusReady: boolean;
  bonusClaimed: boolean;
  weeksCompleted: number;
  bonusReward: typeof WEEKLY_ALL_CLEAR_BONUS;
}

export function getWeeklySummary(
  state: WeeklyChallengeProgressRecord,
  nowMs: number = Date.now(),
): WeeklySummary {
  const norm = normalizeWeeklyState(state, nowMs);
  const completedCount = WEEKLY_CHALLENGE_DEFINITIONS.filter(
    (d) => norm.progress[d.id] >= d.target,
  ).length;
  const allComplete = completedCount === WEEKLY_CHALLENGE_DEFINITIONS.length;
  return {
    weekUtc: norm.weekUtc,
    completedCount,
    allComplete,
    bonusReady: allComplete && !norm.bonusClaimed,
    bonusClaimed: norm.bonusClaimed,
    weeksCompleted: norm.weeksCompleted,
    bonusReward: WEEKLY_ALL_CLEAR_BONUS,
  };
}
