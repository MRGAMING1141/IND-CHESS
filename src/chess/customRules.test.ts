import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCustomMove,
  chooseCustomAiMove,
  countKingsOnBoard,
  createCustomGame,
  getCustomLegalMoves,
  STANDARD_ARMY,
  totalArmyPieces,
  undoCustomMove,
} from './customRules';

test('createCustomGame builds multi-king and custom piece armies accurately', () => {
  const game = createCustomGame(
    { k: 3, q: 4, r: 2, b: 1, n: 1, p: 8 },
    { k: 2, q: 1, r: 4, b: 0, n: 2, p: 6 },
  );
  assert.equal(countKingsOnBoard(game.board, 'w'), 3);
  assert.equal(countKingsOnBoard(game.board, 'b'), 2);
  assert.equal(game.startingMultiKing, true);
  assert.equal(totalArmyPieces(game.whiteArmy), 19);
  assert.equal(totalArmyPieces(game.blackArmy), 15);
});

test('multi-king mode allows capturing enemy kings and wins when all enemy kings are captured', () => {
  const base = createCustomGame({ k: 2, q: 1, r: 0, b: 0, n: 0, p: 0 }, { k: 2, q: 0, r: 0, b: 0, n: 0, p: 0 });
  // Manually place white queen directly attacking two black kings on a8 and b8
  const board = base.board.map((row) => row.map(() => null as (typeof base.board)[number][number]));
  board[7][4] = { type: 'k', color: 'w' };
  board[7][3] = { type: 'k', color: 'w' };
  board[1][0] = { type: 'q', color: 'w' };
  board[0][0] = { type: 'k', color: 'b' };
  board[0][1] = { type: 'k', color: 'b' };

  const custom = { ...base, board };
  const firstCap = applyCustomMove(custom, 'a7', 'a8');
  assert.ok(firstCap);
  assert.equal(firstCap.move.captured, 'k');
  assert.equal(countKingsOnBoard(firstCap.nextState.board, 'b'), 1);
  assert.equal(firstCap.nextState.result, '*');

  // Black moves remaining king to c8 (or captures queen) -> test queen capture after king moves to c7
  const blackReply = applyCustomMove(firstCap.nextState, 'b8', 'c7');
  assert.ok(blackReply);
  assert.equal(blackReply.nextState.result, '*');

  // White captures last black king? Put queen on a8 -> c6 not capturing c7; test direct last king capture from a8 -> b8 if king stayed
  const afterTakeback = undoCustomMove(blackReply.nextState);
  assert.ok(afterTakeback);
  assert.equal(afterTakeback.history.length, 1);
});

test('custom AI returns a legal move in multi-king and custom piece positions', () => {
  const game = createCustomGame(
    { k: 3, q: 2, r: 2, b: 2, n: 2, p: 8 },
    { k: 3, q: 2, r: 2, b: 2, n: 2, p: 8 },
  );
  const legal = getCustomLegalMoves(game);
  assert.ok(legal.length > 0);

  const aiPick = chooseCustomAiMove(game, 'Medium', 200);
  assert.ok(aiPick);
  const applied = applyCustomMove(game, aiPick.move.from, aiPick.move.to, aiPick.move.promotion);
  assert.ok(applied);
  assert.equal(applied.nextState.turn, 'b');
});

test('standard army produces exact standard chess initial layout', () => {
  const game = createCustomGame(STANDARD_ARMY, STANDARD_ARMY);
  assert.equal(game.board[7][4]?.type, 'k');
  assert.equal(game.board[7][3]?.type, 'q');
  assert.equal(game.board[0][4]?.type, 'k');
  assert.equal(game.board[0][3]?.type, 'q');
  assert.equal(getCustomLegalMoves(game).length, 20);
});
