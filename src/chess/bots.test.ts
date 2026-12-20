import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOT_PERSONALITIES,
  getBotPersonalityById,
  getDefaultBotForDifficulty,
  pickBotPreferredOpeningMove,
} from './bots';

test('defines 6 named bots spanning Beginner to Max with increasing ELO', () => {
  assert.equal(BOT_PERSONALITIES.length, 6);
  for (let i = 1; i < BOT_PERSONALITIES.length; i++) {
    assert.ok(BOT_PERSONALITIES[i].elo > BOT_PERSONALITIES[i - 1].elo);
  }
});

test('getBotPersonalityById and getDefaultBotForDifficulty return valid entries', () => {
  assert.equal(getBotPersonalityById('kabir').name, 'Kabir');
  assert.equal(getDefaultBotForDifficulty('Hard').id, 'arjun');
  assert.equal(getBotPersonalityById(null).id, 'rohan');
});

test('pickBotPreferredOpeningMove selects bot repertoire move from legal candidates', () => {
  const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const meera = getBotPersonalityById('meera');
  const picked = pickBotPreferredOpeningMove(startFen, meera, ['e2e4', 'd2d4', 'c2c4'], true);
  assert.equal(picked, 'd2d4');

  const vikram = getBotPersonalityById('vikram');
  const afterE4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
  assert.equal(pickBotPreferredOpeningMove(afterE4, vikram, ['e7e5', 'c7c5'], true), 'c7c5');
});
