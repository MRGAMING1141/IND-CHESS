import assert from 'node:assert/strict';
import test from 'node:test';
import { OPENING_DRILLS, evaluateDrillMove, shouldAutoReply } from './openingTrainer.ts';

test('OPENING_DRILLS loads curated playable lines from book catalog', () => {
  assert.ok(OPENING_DRILLS.length >= 6);
  for (const drill of OPENING_DRILLS) {
    assert.ok(drill.moves.length >= 3);
    assert.ok(drill.side === 'w' || drill.side === 'b');
  }
});

test('evaluateDrillMove checks SAN ignoring decoration and detects completion', () => {
  const drill = { moves: ['e4', 'e5', 'Nf3', 'Nc6'], side: 'w' as const };
  const wrong = evaluateDrillMove(drill, 0, 'd4');
  assert.equal(wrong.ok, false);
  assert.equal(wrong.expectedSan, 'e4');
  assert.equal(wrong.nextPlyIndex, 0);

  const ok = evaluateDrillMove(drill, 0, 'e4!');
  assert.equal(ok.ok, true);
  assert.equal(ok.nextPlyIndex, 1);
  assert.equal(ok.isComplete, false);
  assert.equal(shouldAutoReply(drill, 1), true);

  const last = evaluateDrillMove(drill, 3, 'Nc6');
  assert.equal(last.ok, true);
  assert.equal(last.isComplete, true);
  assert.equal(shouldAutoReply(drill, 4), false);
});
