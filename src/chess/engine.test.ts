import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { analyzeGamePgn, classifyMoveLoss, evaluatePositionWhiteCp, findBestMove } from './engine';
import { applyCustomMove, createCustomGame, customGameToPgn, getCustomLegalMoves, STANDARD_ARMY } from './customRules';
import type { AiDifficulty } from './types';

test('engine finds forced mate in 1 immediately', () => {
  const fen = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1';
  const result = findBestMove(fen, { difficulty: 'Hard', deterministic: true });
  assert.ok(result);
  assert.equal(result.bestMoveUci, 'd1d8');
  assert.equal(result.bestMoveSan, 'Rd8#');
  assert.equal(result.mateIn, 1);
});

test('engine captures an undefended queen instead of passive moves', () => {
  const fen = '4k3/8/8/3q4/8/8/3R4/4K3 w - - 0 1';
  const result = findBestMove(fen, { difficulty: 'Medium', deterministic: true });
  assert.ok(result);
  assert.equal(result.bestMoveUci, 'd2d5');
});

test('Expert and Max engines find forced tactical mate-in-2 and refuse hanging queen traps', () => {
  // Forced mate in 2: 1. Qd8+! Rxd8 2. Rxd8# (Ra8 defends d8 so it's not mate in 1)
  const ladderMateFen = 'r5k1/5ppp/8/8/8/3Q4/5PPP/3R2K1 w - - 0 1';
  const expert = findBestMove(ladderMateFen, { difficulty: 'Expert' });
  assert.ok(expert);
  assert.equal(expert.bestMoveUci, 'd3d8');
  assert.equal(expert.mateIn, 2);

  // Queen must NOT capture a pawn defended by a pawn (e.g. Qxd5?? loses to cxd5!)
  const trapFen = '4k3/8/2p5/3p4/8/3Q4/8/4K3 w - - 0 1';
  const maxRes = findBestMove(trapFen, { difficulty: 'Max' });
  assert.ok(maxRes);
  assert.notEqual(maxRes.bestMoveUci, 'd3d5');
});

test('engine returns legal moves across all 6 difficulty levels', () => {
  const levels: AiDifficulty[] = ['Beginner', 'Easy', 'Medium', 'Hard', 'Expert', 'Max'];
  const startFen = new Chess().fen();
  for (const level of levels) {
    const res = findBestMove(startFen, { difficulty: level, timeLimitMs: 120 });
    assert.ok(res, `Expected legal move for ${level}`);
    const g = new Chess(startFen);
    const applied = g.move({
      from: res.bestMoveUci.slice(0, 2),
      to: res.bestMoveUci.slice(2, 4),
      promotion: res.bestMoveUci[4] || undefined,
    });
    assert.ok(applied, `Move ${res.bestMoveUci} must be legal at ${level}`);
  }
});

test('position evaluation favors side with extra queen', () => {
  const equalGame = new Chess();
  assert.equal(evaluatePositionWhiteCp(equalGame), 0);

  const whiteUpQueen = new Chess('4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1');
  assert.ok(evaluatePositionWhiteCp(whiteUpQueen) > 800);
});

test('move classification and PGN analysis produce valid accuracy scores and 8-tier counts', () => {
  assert.equal(classifyMoveLoss(0, true), 'best');
  assert.equal(classifyMoveLoss(28, false), 'excellent');
  assert.equal(classifyMoveLoss(28, false, { isCheck: true }), 'tricky');
  assert.equal(classifyMoveLoss(50, false), 'good');
  assert.equal(classifyMoveLoss(110, false), 'inaccuracy');
  assert.equal(classifyMoveLoss(210, false), 'mistake');
  assert.equal(classifyMoveLoss(400, false), 'blunder');

  const samplePgn = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O Nf6';
  const report = analyzeGamePgn(samplePgn, 1);
  assert.equal(report.moves.length, 8);
  assert.ok(report.whiteAccuracy >= 10 && report.whiteAccuracy <= 100);
  assert.ok(report.blackAccuracy >= 10 && report.blackAccuracy <= 100);
  assert.ok(typeof report.analysisMs === 'number' && report.analysisMs < 1500);

  const whiteSum = Object.values(report.countsWhite).reduce((a, b) => a + b, 0);
  const blackSum = Object.values(report.countsBlack).reduce((a, b) => a + b, 0);
  const totalSum = Object.values(report.countsTotal).reduce((a, b) => a + b, 0);
  assert.equal(whiteSum, 4);
  assert.equal(blackSum, 4);
  assert.equal(totalSum, 8);
});

test('analyzeGamePgn handles custom setup FEN PGN and customGameToPgn round-trip without throwing Invalid move', () => {
  const customPgn = `[Event "Custom Game"]
[SetUp "1"]
[FEN "rnbqkbnr/pppppQpp/4Q1QQ/8/8/8/4K3 b kq - 0 1"]

1... Nf6 2. Qxf7#`;

  const report = analyzeGamePgn(customPgn, 1);
  assert.ok(report);
  assert.ok(Array.isArray(report.moves));

  let state = createCustomGame({ ...STANDARD_ARMY, q: 3 }, STANDARD_ARMY);
  const legal1 = getCustomLegalMoves(state);
  assert.ok(legal1.length > 0);
  const step1 = applyCustomMove(state, legal1[0].from, legal1[0].to, legal1[0].promotion);
  assert.ok(step1);
  state = step1.nextState;
  const legal2 = getCustomLegalMoves(state);
  assert.ok(legal2.length > 0);
  const step2 = applyCustomMove(state, legal2[0].from, legal2[0].to, legal2[0].promotion);
  assert.ok(step2);
  state = step2.nextState;
  const pgn = customGameToPgn(state);
  assert.match(pgn, /\[SetUp "1"\]/);
  assert.match(pgn, /\[FEN "/);
  const customReport = analyzeGamePgn(pgn, 1);
  assert.equal(customReport.moves.length, 2);
});


