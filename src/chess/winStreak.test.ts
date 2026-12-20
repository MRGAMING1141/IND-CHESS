import test from 'node:test';
import assert from 'node:assert/strict';
import { computeLocalWinStreak, computeWinStreakLeaderboard } from './winStreak';
import type { ChessGameDoc, LocalGameRecord } from './types';

function makeGame(
  id: string,
  whiteUid: string,
  blackUid: string,
  result: ChessGameDoc['result'],
  ts: number,
): ChessGameDoc {
  return {
    id,
    roomCode: id,
    mode: 'online',
    visibility: 'public',
    rated: true,
    timeControl: '5+0',
    initialSeconds: 300,
    incrementSeconds: 0,
    whiteUid,
    whiteName: whiteUid,
    whiteRating: 1200,
    blackUid,
    blackName: blackUid,
    blackRating: 1200,
    fen: '',
    pgn: '',
    moveCount: 20,
    lastMoveUci: '',
    turn: 'w',
    whiteTimeMs: 0,
    blackTimeMs: 0,
    status: 'completed',
    result,
    resultReason: 'checkmate',
    drawOfferBy: '',
    ratingDeltaWhite: 0,
    ratingDeltaBlack: 0,
    spectatorCount: 0,
    creatorUid: whiteUid,
    participantUids: [whiteUid, blackUid],
    createdAt: ts,
    updatedAt: ts,
  };
}

test('computeWinStreakLeaderboard ranks active win streaks ahead of ended best streaks', () => {
  const games = [
    makeGame('g1', 'alice', 'bob', '1-0', 100),
    makeGame('g2', 'bob', 'alice', '0-1', 200),
    makeGame('g3', 'alice', 'carol', '1-0', 300),
    // Alice loses -> current drops to 0, best stays 3
    makeGame('g4', 'carol', 'alice', '1-0', 400),
    // Carol wins a 2nd in a row -> current 2, best 2
    makeGame('g5', 'bob', 'carol', '0-1', 500),
    // Draw resets bob (already 0) and carol (drops 2 -> 0) if present
  ];

  const rows = computeWinStreakLeaderboard(games);
  assert.equal(rows[0].uid, 'carol');
  assert.equal(rows[0].currentStreak, 2);
  assert.equal(rows[0].bestStreak, 2);

  assert.equal(rows[1].uid, 'alice');
  assert.equal(rows[1].currentStreak, 0);
  assert.equal(rows[1].bestStreak, 3);
  assert.equal(rows[1].wins, 3);
});

test('computeWinStreakLeaderboard resets streak on draws', () => {
  const games = [
    makeGame('g1', 'a', 'b', '1-0', 100),
    makeGame('g2', 'a', 'b', '1-0', 200),
    makeGame('g3', 'a', 'b', '1/2-1/2', 300),
  ];
  const rows = computeWinStreakLeaderboard(games);
  assert.equal(rows[0].uid, 'a');
  assert.equal(rows[0].currentStreak, 0);
  assert.equal(rows[0].bestStreak, 2);
});

test('computeLocalWinStreak tracks AI/online local wins and resets on draw/loss', () => {
  const localGames: LocalGameRecord[] = [
    {
      id: 'l1',
      mode: 'ai',
      whiteName: 'You',
      blackName: 'Bot',
      timeControl: '10+0',
      result: '1-0',
      resultReason: 'checkmate',
      pgn: '',
      fen: '',
      moveCount: 30,
      ratingDelta: 10,
      dateIso: '2026-12-01T10:00:00Z',
    },
    {
      id: 'l2',
      mode: 'ai',
      whiteName: 'Bot',
      blackName: 'You',
      timeControl: '10+0',
      result: '0-1',
      resultReason: 'checkmate',
      pgn: '',
      fen: '',
      moveCount: 25,
      ratingDelta: 12,
      dateIso: '2026-12-02T10:00:00Z',
    },
    {
      id: 'l3',
      mode: 'ai',
      whiteName: 'You',
      blackName: 'Bot',
      timeControl: '10+0',
      result: '0-1',
      resultReason: 'resign',
      pgn: '',
      fen: '',
      moveCount: 20,
      ratingDelta: -10,
      dateIso: '2026-12-03T10:00:00Z',
    },
    {
      id: 'l4',
      mode: 'ai',
      whiteName: 'You',
      blackName: 'Bot',
      timeControl: '10+0',
      result: '1-0',
      resultReason: 'checkmate',
      pgn: '',
      fen: '',
      moveCount: 28,
      ratingDelta: 10,
      dateIso: '2026-12-04T10:00:00Z',
    },
  ];
  const streak = computeLocalWinStreak(localGames, 'You');
  assert.equal(streak.bestStreak, 2);
  assert.equal(streak.currentStreak, 1);
  assert.equal(streak.wins, 3);
  assert.equal(streak.games, 4);
});
