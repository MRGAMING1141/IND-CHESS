import assert from 'node:assert/strict';
import test from 'node:test';
import { Chess } from 'chess.js';
import {
  ENDGAME_DRILLS,
  evaluateEndgameMove,
  shouldEndgameAutoReply,
} from './endgameTrainer.ts';

test('every endgame drill has a valid FEN and legal UCI move sequence', () => {
  assert.ok(ENDGAME_DRILLS.length >= 6);
  for (const drill of ENDGAME_DRILLS) {
    const board = new Chess(drill.fen);
    assert.equal(board.turn(), drill.side, `turn mismatch on ${drill.id}`);
    for (const uci of drill.moves) {
      const mv = board.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci[4] || undefined,
      });
      assert.ok(mv, `illegal move ${uci} in ${drill.id}`);
    }
  }
});

test('evaluateEndgameMove validates correct/wrong moves and auto-reply cadence', () => {
  const mateDrill = ENDGAME_DRILLS[0];
  const bad = evaluateEndgameMove(mateDrill, 0, 'g6g5');
  assert.equal(bad.ok, false);
  assert.equal(bad.isComplete, false);
  assert.equal(bad.expectedUci, 'f7g7');

  const ok = evaluateEndgameMove(mateDrill, 0, 'f7g7');
  assert.equal(ok.ok, true);
  assert.equal(ok.isComplete, true);

  const multi = ENDGAME_DRILLS.find((d) => d.moves.length >= 3)!;
  assert.equal(shouldEndgameAutoReply(multi, 0), false);
  assert.equal(shouldEndgameAutoReply(multi, 1), true);
});
