import { calculateEloDelta, type EloCalculationResult } from './elo';
import type { LocalGameRecord, PieceColor } from './types';

export const DISCONNECT_TIMEOUT_MS = 20_000;
export const ABANDON_CLAIM_SERVER_SKEW_MS = 1_500;
export const MAX_ABANDON_CLAIM_ATTEMPTS = 3;
export const RECONNECT_WINDOW_MS = 30_000;
export const DRAW_OFFER_COOLDOWN_MS = 30_000;
export const DRAW_OFFER_CLOCK_BUFFER_MS = 1_500;
export const SELF_FARM_IP_WINDOW_MS = 10 * 60 * 1000;
export const ONLINE_PRESENCE_STALE_MS = 90_000;
export const MATCHMAKING_TICKET_STALE_MS = 120_000;
export const PUBLIC_ROOM_STALE_MS = 20 * 60 * 1000;
export const LIVE_PUBLIC_GAME_STALE_MS = 45 * 60 * 1000;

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

/** Checks if the opponent has been disconnected for at least 20 seconds (with move-0 start grace) */
export function getOpponentDisconnectState(
  opponentLastSeenAtMs: number,
  nowMs: number,
  thresholdMs: number = DISCONNECT_TIMEOUT_MS,
  options?: { moveCount?: number; turnStartedAtMs?: number },
): { disconnected: boolean; elapsedMs: number; remainingSec: number } {
  if (!Number.isFinite(opponentLastSeenAtMs) || opponentLastSeenAtMs <= 0) {
    return { disconnected: false, elapsedMs: 0, remainingSec: Math.ceil(thresholdMs / 1000) };
  }
  const moveCount = options?.moveCount ?? 1;
  const turnStartedAtMs = options?.turnStartedAtMs ?? 0;
  // On move 0, enforce at least thresholdMs after match activation/turnStartedAt so slow/waiting hosts are never falsely forfeited upon join
  const effectiveBaselineMs =
    moveCount === 0 && Number.isFinite(turnStartedAtMs) && turnStartedAtMs > 0
      ? Math.max(opponentLastSeenAtMs, turnStartedAtMs)
      : opponentLastSeenAtMs;
  const elapsedMs = Math.max(0, nowMs - effectiveBaselineMs);
  const disconnected = elapsedMs >= thresholdMs;
  const remainingSec = Math.max(0, Math.ceil((thresholdMs - elapsedMs) / 1000));
  return { disconnected, elapsedMs, remainingSec };
}

/**
 * Combines server-timestamp disconnect evaluation with monotonic local observation timers
 * so skewed phone clocks or failed /api/client-fingerprint requests NEVER falsely show
 * "Opponent left — finalizing win..." or trigger premature abandonment claims at move 0.
 */
export function evaluateDisconnectWithLocalObservation(input: {
  opponentLastSeenAtMs: number;
  nowServerMs: number;
  moveCount: number;
  turnStartedAtMs: number;
  localObservedIdleMs: number;
  localMatchActiveElapsedMs: number;
  thresholdMs?: number;
}): { disconnected: boolean; elapsedMs: number; remainingSec: number } {
  const thresholdMs = input.thresholdMs ?? DISCONNECT_TIMEOUT_MS;
  const serverState = getOpponentDisconnectState(
    input.opponentLastSeenAtMs,
    input.nowServerMs,
    thresholdMs,
    {
      moveCount: input.moveCount,
      turnStartedAtMs: input.turnStartedAtMs,
    },
  );
  const safeLocalIdleMs = Math.max(0, Number.isFinite(input.localObservedIdleMs) ? input.localObservedIdleMs : 0);
  const safeLocalActiveMs = Math.max(
    0,
    Number.isFinite(input.localMatchActiveElapsedMs) ? input.localMatchActiveElapsedMs : 0,
  );
  const moveZeroGraceMs = input.moveCount === 0 ? Math.max(0, safeLocalActiveMs - 2000) : safeLocalIdleMs;
  const effectiveElapsedMs = Math.min(serverState.elapsedMs, safeLocalIdleMs, moveZeroGraceMs);
  const disconnected =
    serverState.disconnected &&
    safeLocalIdleMs >= thresholdMs &&
    (input.moveCount > 0 || safeLocalActiveMs >= thresholdMs + 2000);
  const remainingSec = Math.max(0, Math.ceil((thresholdMs - effectiveElapsedMs) / 1000));
  return { disconnected, elapsedMs: effectiveElapsedMs, remainingSec };
}

export type AbandonClaimOutcome = 'claimed' | 'not_ready' | 'permission_denied' | 'error';

export function shouldAttemptAbandonClaim(input: {
  disconnected: boolean;
  effectiveElapsedMs: number;
  nowMs: number;
  retryAfterMs: number;
  inFlight: boolean;
  attempts: number;
  terminalFailure: boolean;
  thresholdMs?: number;
  skewBufferMs?: number;
  maxAttempts?: number;
}): boolean {
  if (!input.disconnected || input.inFlight || input.terminalFailure) return false;
  if (input.nowMs < input.retryAfterMs) return false;
  const maxAttempts = input.maxAttempts ?? MAX_ABANDON_CLAIM_ATTEMPTS;
  if (input.attempts >= maxAttempts) return false;
  const thresholdMs = input.thresholdMs ?? DISCONNECT_TIMEOUT_MS;
  const skewMs = input.skewBufferMs ?? ABANDON_CLAIM_SERVER_SKEW_MS;
  return input.effectiveElapsedMs >= thresholdMs + skewMs;
}

export function resolveAbandonClaimAttemptResult(input: {
  outcome: AbandonClaimOutcome;
  previousAttempts: number;
  nowMs: number;
  maxAttempts?: number;
}): {
  done: boolean;
  terminalFailure: boolean;
  attempts: number;
  retryAfterMs: number;
} {
  const maxAttempts = input.maxAttempts ?? MAX_ABANDON_CLAIM_ATTEMPTS;
  if (input.outcome === 'claimed') {
    return { done: true, terminalFailure: false, attempts: input.previousAttempts, retryAfterMs: 0 };
  }
  if (input.outcome === 'permission_denied') {
    return { done: false, terminalFailure: true, attempts: input.previousAttempts + 1, retryAfterMs: 0 };
  }
  const attempts = input.outcome === 'not_ready' ? input.previousAttempts : input.previousAttempts + 1;
  if (attempts >= maxAttempts) {
    return { done: false, terminalFailure: true, attempts, retryAfterMs: 0 };
  }
  const backoffMs = Math.min(8_000, 2_000 * Math.max(1, attempts));
  return {
    done: false,
    terminalFailure: false,
    attempts,
    retryAfterMs: input.nowMs + backoffMs,
  };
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
  const hasDistinctKnownDevices =
    Boolean(input.deviceIdA) &&
    Boolean(input.deviceIdB) &&
    input.deviceIdA !== 'dev_ephemeral' &&
    input.deviceIdB !== 'dev_ephemeral' &&
    input.deviceIdA !== input.deviceIdB;

  if (!hasDistinctKnownDevices && input.ipHashA && input.ipHashB && input.ipHashA === input.ipHashB) {
    if (
      typeof input.recentSameIpMatchAtMs !== 'number' ||
      now - input.recentSameIpMatchAtMs <= SELF_FARM_IP_WINDOW_MS
    ) {
      return {
        allowedRated: false,
        code: 'same_ip_recent',
        reason: 'Rated match blocked: same network detected without distinct device verification.',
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
    if (
      extracted.startsWith('Join blocked') ||
      extracted.startsWith('Could not join') ||
      extracted.startsWith('Account setup blocked') ||
      extracted.startsWith('Could not finish setup')
    ) {
      return extracted;
    }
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

function extractTimestampMs(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (!val || typeof val !== 'object') return 0;
  const maybeTs = val as { toMillis?: () => number; seconds?: number };
  if (typeof maybeTs.toMillis === 'function') return maybeTs.toMillis();
  if (typeof maybeTs.seconds === 'number') return maybeTs.seconds * 1000;
  return 0;
}

/**
 * Evaluates true online presence by checking both the player's `isOnline` flag
 * and whether their `lastSeenAt` heartbeat is fresh within the staleness window.
 */
export function isPlayerOnline(
  isOnline: boolean | undefined,
  lastSeenAt: unknown,
  nowMs: number = Date.now(),
  staleMs: number = ONLINE_PRESENCE_STALE_MS,
): boolean {
  if (!isOnline) return false;
  const seenMs = extractTimestampMs(lastSeenAt);
  if (seenMs <= 0) return false;
  return nowMs - seenMs <= staleMs;
}

export interface WalletSnapshot {
  coins: number;
  gems: number;
  exp: number;
  lastDailyClaimDate: string;
}

export function toEpochMs(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (value && typeof (value as { toMillis?: () => number }).toMillis === 'function') {
    const ms = (value as { toMillis: () => number }).toMillis();
    return Number.isFinite(ms) ? ms : 0;
  }
  return 0;
}

/**
 * Applies public profile coins/gems (written by admin economy grants or creator stipends)
 * ONLY when that economy event happened strictly after the player's latest private wallet update.
 * Prevents spent coins/gems from snapping back to old admin-granted balances after purchases or hints.
 */
export function resolveEffectiveCloudPrivateWallet<
  T extends { walletCoins?: number; walletGems?: number; updatedAt?: unknown },
>(
  pub: { coins?: number; gems?: number; lastEconomyUpdate?: unknown } | null | undefined,
  priv: T | null | undefined,
): T | null | undefined {
  if (!pub?.lastEconomyUpdate) return priv;
  const hasPubCoins = typeof pub.coins === 'number' && Number.isFinite(pub.coins);
  const hasPubGems = typeof pub.gems === 'number' && Number.isFinite(pub.gems);
  if (!hasPubCoins && !hasPubGems) return priv;

  const pubEcoMs = toEpochMs(pub.lastEconomyUpdate);
  const privUpdatedMs = toEpochMs(priv?.updatedAt);
  if (priv && privUpdatedMs >= pubEcoMs) {
    return priv;
  }

  return {
    ...((priv ?? {}) as T),
    walletCoins: hasPubCoins ? Math.max(0, Math.floor(pub.coins!)) : priv?.walletCoins,
    walletGems: hasPubGems ? Math.max(0, Math.floor(pub.gems!)) : priv?.walletGems,
  };
}

/**
 * Resolves the authoritative balance for an admin economy mutation by preferring
 * userPrivate when its timestamp is strictly newer than users.lastEconomyUpdate.
 * Prevents stale public profile values from overwriting recent shop purchases.
 */
export function pickNewestWalletBalance(input: {
  publicBalance?: number | null;
  privateBalance?: number | null;
  lastEconomyUpdate?: unknown;
  privateUpdatedAt?: unknown;
}): number {
  const pubVal =
    typeof input.publicBalance === 'number' && Number.isFinite(input.publicBalance)
      ? Math.max(0, Math.floor(input.publicBalance))
      : null;
  const privVal =
    typeof input.privateBalance === 'number' && Number.isFinite(input.privateBalance)
      ? Math.max(0, Math.floor(input.privateBalance))
      : null;

  if (privVal !== null && toEpochMs(input.privateUpdatedAt) > toEpochMs(input.lastEconomyUpdate)) {
    return privVal;
  }
  if (pubVal !== null) return pubVal;
  return privVal ?? 0;
}

/**
 * Merges cloud userPrivate wallet state with local wallet state so daily rewards stay 1x/day
 * across reloads & devices, and cloud currency balances override stale guest caches.
 */
export function mergeCloudAndLocalWallet(
  localWallet: WalletSnapshot,
  cloud?: {
    walletCoins?: number;
    walletGems?: number;
    walletExp?: number;
    lastDailyClaimDate?: string;
  } | null,
  baselineExp: number = 0,
): { wallet: WalletSnapshot; needsCloudBackfill: boolean } {
  const safeDate = (d: unknown): string =>
    typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '';

  const localDate = safeDate(localWallet.lastDailyClaimDate);
  const cloudDate = safeDate(cloud?.lastDailyClaimDate);
  const mergedDate = cloudDate > localDate ? cloudDate : localDate;

  const hasCloudCoins = typeof cloud?.walletCoins === 'number' && Number.isFinite(cloud.walletCoins);
  const hasCloudGems = typeof cloud?.walletGems === 'number' && Number.isFinite(cloud.walletGems);
  const hasCloudExp = typeof cloud?.walletExp === 'number' && Number.isFinite(cloud.walletExp);

  const coins = hasCloudCoins
    ? Math.max(0, Math.floor(cloud!.walletCoins!))
    : Math.max(0, Math.floor(localWallet.coins));
  const gems = hasCloudGems
    ? Math.max(0, Math.floor(cloud!.walletGems!))
    : Math.max(0, Math.floor(localWallet.gems));
  const exp = Math.max(
    Math.max(0, Math.floor(baselineExp)),
    hasCloudExp ? Math.max(0, Math.floor(cloud!.walletExp!)) : Math.max(0, Math.floor(localWallet.exp)),
  );

  const needsCloudBackfill = Boolean(
    cloud && (!hasCloudCoins || !hasCloudGems || !hasCloudExp || (mergedDate && mergedDate !== cloudDate)),
  );

  return {
    wallet: {
      coins,
      gems,
      exp,
      lastDailyClaimDate: mergedDate,
    },
    needsCloudBackfill,
  };
}

export interface RoomFreshnessLike {
  visibility?: string;
  status?: string;
  whiteUid?: string;
  blackUid?: string;
  creatorUid?: string;
  participantUids?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

/**
 * Filters public waiting rooms to fresh open tables (<20m old, 1 empty seat, excluding own rooms),
 * sorted newest-first so 2-hour-old ghost rooms can never appear in the lobby.
 */
export function filterOpenPublicWaitingRooms<T extends RoomFreshnessLike>(
  rooms: T[],
  options?: { excludeUid?: string; nowMs?: number; staleMs?: number },
): T[] {
  const nowMs = options?.nowMs ?? Date.now();
  const staleMs = options?.staleMs ?? PUBLIC_ROOM_STALE_MS;
  const excludeUid = options?.excludeUid;

  return rooms
    .filter((g) => {
      if (g.visibility !== 'public' || g.status !== 'waiting') return false;
      const hasOpenSeat = !g.whiteUid || !g.blackUid;
      if (!hasOpenSeat) return false;
      if (
        excludeUid &&
        (g.creatorUid === excludeUid ||
          (Array.isArray(g.participantUids) && g.participantUids.includes(excludeUid)))
      ) {
        return false;
      }
      const freshMs = extractTimestampMs(g.updatedAt) || extractTimestampMs(g.createdAt);
      if (freshMs <= 0) return false;
      const ageMs = nowMs - freshMs;
      return ageMs >= -60_000 && ageMs <= staleMs;
    })
    .sort((a, b) => {
      const tb = extractTimestampMs(b.createdAt) || extractTimestampMs(b.updatedAt);
      const ta = extractTimestampMs(a.createdAt) || extractTimestampMs(a.updatedAt);
      return tb - ta;
    });
}

/**
 * Filters active public games shown in Home Live Boards so abandoned >45m matches disappear cleanly.
 */
export function filterFreshLivePublicGames<T extends RoomFreshnessLike>(
  games: T[],
  options?: { nowMs?: number; staleMs?: number },
): T[] {
  const nowMs = options?.nowMs ?? Date.now();
  const staleMs = options?.staleMs ?? LIVE_PUBLIC_GAME_STALE_MS;

  return games
    .filter((g) => {
      if (g.visibility !== 'public' || g.status !== 'active') return false;
      const freshMs = extractTimestampMs(g.updatedAt) || extractTimestampMs(g.createdAt);
      if (freshMs <= 0) return false;
      const ageMs = nowMs - freshMs;
      return ageMs >= -60_000 && ageMs <= staleMs;
    })
    .sort((a, b) => {
      const tb = extractTimestampMs(b.updatedAt) || extractTimestampMs(b.createdAt);
      const ta = extractTimestampMs(a.updatedAt) || extractTimestampMs(a.createdAt);
      return tb - ta;
    });
}

const LEGACY_SAFE_BOARD_THEMES = new Set([
  'forest',
  'walnut',
  'slate',
  'marble',
  'obsidian_gold',
  'sandstone',
]);

export function toLegacySafeBoardTheme(boardTheme: string): string {
  return LEGACY_SAFE_BOARD_THEMES.has(boardTheme) ? boardTheme : 'forest';
}

export interface OnboardingCoreProfileInput<TNow = unknown> {
  uid: string;
  username: string;
  usernameLower: string;
  displayName: string;
  avatar: string;
  avatarModerationStatus?: 'approved' | 'pending' | 'rejected';
  country: string;
  bio: string;
  startingElo: number;
  now: TNow;
}

/**
 * Builds the strictly required 24-key public profile document for initial account creation.
 * Omits optional fields (role, coins, gems, verified, daily streak fields) so signup succeeds
 * cleanly even against older deployed rulesets while keeping Owner/Dev verified ticks admin-only.
 */
export function buildOnboardingCorePublicProfile<TNow>(
  input: OnboardingCoreProfileInput<TNow>,
): Record<string, unknown> {
  const doc: Record<string, unknown> = {
    uid: input.uid,
    username: input.username,
    usernameLower: input.usernameLower,
    displayName: input.displayName,
    avatar: input.avatar,
    country: input.country,
    bio: input.bio,
    rating: input.startingElo,
    highestRating: input.startingElo,
    gamesPlayed: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    puzzleRating: input.startingElo,
    puzzleStreak: 0,
    puzzlesSolved: 0,
    showFriendsPublicly: true,
    allowChallenges: true,
    status: 'active',
    isOnline: true,
    lastSeenAt: input.now,
    usernameChangedAt: input.now,
    createdAt: input.now,
    updatedAt: input.now,
  };
  if (input.avatarModerationStatus === 'pending') {
    doc.avatarModerationStatus = 'pending';
  }
  return doc;
}

export interface OnboardingPrivateInput<TNow = unknown> {
  uid: string;
  email: string;
  theme: 'dark' | 'light';
  boardTheme: string;
  soundEnabled: boolean;
  showCoordinates: boolean;
  ownedShopItems?: string[];
  now: TNow;
}

/**
 * Builds the userPrivate document in either 'full' mode (includes wallet/shop fields)
 * or 'core' mode (strictly the 10 required fields + legacy-safe boardTheme fallback).
 */
export function buildOnboardingPrivateSettings<TNow>(
  input: OnboardingPrivateInput<TNow>,
  mode: 'full' | 'core',
): Record<string, unknown> {
  const base: Record<string, unknown> = {
    uid: input.uid,
    email: input.email.slice(0, 160),
    termsAccepted: true,
    theme: input.theme === 'light' ? 'light' : 'dark',
    boardTheme: mode === 'core' ? toLegacySafeBoardTheme(input.boardTheme) : input.boardTheme,
    soundEnabled: Boolean(input.soundEnabled),
    showCoordinates: Boolean(input.showCoordinates),
    blockedUids: [],
    createdAt: input.now,
    updatedAt: input.now,
  };
  if (mode === 'full') {
    base.showHintArrows = true;
    base.lastDailyClaimDate = '';
    base.walletCoins = 250;
    base.walletGems = 35;
    base.walletExp = 0;
    base.ownedShopItems = Array.isArray(input.ownedShopItems) ? input.ownedShopItems : [];
  }
  return base;
}

export interface NormalizedPlayerSearchQuery {
  raw: string;
  textLower: string;
  handleClean: string;
  valid: boolean;
  needsNameFallback: boolean;
}

export interface SearchablePlayerLike {
  uid: string;
  username?: string;
  usernameLower?: string;
  displayName?: string;
  verified?: boolean;
  rating?: number;
  status?: 'active' | 'suspended' | 'banned' | string;
}

/**
 * Normalizes a player search input from either a raw handle, "@handle", or display name.
 */
export function normalizePlayerSearchQuery(rawQuery: string): NormalizedPlayerSearchQuery {
  const raw = rawQuery.trim();
  const withoutLeadingAt = raw.replace(/^@+/, '').trim();
  const textLower = withoutLeadingAt.toLowerCase();
  const handleClean = textLower.replace(/[^a-z0-9_]/g, '');
  const valid = textLower.length >= 2 || handleClean.length >= 2;
  const isPureHandle = /^[a-z0-9_]+$/.test(textLower);
  return {
    raw,
    textLower,
    handleClean,
    valid,
    needsNameFallback: valid && !isPureHandle,
  };
}

/**
 * Returns true if a player matches the normalized query by username, usernameLower, or display name.
 */
export function matchesPlayerSearch(
  player: SearchablePlayerLike,
  query: NormalizedPlayerSearchQuery,
): boolean {
  if (!query.valid) return false;
  const unameLower = (player.usernameLower || player.username || '').toLowerCase();
  const displayLower = (player.displayName || '').toLowerCase();
  if (query.handleClean.length >= 2 && unameLower.includes(query.handleClean)) {
    return true;
  }
  if (query.textLower.length >= 2 && displayLower.includes(query.textLower)) {
    return true;
  }
  return false;
}

/**
 * Ranks player search matches: exact username > username prefix > display name match > verified > rating.
 */
export function sortPlayerSearchResults<T extends SearchablePlayerLike>(
  players: T[],
  query: NormalizedPlayerSearchQuery,
): T[] {
  const rank = (p: T): number => {
    const unameLower = (p.usernameLower || p.username || '').toLowerCase();
    const displayLower = (p.displayName || '').toLowerCase();
    if (query.handleClean && unameLower === query.handleClean) return 0;
    if (query.handleClean && unameLower.startsWith(query.handleClean)) return 1;
    if (query.textLower && displayLower === query.textLower) return 2;
    if (query.textLower && displayLower.startsWith(query.textLower)) return 3;
    if (query.handleClean && unameLower.includes(query.handleClean)) return 4;
    return 5;
  };
  return [...players].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      Number(Boolean(b.verified)) - Number(Boolean(a.verified)) ||
      (b.rating ?? 0) - (a.rating ?? 0),
  );
}

/**
 * Returns a human-readable account presence/status label for friend search rows.
 */
export function getPlayerSearchStatusLabel(
  status: string | undefined,
  isOnline: boolean | undefined,
  lastSeenAt: unknown,
  nowMs?: number,
): 'Online' | 'Offline' | 'Suspended' | 'Banned' {
  if (status === 'banned') return 'Banned';
  if (status === 'suspended') return 'Suspended';
  return isPlayerOnline(isOnline, lastSeenAt, nowMs) ? 'Online' : 'Offline';
}

