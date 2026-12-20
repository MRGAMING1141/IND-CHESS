import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEvalGraphGeometry,
  buildMoveSheetRows,
  describeCoachMove,
  findNearestPlyForX,
  findNextKeyMomentPly,
  formatEvalLabel,
  normalizeEvalCp,
} from './evalGraph';
import type { AnalyzedMove } from './types';

function makeMove(
  ply: number,
  color: 'w' | 'b',
  san: string,
  evalAfterCp: number,
  classification: AnalyzedMove['classification'],
  cpLoss = 0,
  bestMoveSan = san,
): AnalyzedMove {
  return {
    ply,
    moveNumber: Math.ceil(ply / 2),
    color,
    san,
    uci: 'e2e4',
    fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    fenAfter: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    evalBeforeCp: 0,
    evalAfterCp,
    cpLoss,
    bestMoveUci: 'e2e4',
    bestMoveSan,
    classification,
  };
}

test('normalizeEvalCp and formatEvalLabel handle edges cleanly', () => {
  assert.equal(normalizeEvalCp(0), 0);
  assert.ok(normalizeEvalCp(400) > 0.6 && normalizeEvalCp(400) < 0.9);
  assert.ok(normalizeEvalCp(-400) < -0.6 && normalizeEvalCp(-400) > -0.9);
  assert.equal(normalizeEvalCp(99999), normalizeEvalCp(900));

  assert.equal(formatEvalLabel(0), '0.0');
  assert.equal(formatEvalLabel(140), '+1.4');
  assert.equal(formatEvalLabel(-250), '-2.5');
  assert.equal(formatEvalLabel(9500), '+M');
  assert.equal(formatEvalLabel(-9500), '-M');
});

test('buildEvalGraphGeometry produces start + per-ply points and hit-testing works', () => {
  const moves = [
    makeMove(1, 'w', 'e4', 35, 'best'),
    makeMove(2, 'b', 'e5', -10, 'good', 15, 'c5'),
    makeMove(3, 'w', 'Qh5', -320, 'blunder', 310, 'Nf3'),
  ];
  const geo = buildEvalGraphGeometry(moves, 400, 100);
  assert.equal(geo.points.length, 4);
  assert.equal(geo.points[0].ply, 0);
  assert.equal(geo.points[0].y, 50);
  assert.ok(geo.points[1].y < 50, 'positive White eval sits above midline');
  assert.ok(geo.points[3].y > 50, 'negative Black eval sits below midline');
  assert.equal(findNearestPlyForX(geo.points, geo.points[2].x), 2);
  assert.equal(findNearestPlyForX(geo.points, 9999), 3);
});

test('buildMoveSheetRows pairs half-moves into classic numbered columns', () => {
  const positions = [
    { san: 'Start' },
    { san: 'e4' },
    { san: 'e5' },
    { san: 'Nf3' },
  ];
  const moves = [
    makeMove(1, 'w', 'e4', 30, 'best'),
    makeMove(2, 'b', 'e5', 0, 'excellent'),
    makeMove(3, 'w', 'Nf3', -280, 'blunder', 280, 'Bc4'),
  ];
  const rows = buildMoveSheetRows(positions, moves);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].moveNumber, 1);
  assert.equal(rows[0].white?.san, 'e4');
  assert.equal(rows[0].white?.mark, '★');
  assert.equal(rows[0].black?.san, 'e5');
  assert.equal(rows[1].moveNumber, 2);
  assert.equal(rows[1].white?.mark, '??');
  assert.equal(rows[1].black, null);
});

test('findNextKeyMomentPly wraps across blunders and brilliant moves', () => {
  const moves = [
    makeMove(1, 'w', 'e4', 30, 'best'),
    makeMove(2, 'b', 'f6', 210, 'mistake', 180, 'e5'),
    makeMove(3, 'w', 'Qh5+', 500, 'brilliant'),
    makeMove(4, 'b', 'g6', 450, 'blunder', 420, 'Kd7'),
  ];
  assert.equal(findNextKeyMomentPly(moves, 0, 'next', 'errors'), 2);
  assert.equal(findNextKeyMomentPly(moves, 2, 'next', 'errors'), 4);
  assert.equal(findNextKeyMomentPly(moves, 4, 'next', 'errors'), 2);
  assert.equal(findNextKeyMomentPly(moves, 4, 'prev', 'errors'), 2);
  assert.equal(findNextKeyMomentPly(moves, 2, 'next', 'all'), 3);
});

test('describeCoachMove returns tailored human-readable feedback', () => {
  const blunder = describeCoachMove(makeMove(4, 'b', 'g6', 450, 'blunder', 420, 'Kd7'));
  assert.equal(blunder.tone, 'danger');
  assert.ok(blunder.headline.includes('Blunder'));
  assert.ok(blunder.detail.includes('Kd7'));

  const brilliant = describeCoachMove(makeMove(3, 'w', 'Qh5+', 500, 'brilliant'));
  assert.equal(brilliant.tone, 'positive');
  assert.ok(brilliant.headline.includes('Brilliant'));
});
