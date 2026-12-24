import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildActivityHeatmap,
  buildRatingTrendSeries,
  computeOpeningWinRates,
  computeTimeControlBreakdown,
  countMasteredBots,
  getBotMasteryTier,
  recordBotMasteryOutcome,
} from './playerStats.ts';
import type { LocalGameRecord } from './types.ts';

const GAMES: LocalGameRecord[] = [
  {
    id: 'g1',
    mode: 'online',
    whiteName: 'Aarav',
    blackName: 'Vikram',
    timeControl: '3+0',
    result: '1-0',
    resultReason: 'checkmate',
    pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4',
    fen: '',
    moveCount: 5,
    ratingDelta: 14,
    dateIso: '2026-12-20T10:00:00.000Z',
  },
  {
    id: 'g2',
    mode: 'online',
    whiteName: 'Aarav',
    blackName: 'Meera',
    timeControl: '10+0',
    result: '0-1',
    resultReason: 'resignation',
    pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4',
    fen: '',
    moveCount: 5,
    ratingDelta: -10,
    dateIso: '2026-12-21T10:00:00.000Z',
  },
  {
    id: 'g3',
    mode: 'ai',
    whiteName: 'Aarav',
    blackName: 'Bot Rohan',
    timeControl: '5+0',
    result: '1-0',
    resultReason: 'checkmate',
    pgn: '1. d4 d5 2. c4',
    fen: '',
    moveCount: 3,
    ratingDelta: 0,
    dateIso: '2026-12-21T12:00:00.000Z',
  },
];

test('computeOpeningWinRates and computeTimeControlBreakdown aggregate accurately', () => {
  const openings = computeOpeningWinRates(GAMES, 'Aarav');
  assert.ok(openings.length >= 2);
  assert.equal(openings[0].games, 2);
  assert.equal(openings[0].winRatePct, 50);

  const tc = computeTimeControlBreakdown(GAMES, 'Aarav');
  assert.ok(tc.some((r) => r.category === 'Blitz' && r.wins === 1));
  assert.ok(tc.some((r) => r.category === 'Rapid' && r.losses === 1));
  assert.ok(tc.some((r) => r.category === 'Bot' && r.wins === 1));
});

test('buildRatingTrendSeries works backward cleanly from current rating', () => {
  const series = buildRatingTrendSeries(GAMES, 1204);
  assert.equal(series[series.length - 1].rating, 1204);
  assert.equal(series[0].rating, 1200);
});

test('buildActivityHeatmap creates exact day window with intensity levels', () => {
  const nowMs = Date.parse('2026-12-23T00:00:00.000Z');
  const cells = buildActivityHeatmap(
    GAMES,
    [{ dateIso: '2026-12-21T08:00:00.000Z', solved: true }],
    14,
    nowMs,
  );
  assert.equal(cells.length, 14);
  const dec21 = cells.find((c) => c.dateKey === '2026-12-21');
  assert.ok(dec21);
  assert.equal(dec21.gamesCount, 2);
  assert.equal(dec21.puzzlesCount, 1);
  assert.equal(dec21.total, 3);
  assert.equal(dec21.level, 2);
});

test('bot ladder mastery tiers climb from none to bronze, silver, gold, and crown', () => {
  let map = {};
  assert.equal(getBotMasteryTier(undefined), 'none');
  map = recordBotMasteryOutcome(map, 'rohan', 'win');
  assert.equal(getBotMasteryTier(map['rohan' as keyof typeof map]), 'bronze');
  assert.equal(countMasteredBots(map), 1);
  map = recordBotMasteryOutcome(map, 'rohan', 'win');
  assert.equal(getBotMasteryTier(map['rohan' as keyof typeof map]), 'silver');
  map = recordBotMasteryOutcome(map, 'rohan', 'win');
  assert.equal(getBotMasteryTier(map['rohan' as keyof typeof map]), 'gold');
  map = recordBotMasteryOutcome(map, 'rohan', 'win');
  map = recordBotMasteryOutcome(map, 'rohan', 'win');
  assert.equal(getBotMasteryTier(map['rohan' as keyof typeof map]), 'crown');
});
