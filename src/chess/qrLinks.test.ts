import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildChallengeQrUrl,
  buildFriendQrUrl,
  parseQrDeepLink,
  sanitizeRoomCode,
  sanitizeUsernameHandle,
} from './qrLinks.ts';

describe('qrLinks helpers', () => {
  it('builds and parses Friend QR deep links cleanly', () => {
    const url = buildFriendQrUrl('https://indchess.vercel.app', '/', '@GrandMaster_01');
    assert.equal(url, 'https://indchess.vercel.app/?addFriend=grandmaster_01');
    const parsed = parseQrDeepLink(new URL(url).search);
    assert.deepEqual(parsed, { kind: 'add_friend', username: 'grandmaster_01' });
  });

  it('builds and parses 1v1 Challenge QR deep links cleanly', () => {
    const url = buildChallengeQrUrl('https://indchess.vercel.app', '', 'ab12cd');
    assert.equal(url, 'https://indchess.vercel.app/?join=AB12CD');
    const parsed = parseQrDeepLink(new URL(url).search);
    assert.deepEqual(parsed, { kind: 'join_room', roomCode: 'AB12CD' });
  });

  it('supports legacy ?room= and ?player= params', () => {
    assert.deepEqual(parseQrDeepLink('?room=XYZ789'), { kind: 'join_room', roomCode: 'XYZ789' });
    assert.deepEqual(parseQrDeepLink('?player=ind_player'), {
      kind: 'add_friend',
      username: 'ind_player',
    });
  });

  it('rejects malformed handles and room codes', () => {
    assert.equal(sanitizeUsernameHandle('a'), null);
    assert.equal(sanitizeUsernameHandle('bad handle!'), null);
    assert.equal(sanitizeRoomCode('12'), null);
    assert.deepEqual(parseQrDeepLink('?addFriend=<script>'), { kind: 'none' });
    assert.deepEqual(parseQrDeepLink('?join=!!'), { kind: 'none' });
  });
});
