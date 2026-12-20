import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { ACTIVE_PUZZLES, getDailyPuzzle } from './puzzles';
import { CHESS_LESSONS } from './lessons';

test('every puzzle FEN and solution sequence is 100% legal and achieves mate where labeled', () => {
  assert.ok(ACTIVE_PUZZLES.length >= 18);
  for (const puzzle of ACTIVE_PUZZLES) {
    const game = new Chess(puzzle.fen);
    for (const uci of puzzle.solution) {
      const moved = game.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci[4] || undefined,
      });
      assert.ok(moved, `Illegal move ${uci} in puzzle ${puzzle.id}`);
    }
    if (puzzle.category === 'Mate in 1' || puzzle.category === 'Mate in 2' || puzzle.category === 'Back Rank') {
      assert.equal(game.isCheckmate(), true, `Puzzle ${puzzle.id} must end in checkmate`);
    }
  }
});

test('ind-puz-005 pins the Black bishop cleanly with no counter-capture or king defense', () => {
  const pinPuzzle = ACTIVE_PUZZLES.find((p) => p.id === 'ind-puz-005');
  assert.ok(pinPuzzle, 'ind-puz-005 must exist');
  const game = new Chess(pinPuzzle.fen);
  const moved = game.move({ from: 'd1', to: 'e1' });
  assert.ok(moved, '1. Re1 must be legal');
  const blackMoves = game.moves({ verbose: true });
  assert.ok(blackMoves.length > 0, 'Black must not be stalemated');
  // Pinned bishop on e5 cannot move or capture the rook on e1
  assert.equal(
    blackMoves.some((m) => m.from === 'e5' || m.to === 'e1'),
    false,
    'Pinned piece must not escape or capture Re1',
  );
  // No Black reply can defend e5 so White safely wins the bishop next move
  for (const reply of blackMoves) {
    const afterReply = new Chess(game.fen());
    afterReply.move(reply);
    assert.equal(
      afterReply.isAttacked('e5', 'b'),
      false,
      `Black reply ${reply.san} should not be able to defend the pinned bishop on e5`,
    );
  }
});

test('daily puzzle selection is deterministic for a given UTC calendar day', () => {
  const d1 = getDailyPuzzle(new Date('2026-12-14T02:00:00Z'));
  const d2 = getDailyPuzzle(new Date('2026-12-14T22:00:00Z'));
  assert.equal(d1.id, d2.id);
});

test('every interactive lesson exercise FEN and accepted moves are legal in chess.js', () => {
  assert.ok(CHESS_LESSONS.length >= 9);
  for (const lesson of CHESS_LESSONS) {
    assert.ok(lesson.acceptedMoves.length > 0, `Lesson ${lesson.id} needs accepted moves`);
    for (const uci of lesson.acceptedMoves) {
      const game = new Chess(lesson.fen);
      const moved = game.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci[4] || undefined,
      });
      assert.ok(moved, `Illegal lesson move ${uci} in ${lesson.id}`);
    }
  }
});
