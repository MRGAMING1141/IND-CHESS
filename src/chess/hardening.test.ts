import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ABANDON_CLAIM_SERVER_SKEW_MS,
  buildOnboardingCorePublicProfile,
  buildOnboardingPrivateSettings,
  canOfferDrawNow,
  capEngineBudgetForDevice,
  checkRatedSelfFarming,
  computeMatchEloDeltas,
  computeServerClockRemaining,
  DISCONNECT_TIMEOUT_MS,
  DRAW_OFFER_COOLDOWN_MS,
  formatReadableError,
  getLeaderboardWindowStartMs,
  getOpponentDisconnectState,
  getPlayerSearchStatusLabel,
  isPlayerOnline,
  matchesPlayerSearch,
  MAX_ABANDON_CLAIM_ATTEMPTS,
  mergeCloudAndLocalWallet,
  normalizePlayerSearchQuery,
  pickNewestWalletBalance,
  resolveAbandonClaimAttemptResult,
  resolveEffectiveCloudPrivateWallet,
  resolveLocalHistoryOutcome,
  shouldAttemptAbandonClaim,
  sortPlayerSearchResults,
  toLegacySafeBoardTheme,
} from './hardening';
import { canChangeUsername } from './validation';

test('server-timestamp clock computes accurate delta across background tab suspension and never goes negative', () => {
  const turnStart = 1_700_000_000_000;
  // Simulate 45s spent in a background tab when White had 30s left
  const res = computeServerClockRemaining({
    whiteTimeMs: 30_000,
    blackTimeMs: 60_000,
    turn: 'w',
    turnStartedAtMs: turnStart,
    nowMs: turnStart + 45_000,
    isActive: true,
    moveCount: 4,
    isUnlimited: false,
  });
  assert.equal(res.whiteMs, 0);
  assert.equal(res.blackMs, 60_000);
  assert.equal(res.flaggedSide, 'w');

  // Unlimited mode never flags and never decrements
  const inf = computeServerClockRemaining({
    whiteTimeMs: 0,
    blackTimeMs: 0,
    turn: 'w',
    turnStartedAtMs: turnStart,
    nowMs: turnStart + 999_000,
    isActive: true,
    moveCount: 10,
    isUnlimited: true,
  });
  assert.equal(inf.flaggedSide, null);
  assert.equal(inf.whiteMs, 0);
});

test('disconnect detection triggers at 20 seconds and enforces move-0 start grace', () => {
  const seenAt = 1_700_000_000_000;
  const before = getOpponentDisconnectState(seenAt, seenAt + 19_500);
  assert.equal(before.disconnected, false);
  assert.equal(before.remainingSec, 1);

  const atLimit = getOpponentDisconnectState(seenAt, seenAt + DISCONNECT_TIMEOUT_MS);
  assert.equal(atLimit.disconnected, true);
  assert.equal(atLimit.remainingSec, 0);

  // If host created waiting room 45s earlier and guest joined 2s ago (moveCount 0), must NOT disconnect
  const moveZeroGrace = getOpponentDisconnectState(seenAt, seenAt + 45_000, DISCONNECT_TIMEOUT_MS, {
    moveCount: 0,
    turnStartedAtMs: seenAt + 43_000,
  });
  assert.equal(moveZeroGrace.disconnected, false);
  assert.equal(moveZeroGrace.remainingSec, 18);
});

test('draw offer allows only 1 pending offer and enforces 30s cooldown', () => {
  const created = 1_700_000_000_000;
  // First offer allowed
  assert.equal(canOfferDrawNow('', created, created, created + 5_000).allowed, true);
  // Pending offer blocks second offer
  assert.equal(canOfferDrawNow('uid_a', created + 5_000, created, created + 10_000).allowed, false);
  // After decline, blocked inside 30s cooldown
  const insideCooldown = canOfferDrawNow('', created + 5_000, created, created + 20_000);
  assert.equal(insideCooldown.allowed, false);
  assert.equal(insideCooldown.cooldownRemainingSec, 15);
  // Allowed once 30s elapsed
  const afterCooldown = canOfferDrawNow('', created + 5_000, created, created + 5_000 + DRAW_OFFER_COOLDOWN_MS);
  assert.equal(afterCooldown.allowed, true);
});

test('anti-self-farming blocks same UID, same device, or shared IP with unverified device, while allowing distinct devices on hotspot', () => {
  assert.equal(
    checkRatedSelfFarming({ rated: true, uidA: 'u1', uidB: 'u1' }).code,
    'same_uid',
  );
  assert.equal(
    checkRatedSelfFarming({ rated: true, uidA: 'u1', uidB: 'u2', deviceIdA: 'dev_1', deviceIdB: 'dev_1' }).code,
    'same_device',
  );
  // Distinct persistent devices on the same Wi-Fi/mobile hotspot are allowed to play rated matches
  assert.equal(
    checkRatedSelfFarming({
      rated: true,
      uidA: 'u1',
      uidB: 'u2',
      deviceIdA: 'dev_1',
      deviceIdB: 'dev_2',
      ipHashA: 'hash_abc',
      ipHashB: 'hash_abc',
    }).allowedRated,
    true,
  );
  // Ephemeral/missing device IDs on the same IP remain blocked
  assert.equal(
    checkRatedSelfFarming({
      rated: true,
      uidA: 'u1',
      uidB: 'u2',
      deviceIdA: 'dev_ephemeral',
      deviceIdB: 'dev_2',
      ipHashA: 'hash_abc',
      ipHashB: 'hash_abc',
    }).code,
    'same_ip_recent',
  );
  // Casual games are always allowed (0 ELO)
  assert.equal(
    checkRatedSelfFarming({ rated: false, uidA: 'u1', uidB: 'u2', deviceIdA: 'dev_1', deviceIdB: 'dev_1' }).allowedRated,
    true,
  );
});

test('leaderboard UTC weekly and monthly reset boundaries calculate deterministically', () => {
  // Wednesday, 2026-05-13 15:30:00 UTC
  const sampleMs = Date.UTC(2026, 4, 13, 15, 30, 0);
  assert.equal(getLeaderboardWindowStartMs('global', sampleMs), null);
  // Monday 2026-05-11 00:00:00 UTC
  assert.equal(getLeaderboardWindowStartMs('weekly', sampleMs), Date.UTC(2026, 4, 11, 0, 0, 0));
  // 1st of May 2026 00:00:00 UTC
  assert.equal(getLeaderboardWindowStartMs('monthly', sampleMs), Date.UTC(2026, 4, 1, 0, 0, 0));
});

test('14-day username change cooldown enforces exact day boundary', () => {
  const start = 1_700_000_000_000;
  const dayMs = 24 * 60 * 60 * 1000;
  assert.equal(canChangeUsername(start, start + 13 * dayMs).allowed, false);
  assert.equal(canChangeUsername(start, start + 14 * dayMs).allowed, true);
});

test('low-end mobile engine budget caps time and search depth', () => {
  const mobile = capEngineBudgetForDevice(2000, 5, 4, 3, true);
  assert.equal(mobile.capped, true);
  assert.ok(mobile.timeLimitMs <= 850);
  assert.ok((mobile.maxDepth ?? 99) <= 3);

  const desktop = capEngineBudgetForDevice(1500, 4, 8, 16, false);
  assert.equal(desktop.capped, false);
  assert.equal(desktop.timeLimitMs, 1500);
  assert.equal(desktop.maxDepth, 4);
});

test('formatReadableError strips raw Firestore auth JSON blobs into user-friendly text', () => {
  const rawBlob = JSON.stringify({
    error: 'Missing or insufficient permissions.',
    operationType: 'update',
    path: 'games/abc',
    authInfo: { userId: 'u1', email: 'test@example.com' },
  });
  const msg = formatReadableError(new Error(rawBlob));
  assert.equal(msg.includes('authInfo'), false);
  assert.equal(msg.includes('userId'), false);
  assert.match(msg, /permissions/i);
  assert.equal(formatReadableError('Room code not found.'), 'Room code not found.');
  const joinDiag =
    'Join blocked by Firestore (permission-denied · room=waiting · rated=no · seat=black · auth=ok).';
  assert.equal(formatReadableError(joinDiag), joinDiag);
  const authExpired =
    'Could not join room: your sign-in session expired. Please sign out and sign in again.';
  assert.equal(formatReadableError(authExpired), authExpired);
  const setupDiag =
    'Account setup blocked by Firestore (permission-denied · step=profile · auth=ok · emailVerified=yes).';
  assert.equal(formatReadableError(setupDiag), setupDiag);
});

test('computeMatchEloDeltas applies gamesPlayed K-factor to caller actual color', () => {
  const asBlack = computeMatchEloDeltas({
    whiteRating: 1200,
    blackRating: 1200,
    myGamesPlayed: 50,
    myUid: 'black_uid',
    whiteUid: 'white_uid',
    blackUid: 'black_uid',
    result: '0-1',
  });
  // White has default K=40 (15 games), Black has K=24 (50 games)
  assert.equal(asBlack.blackDelta, 12);
  assert.equal(asBlack.whiteDelta, -20);
});

test('resolveLocalHistoryOutcome determines win/loss accurately when human plays Black', () => {
  assert.equal(
    resolveLocalHistoryOutcome(
      { mode: 'ai', whiteName: 'IND Bot (400 ELO)', blackName: 'TMVH', result: '0-1' },
      'TMVH',
    ),
    'win',
  );
  assert.equal(
    resolveLocalHistoryOutcome(
      { mode: 'ai', whiteName: 'IND Bot (400 ELO)', blackName: 'You', result: '1-0' },
      undefined,
    ),
    'loss',
  );
  assert.equal(
    resolveLocalHistoryOutcome(
      { mode: 'local', whiteName: 'White', blackName: 'Black', result: '1-0' },
      'TMVH',
    ),
    'other',
  );
});

test('isPlayerOnline requires non-missing fresh heartbeat within 90s and active isOnline flag', () => {
  const now = 1_700_000_000_000;
  assert.equal(isPlayerOnline(false, { toMillis: () => now - 5_000 }, now), false);
  assert.equal(isPlayerOnline(true, null, now), false);
  assert.equal(isPlayerOnline(true, undefined, now), false);
  assert.equal(isPlayerOnline(true, { toMillis: () => now - 60_000 }, now), true);
  assert.equal(isPlayerOnline(true, { toMillis: () => now - 95_000 }, now), false);
});

test('mergeCloudAndLocalWallet keeps latest daily claim date and prefers cloud currency when present', () => {
  const res = mergeCloudAndLocalWallet(
    { coins: 120, gems: 20, exp: 50, lastDailyClaimDate: '2026-12-15' },
    { walletCoins: 300, walletGems: 45, walletExp: 180, lastDailyClaimDate: '2026-12-16' },
    90,
  );
  assert.equal(res.wallet.coins, 300);
  assert.equal(res.wallet.gems, 45);
  assert.equal(res.wallet.exp, 180);
  assert.equal(res.wallet.lastDailyClaimDate, '2026-12-16');
  assert.equal(res.needsCloudBackfill, false);

  const backfill = mergeCloudAndLocalWallet(
    { coins: 150, gems: 25, exp: 70, lastDailyClaimDate: '2026-12-16' },
    { lastDailyClaimDate: '' },
    40,
  );
  assert.equal(backfill.wallet.coins, 150);
  assert.equal(backfill.wallet.lastDailyClaimDate, '2026-12-16');
  assert.equal(backfill.needsCloudBackfill, true);
});

test('abandonment claim waits for server skew buffer, stops immediately on permission denial, and caps retries', () => {
  const now = 1_700_000_000_000;
  // Exactly 20.0s is too early because server clock skew could reject tx (< 20s on server)
  assert.equal(
    shouldAttemptAbandonClaim({
      disconnected: true,
      effectiveElapsedMs: DISCONNECT_TIMEOUT_MS,
      nowMs: now,
      retryAfterMs: 0,
      inFlight: false,
      attempts: 0,
      terminalFailure: false,
    }),
    false,
  );
  // Allowed once skew buffer elapses
  assert.equal(
    shouldAttemptAbandonClaim({
      disconnected: true,
      effectiveElapsedMs: DISCONNECT_TIMEOUT_MS + ABANDON_CLAIM_SERVER_SKEW_MS,
      nowMs: now,
      retryAfterMs: 0,
      inFlight: false,
      attempts: 0,
      terminalFailure: false,
    }),
    true,
  );

  // Permission denied immediately marks terminalFailure so UI never loops forever
  const denied = resolveAbandonClaimAttemptResult({
    outcome: 'permission_denied',
    previousAttempts: 0,
    nowMs: now,
  });
  assert.equal(denied.terminalFailure, true);
  assert.equal(
    shouldAttemptAbandonClaim({
      disconnected: true,
      effectiveElapsedMs: DISCONNECT_TIMEOUT_MS + 5_000,
      nowMs: now + 10_000,
      retryAfterMs: denied.retryAfterMs,
      inFlight: false,
      attempts: denied.attempts,
      terminalFailure: denied.terminalFailure,
    }),
    false,
  );

  // Transient error caps cleanly after MAX_ABANDON_CLAIM_ATTEMPTS
  const capped = resolveAbandonClaimAttemptResult({
    outcome: 'error',
    previousAttempts: MAX_ABANDON_CLAIM_ATTEMPTS - 1,
    nowMs: now,
  });
  assert.equal(capped.terminalFailure, true);
});

test('buildOnboardingCorePublicProfile emits strictly the 24 required fields and omits role, coins, gems, and verified', () => {
  const doc = buildOnboardingCorePublicProfile({
    uid: 'u123',
    username: 'Player_One',
    usernameLower: 'player_one',
    displayName: 'Player One',
    avatar: 'preset:knight',
    avatarModerationStatus: 'approved',
    country: 'IN',
    bio: 'Hello chess',
    startingElo: 400,
    now: 'SERVER_TS',
  });
  assert.equal(Object.keys(doc).length, 24);
  assert.equal('role' in doc, false);
  assert.equal('coins' in doc, false);
  assert.equal('gems' in doc, false);
  assert.equal('verified' in doc, false);
  assert.equal('avatarModerationStatus' in doc, false);
  assert.equal('dailyPuzzleStreak' in doc, false);

  const pendingDoc = buildOnboardingCorePublicProfile({
    uid: 'u124',
    username: 'PhotoUser',
    usernameLower: 'photouser',
    displayName: 'Photo User',
    avatar: 'data:image/jpeg;base64,abc',
    avatarModerationStatus: 'pending',
    country: 'IN',
    bio: '',
    startingElo: 400,
    now: 'SERVER_TS',
  });
  assert.equal(pendingDoc.avatarModerationStatus, 'pending');
  assert.equal(Object.keys(pendingDoc).length, 25);
});

test('buildOnboardingPrivateSettings emits core 10 keys with legacy-safe boardTheme fallback', () => {
  assert.equal(toLegacySafeBoardTheme('reel_pink'), 'forest');
  assert.equal(toLegacySafeBoardTheme('cherry_blossom'), 'forest');
  assert.equal(toLegacySafeBoardTheme('walnut'), 'walnut');

  const core = buildOnboardingPrivateSettings(
    {
      uid: 'u123',
      email: 'test@example.com',
      theme: 'dark',
      boardTheme: 'reel_pink',
      soundEnabled: true,
      showCoordinates: true,
      ownedShopItems: ['board:forest'],
      now: 'SERVER_TS',
    },
    'core',
  );
  assert.equal(Object.keys(core).length, 10);
  assert.equal(core.boardTheme, 'forest');
  assert.equal('walletCoins' in core, false);
  assert.equal('ownedShopItems' in core, false);

  const full = buildOnboardingPrivateSettings(
    {
      uid: 'u123',
      email: 'test@example.com',
      theme: 'light',
      boardTheme: 'reel_pink',
      soundEnabled: false,
      showCoordinates: false,
      ownedShopItems: ['board:forest'],
      now: 'SERVER_TS',
    },
    'full',
  );
  assert.equal(full.boardTheme, 'reel_pink');
  assert.equal(full.walletCoins, 250);
  assert.equal(full.walletGems, 35);
  assert.equal(full.walletExp, 0);
});

test('resolveEffectiveCloudPrivateWallet preserves deducted balance after admin coin grant', () => {
  const adminGrantAt = 1_700_000_000_000;
  const purchaseAt = adminGrantAt + 5_000;

  // Player received 10k coins, then bought items down to 6,500 coins
  const afterPurchase = resolveEffectiveCloudPrivateWallet(
    { coins: 10_000, gems: 500, lastEconomyUpdate: { toMillis: () => adminGrantAt } },
    { walletCoins: 6_500, walletGems: 475, updatedAt: { toMillis: () => purchaseAt } },
  );
  assert.equal(afterPurchase?.walletCoins, 6_500);
  assert.equal(afterPurchase?.walletGems, 475);

  // Same timestamp also preserves private wallet (admin tx writes both docs with same serverTimestamp)
  const sameTs = resolveEffectiveCloudPrivateWallet(
    { coins: 10_000, gems: 500, lastEconomyUpdate: { toMillis: () => adminGrantAt } },
    { walletCoins: 8_900, walletGems: 500, updatedAt: { toMillis: () => adminGrantAt } },
  );
  assert.equal(sameTs?.walletCoins, 8_900);

  // A strictly newer admin economy update overrides stale private wallet
  const newerGrantAt = purchaseAt + 10_000;
  const afterNewGrant = resolveEffectiveCloudPrivateWallet(
    { coins: 15_000, gems: 600, lastEconomyUpdate: { toMillis: () => newerGrantAt } },
    { walletCoins: 6_500, walletGems: 475, updatedAt: { toMillis: () => purchaseAt } },
  );
  assert.equal(afterNewGrant?.walletCoins, 15_000);
  assert.equal(afterNewGrant?.walletGems, 600);
});

test('pickNewestWalletBalance prefers newer private wallet over stale public profile balance', () => {
  const adminGrantAt = 1_700_000_000_000;
  const spentAt = adminGrantAt + 4_000;

  assert.equal(
    pickNewestWalletBalance({
      publicBalance: 10_000,
      privateBalance: 6_200,
      lastEconomyUpdate: { toMillis: () => adminGrantAt },
      privateUpdatedAt: { toMillis: () => spentAt },
    }),
    6_200,
  );

  // If public grant is strictly newer than private update, keep public value
  assert.equal(
    pickNewestWalletBalance({
      publicBalance: 12_000,
      privateBalance: 6_200,
      lastEconomyUpdate: { toMillis: () => spentAt + 5_000 },
      privateUpdatedAt: { toMillis: () => spentAt },
    }),
    12_000,
  );

  // Handles missing public or private balances cleanly and never returns negative values
  assert.equal(pickNewestWalletBalance({ publicBalance: -50, privateBalance: null }), 0);
  assert.equal(pickNewestWalletBalance({ publicBalance: undefined, privateBalance: 350 }), 350);
  assert.equal(pickNewestWalletBalance({}), 0);
});

test('player search helpers handle @handles, display names, substrings, ranking, and status labels', () => {
  const handleQ = normalizePlayerSearchQuery('  @MR_GAMING1141  ');
  assert.equal(handleQ.valid, true);
  assert.equal(handleQ.handleClean, 'mr_gaming1141');
  assert.equal(handleQ.needsNameFallback, false);

  const nameQ = normalizePlayerSearchQuery('MR Gaming');
  assert.equal(nameQ.valid, true);
  assert.equal(nameQ.textLower, 'mr gaming');
  assert.equal(nameQ.needsNameFallback, true);

  assert.equal(normalizePlayerSearchQuery('@').valid, false);
  assert.equal(normalizePlayerSearchQuery('a').valid, false);

  const players = [
    { uid: '1', username: 'Gaming_Pro', usernameLower: 'gaming_pro', displayName: 'Pro', rating: 1500, verified: false },
    { uid: '2', username: 'MR_GAMING1141', usernameLower: 'mr_gaming1141', displayName: 'MR Gaming', rating: 900, verified: false },
    { uid: '3', username: 'mr_gaming_alt', usernameLower: 'mr_gaming_alt', displayName: 'Alt', rating: 1800, verified: true },
  ];

  const subQ = normalizePlayerSearchQuery('gaming');
  assert.equal(matchesPlayerSearch(players[0], subQ), true);
  assert.equal(matchesPlayerSearch(players[1], subQ), true);
  assert.equal(matchesPlayerSearch(players[2], subQ), true);

  const ranked = sortPlayerSearchResults(players, handleQ);
  assert.equal(ranked[0].uid, '2');

  const rankedPrefix = sortPlayerSearchResults(players, normalizePlayerSearchQuery('mr_gaming'));
  assert.equal(rankedPrefix[0].uid, '3');

  const now = 1_700_000_000_000;
  assert.equal(getPlayerSearchStatusLabel('banned', true, now, now), 'Banned');
  assert.equal(getPlayerSearchStatusLabel('suspended', true, now, now), 'Suspended');
  assert.equal(getPlayerSearchStatusLabel('active', true, now - 10_000, now), 'Online');
  assert.equal(getPlayerSearchStatusLabel('active', false, now - 10_000, now), 'Offline');
  assert.equal(getPlayerSearchStatusLabel(undefined, false, now - 200_000, now), 'Offline');
});


