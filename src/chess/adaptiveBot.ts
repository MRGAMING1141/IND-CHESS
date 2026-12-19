import type { AiDifficulty } from './types';

export type BotMatchOutcome = 'win' | 'loss' | 'draw';

export interface BotStreakStats {
  winStreak: number;
  lossStreak: number;
  wins: number;
  losses: number;
  draws: number;
  practiceElo: number;
  recentResults: BotMatchOutcome[];
}

export const DEFAULT_BOT_STREAK_STATS: BotStreakStats = {
  winStreak: 0,
  lossStreak: 0,
  wins: 0,
  losses: 0,
  draws: 0,
  practiceElo: 400,
  recentResults: [],
};

export interface AdaptiveBotProfile {
  targetElo: number;
  baseElo: number;
  streakAdjustment: number;
  difficulty: AiDifficulty;
  tierLabel: string;
  maxDepth: number;
  noiseCp: number;
  blunderRate: number;
  skipQuiescence: boolean;
  useBook: boolean;
  thinkTimeMs: number;
  streakStatus: string;
  summaryLabel: string;
}

export const MIN_BOT_ELO = 400;
export const MAX_BOT_ELO = 2200;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function mapEloToDifficulty(elo: number): AiDifficulty {
  if (elo < 625) return 'Beginner';
  if (elo < 950) return 'Easy';
  if (elo < 1300) return 'Medium';
  if (elo < 1650) return 'Hard';
  if (elo < 1975) return 'Expert';
  return 'Max';
}

export function mapEloToTierLabel(elo: number): string {
  if (elo <= 460) return 'Starter Bot';
  if (elo < 680) return 'Beginner Bot';
  if (elo < 1000) return 'Casual Bot';
  if (elo < 1350) return 'Club Bot';
  if (elo < 1700) return 'Tactician Bot';
  if (elo < 2000) return 'Expert Bot';
  return 'Master Bot';
}

/**
 * Computes streak-based ELO adjustment so consecutive wins steadily ramp bot hardness
 * and consecutive losses ease pressure to keep games fun and winnable.
 */
export function computeStreakAdjustment(stats: BotStreakStats): number {
  if (stats.winStreak > 0) {
    if (stats.winStreak === 1) return 40;
    if (stats.winStreak === 2) return 90;
    if (stats.winStreak === 3) return 150;
    if (stats.winStreak === 4) return 220;
    return Math.min(400, 280 + (stats.winStreak - 5) * 40);
  }

  if (stats.lossStreak > 0) {
    if (stats.lossStreak === 1) return -35;
    if (stats.lossStreak === 2) return -85;
    if (stats.lossStreak === 3) return -145;
    return Math.max(-350, -200 - (stats.lossStreak - 4) * 35);
  }

  // Neutral streak (e.g. after a draw): light nudge from last 5 games form
  const recent = stats.recentResults.slice(0, 5);
  if (recent.length === 0) return 0;
  let net = 0;
  for (const r of recent) {
    if (r === 'win') net += 1;
    else if (r === 'loss') net -= 1;
  }
  return clamp(net * 15, -45, 45);
}

/**
 * Computes the adaptive bot configuration from the player's current ELO and win/loss streak.
 * New players at 400 ELO start against a true 400 ELO Starter Bot, which scales up smoothly
 * as the player's ELO grows and responds dynamically to hot/cold streaks.
 */
export function computeAdaptiveBotProfile(
  userElo: number,
  stats: BotStreakStats = DEFAULT_BOT_STREAK_STATS,
): AdaptiveBotProfile {
  const safeUserElo = Number.isFinite(userElo) ? userElo : MIN_BOT_ELO;
  const baseElo = clamp(Math.round(safeUserElo), MIN_BOT_ELO, MAX_BOT_ELO);
  const rawStreakAdj = computeStreakAdjustment(stats);
  const unclamped = baseElo + rawStreakAdj;
  const targetElo = clamp(Math.round(unclamped / 10) * 10, MIN_BOT_ELO, MAX_BOT_ELO);
  const effectiveAdj = targetElo - baseElo;

  const difficulty = mapEloToDifficulty(targetElo);
  const tierLabel = mapEloToTierLabel(targetElo);

  // Smooth engine parameter interpolation across 400..2200 ELO
  const t = (targetElo - MIN_BOT_ELO) / (MAX_BOT_ELO - MIN_BOT_ELO); // 0..1

  const maxDepth =
    targetElo < 750 ? 1 : targetElo < 1200 ? 2 : targetElo < 1550 ? 3 : targetElo < 1950 ? 4 : 5;

  // Noise drops cleanly from ~410 cp at 400 ELO to 0 cp by 1450 ELO so high-ELO bots never drop pawns randomly
  const noiseBase = targetElo >= 1450 ? 0 : Math.round(410 * Math.pow(1 - Math.min(1, t / 0.583), 1.6));

  // Extra beginner softness when already at the 400 ELO floor on a loss streak
  const floorRelief = targetElo === MIN_BOT_ELO && stats.lossStreak > 0 ? Math.min(0.14, stats.lossStreak * 0.05) : 0;

  // Human-like beginner inaccuracy rate: ~0.36 at 400 ELO, tapering to 0 by 1050 ELO
  const rawBlunder = targetElo < 1050 ? 0.36 * Math.pow((1050 - targetElo) / 650, 1.35) : 0;
  const blunderRate = Number(clamp(rawBlunder + floorRelief, 0, 0.5).toFixed(2));
  const noiseCp = noiseBase + (floorRelief > 0 ? Math.round(floorRelief * 400) : 0);

  const skipQuiescence = targetElo < 680;
  const useBook = targetElo >= 950;
  const thinkTimeMs = Math.round(160 + t * t * 1840);

  let streakStatus = 'Matched to your rating';
  if (stats.winStreak >= 1) {
    streakStatus =
      effectiveAdj > 0
        ? `${stats.winStreak}-win streak (+${effectiveAdj} ELO harder)`
        : `${stats.winStreak}-win streak (Max strength)`;
  } else if (stats.lossStreak >= 1) {
    streakStatus =
      effectiveAdj < 0
        ? `${stats.lossStreak}-loss streak (${effectiveAdj} ELO easier)`
        : `${stats.lossStreak}-loss streak (Gentle 400 ELO floor)`;
  }

  const summaryLabel = `${targetElo} ELO · ${tierLabel}`;

  return {
    targetElo,
    baseElo,
    streakAdjustment: effectiveAdj,
    difficulty,
    tierLabel,
    maxDepth,
    noiseCp,
    blunderRate,
    skipQuiescence,
    useBook,
    thinkTimeMs,
    streakStatus,
    summaryLabel,
  };
}

/**
 * Updates persistent bot match statistics, win/loss streaks, and guest practice ELO.
 */
export function recordBotMatchOutcome(
  stats: BotStreakStats,
  outcome: BotMatchOutcome,
  botElo: number,
): BotStreakStats {
  const currentElo = clamp(Math.round(stats.practiceElo || MIN_BOT_ELO), MIN_BOT_ELO, MAX_BOT_ELO);
  const expected = 1 / (1 + Math.pow(10, (botElo - currentElo) / 400));
  const score = outcome === 'win' ? 1 : outcome === 'draw' ? 0.5 : 0;
  // Slightly faster K-factor (48) so beginners feel progression quickly
  const delta = Math.round(48 * (score - expected));
  const nextPracticeElo = clamp(currentElo + delta, MIN_BOT_ELO, MAX_BOT_ELO);

  const nextRecent: BotMatchOutcome[] = [outcome, ...stats.recentResults].slice(0, 10);

  if (outcome === 'win') {
    return {
      winStreak: stats.winStreak + 1,
      lossStreak: 0,
      wins: stats.wins + 1,
      losses: stats.losses,
      draws: stats.draws,
      practiceElo: Math.max(currentElo + 15, nextPracticeElo),
      recentResults: nextRecent,
    };
  }

  if (outcome === 'loss') {
    return {
      winStreak: 0,
      lossStreak: stats.lossStreak + 1,
      wins: stats.wins,
      losses: stats.losses + 1,
      draws: stats.draws,
      practiceElo: nextPracticeElo,
      recentResults: nextRecent,
    };
  }

  return {
    winStreak: 0,
    lossStreak: 0,
    wins: stats.wins,
    losses: stats.losses,
    draws: stats.draws + 1,
    practiceElo: nextPracticeElo,
    recentResults: nextRecent,
  };
}
