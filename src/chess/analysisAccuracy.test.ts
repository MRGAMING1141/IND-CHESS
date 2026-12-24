import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeGamePgn,
  classifyMoveByWinLoss,
  computeMoveAccuracyFromWinLoss,
  cpToWinPercent,
} from './engine';
import { describeCoachMove, formatEvalLabel } from './evalGraph';

test('win-percentage accuracy curve matches realistic chess expectations', () => {
  assert.equal(Math.round(cpToWinPercent(0)), 50);
  assert.ok(cpToWinPercent(300) > 72 && cpToWinPercent(300) < 80);
  assert.ok(cpToWinPercent(-300) > 20 && cpToWinPercent(-300) < 28);

  // Perfect move scores 100
  assert.equal(computeMoveAccuracyFromWinLoss(0), 100);
  // Small slip scores very high
  assert.ok(computeMoveAccuracyFromWinLoss(2) > 90);
  // Major balanced-game blunder drops sharply
  assert.ok(computeMoveAccuracyFromWinLoss(35) < 25);
});

test('winning-side cushion is not falsely flagged as a blunder compared to game-flipping swing', () => {
  // +8.0 -> +6.5: still completely winning, minimal win% drop
  const cushionDrop = cpToWinPercent(800) - cpToWinPercent(650);
  assert.ok(cushionDrop < 4, `Expected small win% drop while crushing, got ${cushionDrop}`);
  const cushionClass = classifyMoveByWinLoss(cushionDrop, 150, false);
  assert.notEqual(cushionClass, 'blunder');
  assert.notEqual(cushionClass, 'mistake');

  // +1.5 -> -2.0: loses winning advantage and falls behind
  const flipDrop = cpToWinPercent(150) - cpToWinPercent(-200);
  assert.ok(flipDrop > 25, `Expected large win% swing on game flip, got ${flipDrop}`);
  assert.equal(classifyMoveByWinLoss(flipDrop, 350, false), 'blunder');
});

test('Scholar mate blunder is accurately detected as a blunder allowing mate', () => {
  const scholarsMatePgn = '1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#';
  const report = analyzeGamePgn(scholarsMatePgn, 3);
  assert.equal(report.moves.length, 7);

  const nf6Move = report.moves[5]; // 3...Nf6??
  assert.equal(nf6Move.san, 'Nf6');
  assert.equal(nf6Move.classification, 'blunder', '3...Nf6?? must be flagged as a blunder');
  assert.ok(report.biggestBlunder?.san === 'Nf6', 'Biggest blunder should be 3...Nf6??');

  const qxf7Move = report.moves[6]; // 4. Qxf7#
  assert.equal(qxf7Move.san, 'Qxf7#');
  assert.equal(qxf7Move.classification, 'best');

  const coach = describeCoachMove(nf6Move);
  assert.equal(coach.tone, 'danger');
  assert.ok(
    coach.detail.includes('checkmate') || coach.detail.includes('pawns'),
    'Coach detail should explain the tactical disaster cleanly',
  );
});

test('standard classical opening yields high accuracy with zero false blunders', () => {
  const italianPgn = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6';
  const report = analyzeGamePgn(italianPgn, 3);
  assert.equal(report.moves.length, 8);
  assert.ok(
    report.whiteAccuracy >= 88,
    `Expected high white accuracy in classical opening, got ${report.whiteAccuracy}`,
  );
  assert.ok(
    report.blackAccuracy >= 88,
    `Expected high black accuracy in classical opening, got ${report.blackAccuracy}`,
  );
  assert.equal(report.countsTotal.blunder, 0);
  assert.equal(report.countsTotal.mistake, 0);
});

test('formatEvalLabel shows exact mate distance for engine mate scores and preserves generic +M', () => {
  assert.equal(formatEvalLabel(99999), '+M1');
  assert.equal(formatEvalLabel(99997), '+M2');
  assert.equal(formatEvalLabel(-99998), '-M1');
  assert.equal(formatEvalLabel(-99995), '-M3');
  assert.equal(formatEvalLabel(9500), '+M');
  assert.equal(formatEvalLabel(-9500), '-M');
});

test('analyzeGamePgn detects early tactical error 2...f6? and flags winning move Nxe5', () => {
  const damianoPgn = '1. e4 e5 2. Nf3 f6 3. Nxe5 fxe5 4. Qh5+ g6 5. Qxe5+';
  const report = analyzeGamePgn(damianoPgn, 3);
  assert.equal(report.moves.length, 9);

  const f6Move = report.moves[3]; // 2...f6?
  assert.equal(f6Move.san, 'f6');
  assert.ok(
    ['inaccuracy', 'mistake', 'blunder'].includes(f6Move.classification),
    `Expected 2...f6 to be flagged as error, got ${f6Move.classification} (cpLoss=${f6Move.cpLoss})`,
  );

  const fxe5Move = report.moves[5]; // 3...fxe5??
  assert.equal(fxe5Move.san, 'fxe5');
  assert.ok(
    ['mistake', 'blunder'].includes(fxe5Move.classification),
    `Expected 3...fxe5?? to be flagged as mistake/blunder, got ${fxe5Move.classification} (cpLoss=${fxe5Move.cpLoss})`,
  );
});

test('analyzeGamePgn analyzes a 30-move (60-ply) game accurately without hanging', () => {
  const longPgn =
    '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d3 d6 6. O-O a6 7. a4 Ba7 8. h3 O-O 9. Re1 h6 10. Nbd2 Re8 11. Nf1 Be6 12. Bxe6 Rxe6 13. Be3 Bxe3 14. Nxe3 d5 15. Qc2 Qd7 16. Rad1 Rd8 17. b4 b5 18. axb5 axb5 19. Nf5 Ne7 20. Ng3 Ng6 21. d4 exd4 22. Nxd4 Ree8 23. Nb3 Qc6 24. exd5 Rxe1+ 25. Rxe1 Nxd5 26. Nc5 Ndf4 27. Qe4 Qxe4 28. Ngxe4 Ne5 29. Ra1 Nc4 30. Ra7 c6';
  const report = analyzeGamePgn(longPgn, 3);
  assert.equal(report.moves.length, 60);
  assert.ok(report.analysisMs < 8500, `Analysis took too long: ${report.analysisMs}ms`);
  assert.ok(report.whiteAccuracy >= 0 && report.whiteAccuracy <= 100);
  assert.ok(report.blackAccuracy >= 0 && report.blackAccuracy <= 100);
});
