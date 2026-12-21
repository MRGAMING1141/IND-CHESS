import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyTicketMutationDoesNotChangeElo,
  applyUnbanToUserRecord,
  buildBannedActorId,
  canCreateTicketType,
  canReadTicket,
  canTransitionModerationStatus,
  checkAppealRateLimit24h,
  checkDailyTicketRateLimit5,
  computeTicketPriority,
  maskEmail,
  redactTicketForPublicLookup,
  validateEconomyMutation,
  validateSuspendExtension,
} from './ticketsLogic';

test('1) Cannot give or remove into negative balance', () => {
  const res = validateEconomyMutation({
    adminUid: 'admin_1',
    targetUid: 'user_2',
    currentBalance: 100,
    type: 'gems',
    action: 'remove',
    amount: 250,
    reason: 'Correction adjustment',
  });
  assert.equal(res.valid, false);
  assert.equal(res.error, 'Insufficient balance');
  assert.equal(res.newBalance, 100);

  const validAdd = validateEconomyMutation({
    adminUid: 'admin_1',
    targetUid: 'user_2',
    currentBalance: 100,
    type: 'gems',
    action: 'add',
    amount: 500,
    reason: 'Event Prize',
  });
  assert.equal(validAdd.valid, true);
  assert.equal(validAdd.newBalance, 600);
});

test('2) Admin cannot give coins or gems to self', () => {
  const res = validateEconomyMutation({
    adminUid: 'admin_1',
    targetUid: 'admin_1',
    currentBalance: 500,
    type: 'coins',
    action: 'add',
    amount: 1000,
    reason: 'Reward test',
  });
  assert.equal(res.valid, false);
  assert.match(res.error ?? '', /own account/i);
});

test('3) Banned user can create BANNED_APPEAL ticket (with or without login session)', () => {
  const loggedInBanned = canCreateTicketType({
    isSignedIn: true,
    userStatus: 'banned',
    type: 'BANNED_APPEAL',
  });
  assert.equal(loggedInBanned.allowed, true);

  const guestBanned = canCreateTicketType({
    isSignedIn: false,
    userStatus: 'banned',
    type: 'BANNED_APPEAL',
  });
  assert.equal(guestBanned.allowed, true);
});

test('4) Banned user cannot create BUG_REPORT, COLLAB, or DONATION tickets', () => {
  for (const type of ['BUG_REPORT', 'COLLAB', 'DONATION'] as const) {
    const res = canCreateTicketType({
      isSignedIn: true,
      userStatus: 'banned',
      type,
    });
    assert.equal(res.allowed, false, `Banned user must not create ${type}`);
  }
});

test('5) Normal user cannot read another users ticket', () => {
  const otherTicket = {
    userId: 'user_victim',
    email: 'victim@example.com',
    type: 'BUG_REPORT' as const,
  };
  assert.equal(canReadTicket({ uid: 'user_attacker', isAdmin: false }, otherTicket), false);
  assert.equal(canReadTicket({ uid: 'user_victim', isAdmin: false }, otherTicket), true);
  assert.equal(canReadTicket({ uid: 'admin_1', isAdmin: true }, otherTicket), true);
});

test('6) Unban clears status, reason, statusUntil, bannedAt, bannedBy cleanly', () => {
  const cleared = applyUnbanToUserRecord({
    uid: 'user_99',
    status: 'banned' as const,
    statusReason: 'Cheating violation',
    statusUntil: 1999999999,
    bannedAt: 1700000000,
    bannedBy: 'admin_1',
  });
  assert.equal(cleared.status, 'active');
  assert.equal(cleared.statusReason, null);
  assert.equal(cleared.statusUntil, null);
  assert.equal(cleared.bannedAt, null);
  assert.equal(cleared.bannedBy, null);

  assert.equal(canTransitionModerationStatus('banned', 'suspend').allowed, false);
  assert.equal(canTransitionModerationStatus('active', 'unban').allowed, false);
  assert.equal(canTransitionModerationStatus('banned', 'unban').allowed, true);

  const now = 1_700_000_000_000;
  assert.equal(
    validateSuspendExtension('suspended', now + 86_400_000, now + 5 * 86_400_000, now).valid,
    true,
  );
  assert.equal(
    validateSuspendExtension('suspended', now + 86_400_000, now + 40 * 86_400_000, now).valid,
    false,
  );
});

test('7) Rate limit blocks 2nd appeal within 24 hours', () => {
  const now = 1_750_000_000_000;
  const twoHoursAgo = now - 2 * 60 * 60 * 1000;
  const blocked = checkAppealRateLimit24h(twoHoursAgo, now);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.message, 'You already submitted appeal, wait 24h');

  const twentyFiveHoursAgo = now - 25 * 60 * 60 * 1000;
  const allowed = checkAppealRateLimit24h(twentyFiveHoursAgo, now);
  assert.equal(allowed.allowed, true);

  // Also check daily 5-ticket limit & auto priority & banned actor hash
  const overDaily = checkDailyTicketRateLimit5([now - 1000, now - 2000, now - 3000, now - 4000, now - 5000], now);
  assert.equal(overDaily.allowed, false);
  assert.equal(computeTicketPriority('BUG_REPORT', 'Missing ELO after win'), 'high');
  assert.equal(computeTicketPriority('BUG_REPORT', 'Board visual glitch'), 'normal');
  assert.match(buildBannedActorId('Test@Example.com'), /^banned_[a-f0-9]{32}$/);
});

test('8) ELO and match stats are never changed by ticket actions', () => {
  const profile = {
    rating: 1425,
    highestRating: 1490,
    gamesPlayed: 48,
    wins: 26,
    losses: 18,
    draws: 4,
  };
  const after = applyTicketMutationDoesNotChangeElo(profile, {
    type: 'BUG_REPORT',
    status: 'resolved',
    title: 'ELO bug report',
  });
  assert.deepEqual(after, profile);
});

test('9) Public appeal lookup masks email and strips sensitive fields', () => {
  assert.equal(maskEmail('player.one@gmail.com'), 'pl***@gmail.com');
  assert.equal(maskEmail('ab@example.org'), 'a*@example.org');
  assert.equal(maskEmail('x@example.org'), '*@example.org');
  assert.equal(maskEmail('not-an-email'), '');
  assert.equal(maskEmail(''), '');

  const redacted = redactTicketForPublicLookup({
    id: 'tkt_abc123',
    type: 'BANNED_APPEAL',
    userId: 'banned_deadbeef',
    email: 'secret.player@gmail.com',
    emailHash: '0123456789abcdef0123456789abcdef',
    username: 'secretplayer',
    title: 'Appeal review',
    description: 'Please review my suspension.',
    status: 'open',
    priority: 'high',
    adminReply: 'Under review',
    metadata: { deviceInfo: 'Desktop · Chrome · 1440x900' },
  });
  assert.ok(redacted);
  assert.equal(redacted.maskedEmail, 'se***@gmail.com');
  assert.equal('email' in redacted, false);
  assert.equal('emailHash' in redacted, false);
  assert.equal('userId' in redacted, false);
  assert.equal('metadata' in redacted, false);

  const nonAppeal = redactTicketForPublicLookup({
    id: 'tkt_bug1',
    type: 'BUG_REPORT',
    email: 'someone@gmail.com',
  });
  assert.equal(nonAppeal, null);
});
