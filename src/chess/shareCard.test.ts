import assert from 'node:assert/strict';
import test from 'node:test';
import { buildRankCardData, getRatingTierLabel } from './shareCard.ts';

test('buildRankCardData derives tier, win rate, and clean share caption', () => {
  const card = buildRankCardData({
    displayName: 'Aarav',
    username: '@aarav_chess',
    rating: 1450,
    highestRating: 1520,
    wins: 12,
    losses: 6,
    draws: 2,
    puzzlesSolved: 40,
    puzzleRating: 1580,
  });

  assert.equal(card.tierLabel, 'Tactician');
  assert.equal(card.username, 'aarav_chess');
  assert.equal(card.winRatePct, 65);
  assert.match(card.shareText, /IND Chess · Aarav \(@aarav_chess\)/);
  assert.match(card.shareText, /1450 ELO/);
  assert.equal(getRatingTierLabel(2250), 'Grandmaster Tier');
  assert.equal(getRatingTierLabel(400), 'Starter Tier');
});
