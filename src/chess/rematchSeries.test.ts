import assert from 'node:assert/strict';
import test from 'node:test';
import { formatRematchSeriesLabel, recordRematchSeriesOutcome } from './rematchSeries.ts';

test('rematch series tracks wins, losses, draws, and win streak per opponent', () => {
  let s = recordRematchSeriesOutcome(null, 'opp-1', 'win', 1);
  assert.equal(formatRematchSeriesLabel(s), 'Series 1-0');

  s = recordRematchSeriesOutcome(s, 'opp-1', 'win', 2);
  assert.equal(formatRematchSeriesLabel(s), 'Series 2-0 · 2W streak');

  s = recordRematchSeriesOutcome(s, 'opp-1', 'draw', 3);
  assert.equal(formatRematchSeriesLabel(s), 'Series 2-0-1');

  s = recordRematchSeriesOutcome(s, 'opp-2', 'win', 4);
  assert.equal(formatRematchSeriesLabel(s), 'Series 1-0');
});
