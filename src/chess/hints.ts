export const HINT_COST_GEMS = 25;
export const MAX_DAILY_HINTS = 3;

export interface DailyHintsStatus {
  dateUtc: string;
  hintsUsedToday: number;
  hintsRemainingToday: number;
  canUseHint: boolean;
  costGems: number;
}

export function getTodayUtcDate(nowMs: number = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

export function computeDailyHintsStatus(
  storedDateUtc: string = '',
  storedUsedToday: number = 0,
  nowMs: number = Date.now(),
): DailyHintsStatus {
  const today = getTodayUtcDate(nowMs);
  const hintsUsedToday = storedDateUtc === today ? Math.max(0, Math.floor(storedUsedToday)) : 0;
  const hintsRemainingToday = Math.max(0, MAX_DAILY_HINTS - hintsUsedToday);
  return {
    dateUtc: today,
    hintsUsedToday,
    hintsRemainingToday,
    canUseHint: hintsRemainingToday > 0,
    costGems: HINT_COST_GEMS,
  };
}

export interface UseHintResult {
  success: boolean;
  error?: 'DAILY_LIMIT_REACHED' | 'INSUFFICIENT_GEMS';
  errorMessage?: string;
  nextGems?: number;
  nextUsedToday?: number;
  nextDateUtc?: string;
  hintsRemaining?: number;
}

export function attemptUseHint(
  currentGems: number,
  storedDateUtc: string = '',
  storedUsedToday: number = 0,
  nowMs: number = Date.now(),
): UseHintResult {
  const status = computeDailyHintsStatus(storedDateUtc, storedUsedToday, nowMs);
  if (!status.canUseHint) {
    return {
      success: false,
      error: 'DAILY_LIMIT_REACHED',
      errorMessage: `Daily hint limit reached (${MAX_DAILY_HINTS}/${MAX_DAILY_HINTS} used today). Resets tomorrow.`,
      hintsRemaining: 0,
    };
  }

  if (currentGems < HINT_COST_GEMS) {
    return {
      success: false,
      error: 'INSUFFICIENT_GEMS',
      errorMessage: `Hints cost ${HINT_COST_GEMS} Gems. You need ${HINT_COST_GEMS - Math.max(0, currentGems)} more Gems.`,
      hintsRemaining: status.hintsRemainingToday,
    };
  }

  const nextUsedToday = status.hintsUsedToday + 1;
  const nextGems = currentGems - HINT_COST_GEMS;
  return {
    success: true,
    nextGems,
    nextUsedToday,
    nextDateUtc: status.dateUtc,
    hintsRemaining: Math.max(0, MAX_DAILY_HINTS - nextUsedToday),
  };
}
