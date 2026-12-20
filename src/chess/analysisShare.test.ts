import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEmptyMoveQualityCounts,
  buildMatchOverviewShareText,
  summarizeMoveQualities,
} from './analysisShare';
import type { AnalyzedMove } from './types';

function makeMove(
  color: 'w' | 'b',
  classification: AnalyzedMove['classification'],
  ply = 1,
  san = 'e4',
  cpLoss = 0,
  bestMoveSan = 'e4',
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
    evalAfterCp: 0,
    bestMoveUci: 'e2e4',
    bestMoveSan,
    cpLoss,
    classification,
  };
}

test('summarizeMoveQualities aggregates all 8 move classifications per side and total', () => {
  const empty = buildEmptyMoveQualityCounts();
  assert.equal(Object.keys(empty).length, 8);

  const moves: AnalyzedMove[] = [
    makeMove('w', 'brilliant', 1),
    makeMove('b', 'best', 2),
    makeMove('w', 'excellent', 3),
    makeMove('b', 'tricky', 4),
    makeMove('w', 'good', 5),
    makeMove('b', 'inaccuracy', 6),
    makeMove('w', 'mistake', 7),
    makeMove('b', 'blunder', 8),
  ];

  const { countsWhite, countsBlack, countsTotal } = summarizeMoveQualities(moves);
  assert.equal(countsWhite.brilliant, 1);
  assert.equal(countsWhite.excellent, 1);
  assert.equal(countsWhite.good, 1);
  assert.equal(countsWhite.mistake, 1);
  assert.equal(countsBlack.best, 1);
  assert.equal(countsBlack.tricky, 1);
  assert.equal(countsBlack.inaccuracy, 1);
  assert.equal(countsBlack.blunder, 1);

  assert.equal(countsTotal.brilliant, 1);
  assert.equal(countsTotal.best, 1);
  assert.equal(countsTotal.tricky, 1);
  assert.equal(countsTotal.blunder, 1);
});

test('buildMatchOverviewShareText formats readable match breakdown for sharing', () => {
  const countsWhite = { ...buildEmptyMoveQualityCounts(), best: 5, excellent: 3, tricky: 1 };
  const countsBlack = { ...buildEmptyMoveQualityCounts(), good: 4, blunder: 2 };
  const text = buildMatchOverviewShareText({
    whiteName: 'Arjun',
    blackName: 'IND Bot',
    result: '1-0',
    resultReason: 'checkmate',
    timeControl: '10+0',
    summary: {
      whiteAccuracy: 91,
      blackAccuracy: 64,
      countsWhite,
      countsBlack,
      countsTotal: countsWhite,
      moves: [makeMove('b', 'blunder', 26, 'Kh8', 450, 'Kf8'), makeMove('w', 'brilliant', 27, 'Qxf7+', 0, 'Qxf7+')],
      bestMoment: makeMove('w', 'brilliant', 27, 'Qxf7+', 0, 'Qxf7+'),
      biggestBlunder: makeMove('b', 'blunder', 26, 'Kh8', 450, 'Kf8'),
      analysisMs: 140,
    },
    appUrl: 'https://indchess.vercel.app',
  });

  assert.ok(text.includes('IND Chess Match Overview (1-0 · 10+0)'));
  assert.ok(text.includes('Arjun (91% acc) vs IND Bot (64% acc)'));
  assert.ok(text.includes('1 Tricky'));
  assert.ok(text.includes('2 Blunder'));
  assert.ok(text.includes('Top Move: 14. Qxf7+'));
  assert.ok(text.includes('Play on IND Chess'));
  assert.ok(!text.includes('https://'));
  assert.ok(!text.includes('http://'));
});
