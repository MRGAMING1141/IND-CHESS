export interface PlayerLevelInfo {
  level: number;
  exp: number;
  expIntoLevel: number;
  expForNextLevel: number;
  progressPct: number;
}

export interface PlayerWallet {
  coins: number;
  gems: number;
  exp: number;
  lastDailyClaimDate: string;
}

export const INITIAL_PLAYER_WALLET: PlayerWallet = {
  coins: 250,
  gems: 35,
  exp: 0,
  lastDailyClaimDate: '',
};

/**
 * Formats large currency/stat integers cleanly for compact HUD pills.
 * Examples: 450 -> "450", 1200 -> "1.2K", 2000 -> "2K", 1250000 -> "1.3M"
 */
export function formatAbbreviatedNumber(raw: number): string {
  const safe = Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0;
  if (safe < 1000) return String(safe);
  if (safe < 1_000_000) {
    const k = safe / 1000;
    const rounded = Math.round(k * 10) / 10;
    return `${rounded % 1 === 0 ? rounded.toFixed(0) : rounded.toFixed(1)}K`;
  }
  const m = safe / 1_000_000;
  const rounded = Math.round(m * 10) / 10;
  return `${rounded % 1 === 0 ? rounded.toFixed(0) : rounded.toFixed(1)}M`;
}

/**
 * Computes progressive player level from total EXP.
 * Level 1 -> 2 costs 100 EXP; each subsequent level increases threshold by +50 EXP.
 */
export function computePlayerLevel(totalExp: number): PlayerLevelInfo {
  const exp = Number.isFinite(totalExp) ? Math.max(0, Math.floor(totalExp)) : 0;
  let level = 1;
  let remaining = exp;
  let threshold = 100;

  while (remaining >= threshold && level < 200) {
    remaining -= threshold;
    level += 1;
    threshold = 100 + (level - 1) * 50;
  }

  const progressPct = Math.min(100, Math.max(0, Math.round((remaining / threshold) * 100)));
  return {
    level,
    exp,
    expIntoLevel: remaining,
    expForNextLevel: threshold,
    progressPct,
  };
}

/**
 * Estimates baseline EXP earned from historical account stats if local wallet is fresh.
 */
export function estimateBaselineExpFromStats(stats: {
  gamesPlayed: number;
  wins: number;
  puzzlesSolved: number;
  lessonsCompleted: number;
}): number {
  const games = Math.max(0, Math.floor(stats.gamesPlayed || 0));
  const wins = Math.max(0, Math.floor(stats.wins || 0));
  const puzzles = Math.max(0, Math.floor(stats.puzzlesSolved || 0));
  const lessons = Math.max(0, Math.floor(stats.lessonsCompleted || 0));
  return games * 30 + wins * 25 + puzzles * 20 + lessons * 35;
}

export function getUtcDateKey(nowMs: number = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

export function canClaimDailyReward(lastClaimDate: string, nowMs: number = Date.now()): boolean {
  return lastClaimDate !== getUtcDateKey(nowMs);
}

export interface DailyPuzzleBonus {
  coins: number;
  gems: number;
  exp: number;
  tierLabel: string;
}

export interface DailyPuzzleStreakStatus {
  effectiveStreak: number;
  bestStreak: number;
  completedToday: boolean;
  atRisk: boolean;
  nextStreakIfSolvedToday: number;
  nextBonus: DailyPuzzleBonus;
}

export function getDailyPuzzleBonusForStreak(streak: number): DailyPuzzleBonus {
  const safe = Number.isFinite(streak) ? Math.max(1, Math.floor(streak)) : 1;
  const coins = 15 + Math.min(safe - 1, 7) * 4;
  const gems = 3 + Math.floor(Math.min(safe - 1, 8) / 2);
  const exp = 25 + Math.min(safe - 1, 6) * 5;
  const tierLabel =
    safe >= 14
      ? 'Grandmaster Streak'
      : safe >= 7
        ? 'Master Streak'
        : safe >= 3
          ? 'Hot Streak'
          : 'Daily Spark';
  return { coins, gems, exp, tierLabel };
}

export function getDailyPuzzleStreakStatus(options: {
  currentStreak: number;
  bestStreak: number;
  lastSolvedUtcDate: string;
  nowMs?: number;
}): DailyPuzzleStreakStatus {
  const nowMs = options.nowMs ?? Date.now();
  const today = getUtcDateKey(nowMs);
  const yesterday = getUtcDateKey(nowMs - 86_400_000);
  const rawCurrent = Number.isFinite(options.currentStreak)
    ? Math.max(0, Math.floor(options.currentStreak))
    : 0;
  const rawBest = Number.isFinite(options.bestStreak)
    ? Math.max(0, Math.floor(options.bestStreak))
    : 0;

  const completedToday = options.lastSolvedUtcDate === today;
  const effectiveStreak = completedToday
    ? Math.max(1, rawCurrent)
    : options.lastSolvedUtcDate === yesterday
      ? rawCurrent
      : 0;

  const atRisk = effectiveStreak > 0 && !completedToday;
  const nextStreakIfSolvedToday = completedToday ? effectiveStreak : effectiveStreak + 1;
  return {
    effectiveStreak,
    bestStreak: Math.max(rawBest, effectiveStreak),
    completedToday,
    atRisk,
    nextStreakIfSolvedToday,
    nextBonus: getDailyPuzzleBonusForStreak(nextStreakIfSolvedToday),
  };
}

export function computeDailyPuzzleStreakUpdate(options: {
  currentStreak: number;
  bestStreak: number;
  lastSolvedUtcDate: string;
  nowMs?: number;
}): {
  nextStreak: number;
  nextBestStreak: number;
  lastSolvedUtcDate: string;
  awardedToday: boolean;
  bonus: DailyPuzzleBonus | null;
} {
  const nowMs = options.nowMs ?? Date.now();
  const today = getUtcDateKey(nowMs);
  const status = getDailyPuzzleStreakStatus({
    currentStreak: options.currentStreak,
    bestStreak: options.bestStreak,
    lastSolvedUtcDate: options.lastSolvedUtcDate,
    nowMs,
  });

  if (status.completedToday) {
    return {
      nextStreak: status.effectiveStreak,
      nextBestStreak: status.bestStreak,
      lastSolvedUtcDate: today,
      awardedToday: false,
      bonus: null,
    };
  }

  const nextStreak = status.nextStreakIfSolvedToday;
  const nextBestStreak = Math.max(status.bestStreak, nextStreak);
  return {
    nextStreak,
    nextBestStreak,
    lastSolvedUtcDate: today,
    awardedToday: true,
    bonus: getDailyPuzzleBonusForStreak(nextStreak),
  };
}

