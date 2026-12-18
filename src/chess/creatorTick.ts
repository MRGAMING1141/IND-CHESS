export const CREATOR_MONTHLY_COINS = 40_000;
export const CREATOR_MONTHLY_GEMS = 3_000;
export const CREATOR_CLAIM_COOLDOWN_MS = 28 * 24 * 60 * 60 * 1000;

export function getCurrentUtcMonthKey(nowMs: number = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 7);
}

export function canClaimCreatorMonthlyStipend(input: {
  creatorTick?: boolean;
  lastCreatorClaimMonth?: string;
  lastCreatorClaimAtMs?: number;
  nowMs?: number;
}): boolean {
  if (!input.creatorTick) return false;
  const nowMs = input.nowMs ?? Date.now();
  const currentMonth = getCurrentUtcMonthKey(nowMs);
  const prevMonth = (input.lastCreatorClaimMonth ?? '').trim();
  if (prevMonth && prevMonth >= currentMonth) {
    return false;
  }
  const prevClaimAt = input.lastCreatorClaimAtMs ?? 0;
  if (prevClaimAt > 0 && nowMs - prevClaimAt < CREATOR_CLAIM_COOLDOWN_MS) {
    return false;
  }
  return true;
}

export function getNextCreatorClaimDateText(input: {
  lastCreatorClaimMonth?: string;
  lastCreatorClaimAtMs?: number;
  nowMs?: number;
}): string {
  const nowMs = input.nowMs ?? Date.now();
  if (canClaimCreatorMonthlyStipend({ creatorTick: true, ...input, nowMs })) {
    return 'Available now';
  }
  const now = new Date(nowMs);
  const nextMonthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
  const cooldownReady =
    input.lastCreatorClaimAtMs && input.lastCreatorClaimAtMs > 0
      ? input.lastCreatorClaimAtMs + CREATOR_CLAIM_COOLDOWN_MS
      : nextMonthStart;
  const targetMs = Math.max(nextMonthStart, cooldownReady);
  return new Date(targetMs).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}
