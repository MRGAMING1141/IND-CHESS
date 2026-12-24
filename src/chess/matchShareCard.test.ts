import assert from 'node:assert/strict';
import test from 'node:test';
import { buildMatchShareCardData } from './matchShareCard.ts';

test('buildMatchShareCardData formats win, draw, accuracy, and blunders cleanly', () => {
  const win = buildMatchShareCardData({
    whiteName: 'Aarav',
    blackName: 'Vikram',
    result: '1-0',
    resultReason: 'checkmate',
    timeControl: '3+0',
    openingName: 'Italian Game',
    whiteAccuracy: 91.4,
    blackAccuracy: 74.2,
    whiteBlunders: 0,
    blackBlunders: 2,
    moveCount: 44,
  });
  assert.equal(win.headline, 'Aarav Wins');
  assert.equal(win.resultLabel, '1–0');
  assert.equal(win.statsLine, 'Accuracy 91% vs 74% · Blunders 0 / 2');
  assert.ok(win.subtitle.includes('22 moves'));

  const draw = buildMatchShareCardData({
    whiteName: 'Aarav',
    blackName: 'Meera',
    result: '1/2-1/2',
  });
  assert.equal(draw.headline, 'Match Drawn');
  assert.equal(draw.resultLabel, '½–½');
});
