import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateRoomJoinState,
  HOST_STALE_WAITING_TTL_MS,
  isValidNormalizedRoomCode,
  isWaitingRoomExpired,
  normalizeRoomCode,
  ROOM_WAITING_TTL_MS,
} from '../utils/roomCode';

test('1) Host creates room, Guest joins with lowercase and whitespace-padded code', () => {
  const entered = ' mra6zu ';
  const normalized = normalizeRoomCode(entered);
  assert.equal(normalized, 'MRA6ZU');
  assert.equal(isValidNormalizedRoomCode(normalized), true);

  const evalResult = evaluateRoomJoinState({
    status: 'waiting',
    creatorUid: 'host_uid',
    whiteUid: 'host_uid',
    blackUid: '',
    participantUids: ['host_uid'],
    myUid: 'guest_uid',
    createdAtMs: 1_000_000,
    updatedAtMs: 1_000_000,
    nowMs: 1_005_000,
  });

  assert.equal(evalResult.canJoin, true);
  assert.equal(evalResult.isAlreadyInRoom, false);
  assert.equal(evalResult.logicalStatus, 'waiting');
});

test('2) Host trying to join own waiting room gets OWN_ROOM message instead of permission error', () => {
  const evalResult = evaluateRoomJoinState({
    status: 'waiting',
    creatorUid: 'host_uid',
    whiteUid: 'host_uid',
    blackUid: '',
    participantUids: ['host_uid'],
    myUid: 'host_uid',
    createdAtMs: 1_000_000,
    updatedAtMs: 1_000_000,
    nowMs: 1_005_000,
  });

  assert.equal(evalResult.canJoin, false);
  assert.equal(evalResult.errorCode, 'OWN_ROOM');
  assert.equal(evalResult.message, 'This is your room, wait for opponent');
});

test('3) Guest joining full or active room gets ROOM_PLAYING or ALREADY_IN_ROOM (for existing player)', () => {
  const thirdUser = evaluateRoomJoinState({
    status: 'active',
    creatorUid: 'host_uid',
    whiteUid: 'host_uid',
    blackUid: 'player2_uid',
    participantUids: ['host_uid', 'player2_uid'],
    myUid: 'guest3_uid',
    createdAtMs: 1_000_000,
    updatedAtMs: 1_005_000,
    nowMs: 1_010_000,
  });
  assert.equal(thirdUser.canJoin, false);
  assert.equal(thirdUser.errorCode, 'ROOM_PLAYING');
  assert.equal(thirdUser.message, 'This game already started');

  const alreadyIn = evaluateRoomJoinState({
    status: 'active',
    creatorUid: 'host_uid',
    whiteUid: 'host_uid',
    blackUid: 'player2_uid',
    participantUids: ['host_uid', 'player2_uid'],
    myUid: 'player2_uid',
    createdAtMs: 1_000_000,
    updatedAtMs: 1_005_000,
    nowMs: 1_010_000,
  });
  assert.equal(alreadyIn.canJoin, false);
  assert.equal(alreadyIn.errorCode, 'ALREADY_IN_ROOM');
  assert.equal(alreadyIn.message, 'You are already in this room');
  assert.equal(alreadyIn.isAlreadyInRoom, true);
});

test('4) Guest joining finished or abandoned room gets specific state messages', () => {
  const finished = evaluateRoomJoinState({
    status: 'completed',
    creatorUid: 'host_uid',
    whiteUid: 'host_uid',
    blackUid: 'player2_uid',
    participantUids: ['host_uid', 'player2_uid'],
    myUid: 'guest_uid',
    createdAtMs: 1_000_000,
    updatedAtMs: 1_050_000,
    nowMs: 1_100_000,
  });
  assert.equal(finished.canJoin, false);
  assert.equal(finished.errorCode, 'ROOM_FINISHED');
  assert.equal(finished.message, 'This room is finished. Create new room');

  const abandoned = evaluateRoomJoinState({
    status: 'aborted',
    creatorUid: 'host_uid',
    whiteUid: 'host_uid',
    blackUid: '',
    participantUids: ['host_uid'],
    myUid: 'guest_uid',
    createdAtMs: 1_000_000,
    updatedAtMs: 1_050_000,
    nowMs: 1_100_000,
  });
  assert.equal(abandoned.canJoin, false);
  assert.equal(abandoned.errorCode, 'ROOM_ABANDONED');
  assert.equal(abandoned.message, 'Room expired');
});

test('5) Concurrent race fallback: second guest sees both seats filled and gets ROOM_FULL / ROOM_PLAYING', () => {
  const raceSecondJoiner = evaluateRoomJoinState({
    status: 'waiting',
    creatorUid: 'host_uid',
    whiteUid: 'host_uid',
    blackUid: 'winner_uid',
    participantUids: ['host_uid', 'winner_uid'],
    myUid: 'loser_uid',
    createdAtMs: 1_000_000,
    updatedAtMs: 1_005_000,
    nowMs: 1_006_000,
  });
  assert.equal(raceSecondJoiner.canJoin, false);
  assert.equal(raceSecondJoiner.errorCode, 'ROOM_FULL');
  assert.equal(raceSecondJoiner.message, 'This game already started');
});

test('6) Host refreshes after create (<15m) stays joinable; >15m expires to abandoned', () => {
  const createdAt = 1_000_000;
  assert.equal(isWaitingRoomExpired(createdAt, createdAt, createdAt + HOST_STALE_WAITING_TTL_MS - 1000), false);
  assert.equal(isWaitingRoomExpired(createdAt, createdAt, createdAt + ROOM_WAITING_TTL_MS - 1000), false);
  assert.equal(isWaitingRoomExpired(createdAt, createdAt, createdAt + ROOM_WAITING_TTL_MS + 1000), true);

  const afterRefreshFresh = evaluateRoomJoinState({
    status: 'waiting',
    creatorUid: 'host_uid',
    whiteUid: 'host_uid',
    blackUid: '',
    participantUids: ['host_uid'],
    myUid: 'guest_uid',
    createdAtMs: createdAt,
    updatedAtMs: createdAt,
    nowMs: createdAt + 120_000,
  });
  assert.equal(afterRefreshFresh.canJoin, true);

  const afterTtlExpired = evaluateRoomJoinState({
    status: 'waiting',
    creatorUid: 'host_uid',
    whiteUid: 'host_uid',
    blackUid: '',
    participantUids: ['host_uid'],
    myUid: 'guest_uid',
    createdAtMs: createdAt,
    updatedAtMs: createdAt,
    nowMs: createdAt + ROOM_WAITING_TTL_MS + 1_000,
  });
  assert.equal(afterTtlExpired.canJoin, false);
  assert.equal(afterTtlExpired.errorCode, 'ROOM_ABANDONED');
  assert.equal(afterTtlExpired.isExpired, true);
  assert.equal(afterTtlExpired.message, 'Room expired');
});

test('7) Host entering own code identifies OWN_ROOM cleanly without permission error', () => {
  const ownRoom = evaluateRoomJoinState({
    status: 'waiting',
    creatorUid: 'TMVH_UID',
    whiteUid: 'TMVH_UID',
    blackUid: '',
    participantUids: ['TMVH_UID'],
    myUid: 'TMVH_UID',
    createdAtMs: Date.now() - 30_000,
    updatedAtMs: Date.now() - 30_000,
  });
  assert.equal(ownRoom.canJoin, false);
  assert.equal(ownRoom.errorCode, 'OWN_ROOM');
  assert.equal(ownRoom.isAlreadyInRoom, true);
  assert.match(ownRoom.message ?? '', /This is your room/i);
});

