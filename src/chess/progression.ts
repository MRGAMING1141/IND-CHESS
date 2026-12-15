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
