import { calculateEloDelta, type EloCalculationResult } from './elo';
import type { LocalGameRecord, PieceColor } from './types';

export const DISCONNECT_TIMEOUT_MS = 20_000;
export const RECONNECT_WINDOW_MS = 30_000;
export const DRAW_OFFER_COOLDOWN_MS = 30_000;
export const DRAW_OFFER_CLOCK_BUFFER_MS = 1_500;
export const SELF_FARM_IP_WINDOW_MS = 10 * 60 * 1000;

export interface ServerClockInput {
  whiteTimeMs: number;
  blackTimeMs: number;
  turn: PieceColor;
  turnStartedAtMs: number;
  nowMs: number;
  isActive: boolean;
  moveCount: number;
  isUnlimited: boolean;
}

export interface ServerClockResult {
  whiteMs: number;
  blackMs: number;
  flaggedSide: PieceColor | null;
}

/**
 * Computes exact remaining clocks using server timestamp delta (works accurately even in background tabs).
 * Clocks are strictly clamped at >= 0 and never go negative.
 */
export function computeServerClockRemaining(input: ServerClockInput): ServerClockResult {
  const baseWhite = Math.max(0, Math.round(input.whiteTimeMs));
  const baseBlack = Math.max(0, Math.round(input.blackTimeMs));

  if (input.isUnlimited || !input.isActive || input.moveCount <= 0 || input.turnStartedAtMs <= 0) {
    return { whiteMs: baseWhite, blackMs: baseBlack, flaggedSide: null };
  }

  const elapsedMs = Math.max(0, input.nowMs - input.turnStartedAtMs);
  if (input.turn === 'w') {
    const whiteMs = Math.max(0, baseWhite - elapsedMs);
    return {
      whiteMs,
      blackMs: baseBlack,
      flaggedSide: whiteMs === 0 ? 'w' : null,
    };
  }

  const blackMs = Math.max(0, baseBlack - elapsedMs);
  return {
    whiteMs: baseWhite,
    blackMs,
    flaggedSide: blackMs === 0 ? 'b' : null,
  };
}

/** Checks if the opponent has been disconnected for at least 20 seconds */
export function getOpponentDisconnectState(
  opponentLastSeenAtMs: number,
  nowMs: number,
  thresholdMs: number = DISCONNECT_TIMEOUT_MS,
): { disconnected: boolean; elapsedMs: number; remainingSec: number } {
  if (!Number.isFinite(opponentLastSeenAtMs) || opponentLastSeenAtMs <= 0) {
    return { disconnected: false, elapsedMs: 0, remainingSec: Math.ceil(thresholdMs / 1000) };
  }
  const elapsedMs = Math.max(0, nowMs - opponentLastSeenAtMs);
  const disconnected = elapsedMs >= thresholdMs;
  const remainingSec = Math.max(0, Math.ceil((thresholdMs - elapsedMs) / 1000));
  return { disconnected, elapsedMs, remainingSec };
}

/** Enforces 1 pending draw offer at a time + 30-second cooldown between draw offers */
export function canOfferDrawNow(
  existingDrawOfferBy: string,
  lastDrawOfferAtMs: number,
  gameCreatedAtMs: number,
  nowMs: number,
): { allowed: boolean; cooldownRemainingSec: number; reason?: string } {
  if (existingDrawOfferBy) {
    return {
      allowed: false,
      cooldownRemainingSec: 0,
      reason: 'A draw offer is already pending.',
    };
  }
  if (lastDrawOfferAtMs > 0 && lastDrawOfferAtMs > gameCreatedAtMs) {
    const elapsed = Math.max(0, nowMs - lastDrawOfferAtMs);
    if (elapsed < DRAW_OFFER_COOLDOWN_MS) {
      const rem = Math.ceil((DRAW_OFFER_COOLDOWN_MS - elapsed) / 1000);
      return {
        allowed: false,
        cooldownRemainingSec: rem,
        reason: `Wait ${rem}s before offering another draw.`,
      };
    }
  }
  return { allowed: true, cooldownRemainingSec: 0 };
}

export interface AntiFarmCheckInput {
  rated: boolean;
  uidA: string;
  uidB: string;
  deviceIdA?: string;
  deviceIdB?: string;
  ipHashA?: string;
  ipHashB?: string;
  recentSameIpMatchAtMs?: number;
  nowMs?: number;
}

export interface AntiFarmCheckResult {
  allowedRated: boolean;
  reason?: string;
  code?: 'same_uid' | 'same_device' | 'same_ip_recent';
}

/** Prevents rated self-farming across same UID, same device ID, or same IP hash within 10 minutes */
export function checkRatedSelfFarming(input: AntiFarmCheckInput): AntiFarmCheckResult {
  if (!input.rated) {
    return { allowedRated: true };
  }
  if (input.uidA && input.uidB && input.uidA === input.uidB) {
    return {
      allowedRated: false,
      code: 'same_uid',
      reason: 'Rated games cannot be played against your own account.',
    };
  }
  if (
    input.deviceIdA &&
    input.deviceIdB &&
    input.deviceIdA !== 'dev_ephemeral' &&
    input.deviceIdA === input.deviceIdB
  ) {
    return {
      allowedRated: false,
      code: 'same_device',
      reason: 'Rated match blocked: both players are using the same device.',
    };
  }
  const now = input.nowMs ?? Date.now();
  if (input.ipHashA && input.ipHashB && input.ipHashA === input.ipHashB) {
    if (
      typeof input.recentSameIpMatchAtMs !== 'number' ||
      now - input.recentSameIpMatchAtMs <= SELF_FARM_IP_WINDOW_MS
    ) {
      return {
        allowedRated: false,
        code: 'same_ip_recent',
        reason: 'Rated match blocked: same network detected within the last 10 minutes.',
      };
    }
  }
  return { allowedRated: true };
}

/** Computes timestamp boundaries for automatic UTC Weekly (Monday 00:00 UTC) and Monthly (1st 00:00 UTC) leaderboard resets */
export function getLeaderboardWindowStartMs(
  scope: 'global' | 'weekly' | 'monthly' | 'country',
  nowMs: number = Date.now(),
): number | null {
  if (scope === 'global' || scope === 'country') return null;
  const d = new Date(nowMs);
  if (scope === 'monthly') {
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1, 0, 0, 0, 0);
  }
  // Weekly: Monday 00:00:00 UTC
  const utcDay = d.getUTCDay(); // 0 = Sun, 1 = Mon, ...
  const daysSinceMonday = (utcDay + 6) % 7;
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - daysSinceMonday, 0, 0, 0, 0);
}

/** Caps engine search depth and thinking budget on low-end mobile hardware so the UI stays fluid */
export function capEngineBudgetForDevice(
  requestedTimeMs: number,
  requestedMaxDepth: number | undefined,
  hardwareConcurrency?: number,
  deviceMemoryGb?: number,
  isTouchMobile?: boolean,
): { timeLimitMs: number; maxDepth: number | undefined; capped: boolean } {
  const safeTime = Math.max(120, Math.min(3000, Math.round(requestedTimeMs)));
  const lowCores = typeof hardwareConcurrency === 'number' && hardwareConcurrency > 0 && hardwareConcurrency <= 4;
  const lowMem = typeof deviceMemoryGb === 'number' && deviceMemoryGb > 0 && deviceMemoryGb <= 4;
  const isLowEnd = Boolean(lowCores || lowMem || isTouchMobile);

  if (!isLowEnd) {
    return { timeLimitMs: safeTime, maxDepth: requestedMaxDepth, capped: false };
  }

  const cappedTime = Math.min(safeTime, 850);
  const cappedDepth =
    typeof requestedMaxDepth === 'number' ? Math.min(requestedMaxDepth, 3) : 3;
  return {
    timeLimitMs: cappedTime,
    maxDepth: cappedDepth,
    capped: cappedTime < safeTime || cappedDepth !== requestedMaxDepth,
  };
}

/**
 * Extracts a clean, user-friendly error message without exposing raw Firestore authInfo JSON blobs in the UI.
 */
export function formatReadableError(
  errorOrText: unknown,
  fallback: string = 'Something went wrong. Please try again.',
): string {
  const raw =
    typeof errorOrText === 'string'
      ? errorOrText
      : errorOrText instanceof Error
        ? errorOrText.message
        : '';

  const trimmed = raw.trim();
  if (!trimmed) return fallback;

  let extracted = trimmed;
  if (trimmed.startsWith('{') && trimmed.includes('"error"')) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: unknown };
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        extracted = parsed.error.trim();
      }
    } catch {
      // Fallback to raw text check below
    }
  }

  if (
    extracted.includes('Missing or insufficient permissions') ||
    extracted.includes('permission-denied')
  ) {
    return 'Action unavailable due to match or account permissions. Try refreshing or check room status.';
  }

  return extracted;
}

/**
 * Computes ELO deltas while assigning the caller's gamesPlayed count to their actual color (White vs Black).
 */
export function computeMatchEloDeltas(input: {
  whiteRating: number;
  blackRating: number;
  myGamesPlayed: number;
  myUid: string;
  whiteUid: string;
  blackUid: string;
  result: '1-0' | '0-1' | '1/2-1/2';
}): EloCalculationResult {
  const amWhite = input.myUid === input.whiteUid;
  const amBlack = input.myUid === input.blackUid;
  const whiteGames = amWhite ? input.myGamesPlayed : 15;
  const blackGames = amBlack ? input.myGamesPlayed : 15;
  return calculateEloDelta(
    input.whiteRating,
    input.blackRating,
    whiteGames,
    blackGames,
    input.result,
  );
}

/**
 * Resolves win / loss / draw / other accurately for local games, including when the user played Black against a bot.
 */
export function resolveLocalHistoryOutcome(
  rec: Pick<LocalGameRecord, 'mode' | 'whiteName' | 'blackName' | 'result'>,
  myUsername?: string,
): 'win' | 'loss' | 'draw' | 'other' {
  if (rec.result === '1/2-1/2') return 'draw';
  if (rec.result === '*') return 'other';
  if (rec.mode === 'ai_vs_ai' || rec.mode === 'local') return 'other';

  const isBotName = (name: string) =>
    name.startsWith('IND Bot') || name.startsWith('IND Engine') || name.startsWith('Engine (');
  const meLower = myUsername?.trim().toLowerCase();
  const wLower = rec.whiteName.trim().toLowerCase();
  const bLower = rec.blackName.trim().toLowerCase();

  let userIsWhite: boolean | null = null;
  if (meLower && wLower === meLower && bLower !== meLower) userIsWhite = true;
  else if (meLower && bLower === meLower && wLower !== meLower) userIsWhite = false;
  else if (rec.whiteName === 'You' && rec.blackName !== 'You') userIsWhite = true;
  else if (rec.blackName === 'You' && rec.whiteName !== 'You') userIsWhite = false;
  else if (isBotName(rec.blackName) && !isBotName(rec.whiteName)) userIsWhite = true;
  else if (isBotName(rec.whiteName) && !isBotName(rec.blackName)) userIsWhite = false;

  if (userIsWhite === null) return 'other';
  if (userIsWhite) return rec.result === '1-0' ? 'win' : 'loss';
  return rec.result === '0-1' ? 'win' : 'loss';
}
