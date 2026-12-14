import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canChangeUsername,
  canClaimOfficialHandle,
  formatClock,
  generateRoomCode,
  getStartingEloForEmail,
  isBootstrappedAdminEmail,
  parseTimeControl,
  sanitizeAvatarUrl,
  sanitizeChatMessage,
  validatePgnInput,
  validateUsername,
} from './validation';

test('validateUsername enforces length, allowed charset, and anti-impersonation rules', () => {
  assert.equal(validateUsername('GrandMaster_01').valid, true);
  assert.equal(validateUsername('GrandMaster_01').normalized, 'grandmaster_01');
  assert.equal(validateUsername('ab').valid, false);
  assert.equal(validateUsername('a'.repeat(21)).valid, false);
  assert.equal(validateUsername('bad name!').valid, false);
  assert.equal(validateUsername('Admin').valid, false);
  assert.equal(validateUsername('official_bot').valid, false);
  assert.equal(validateUsername('indchess').valid, false);
  assert.equal(validateUsername('IND_CHESS').valid, false);
  assert.equal(validateUsername('IND_CHESS', { allowOfficialHandle: true }).valid, true);
  assert.equal(validateUsername('IND_CHESS', { allowOfficialHandle: true }).normalized, 'ind_chess');
  assert.equal(isBootstrappedAdminEmail('ffonlypro@gmail.com'), true);
  assert.equal(isBootstrappedAdminEmail('lasthope.mr@gmail.com'), true);
  assert.equal(isBootstrappedAdminEmail('random@gmail.com'), false);
  assert.equal(canClaimOfficialHandle('ffonlypro@gmail.com'), true);
  assert.equal(getStartingEloForEmail('ffonlypro@gmail.com'), 1200);
  assert.equal(getStartingEloForEmail('FFONLYPRO@GMAIL.COM'), 1200);
  assert.equal(getStartingEloForEmail('lasthope.mr@gmail.com'), 400);
  assert.equal(getStartingEloForEmail('player@example.com'), 400);
  assert.equal(getStartingEloForEmail(null), 400);
});

test('canChangeUsername enforces 14-day cooldown', () => {
  const now = Date.UTC(2026, 11, 14);
  const twoDaysAgo = now - 2 * 24 * 60 * 60 * 1000;
  const fifteenDaysAgo = now - 15 * 24 * 60 * 60 * 1000;
  assert.equal(canChangeUsername(twoDaysAgo, now).allowed, false);
  assert.equal(canChangeUsername(twoDaysAgo, now).daysRemaining, 12);
  assert.equal(canChangeUsername(fifteenDaysAgo, now).allowed, true);
});

test('chat sanitization blocks empty, oversized, and link spam payloads', () => {
  assert.equal(sanitizeChatMessage('  Good game!  ').valid, true);
  assert.equal(sanitizeChatMessage('  Good game!  ').text, 'Good game!');
  assert.equal(sanitizeChatMessage('   ').valid, false);
  assert.equal(sanitizeChatMessage('Visit https://evil.example now').valid, false);
  assert.equal(sanitizeChatMessage('a'.repeat(281)).valid, false);
});

test('avatar sanitization blocks javascript:, html, and svg data schemes while allowing compact raster images', () => {
  assert.equal(sanitizeAvatarUrl('preset:queen'), 'preset:queen');
  assert.equal(sanitizeAvatarUrl('javascript:alert(1)'), 'preset:knight');
  assert.equal(sanitizeAvatarUrl('data:text/html,<script>'), 'preset:knight');
  assert.equal(sanitizeAvatarUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='), 'preset:knight');
  const safeJpeg = 'data:image/jpeg;base64,' + 'A'.repeat(64);
  assert.equal(sanitizeAvatarUrl(safeJpeg), safeJpeg);
  assert.equal(
    sanitizeAvatarUrl('https://lh3.googleusercontent.com/avatar.png'),
    'https://lh3.googleusercontent.com/avatar.png',
  );
});

test('PGN validation, time controls, room code, and clock formatting', () => {
  assert.equal(validatePgnInput('1. e4 e5 2. Nf3 Nc6').valid, true);
  assert.equal(validatePgnInput('1. e4 e9').valid, false);
  assert.deepEqual(parseTimeControl('5 + 3'), {
    label: '5+3',
    initialSeconds: 300,
    incrementSeconds: 3,
    isUnlimited: false,
  });
  assert.deepEqual(parseTimeControl('∞'), {
    label: '∞',
    initialSeconds: 0,
    incrementSeconds: 0,
    isUnlimited: true,
  });
  assert.deepEqual(parseTimeControl('infinity'), {
    label: '∞',
    initialSeconds: 0,
    incrementSeconds: 0,
    isUnlimited: true,
  });
  assert.match(generateRoomCode(), /^[A-Z0-9]{6}$/);
  assert.equal(formatClock(65000), '1:05');
  assert.equal(formatClock(4300), '0:04.3');
  assert.equal(formatClock(0, true), '∞');
});
