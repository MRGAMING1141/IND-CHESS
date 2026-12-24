import test from 'node:test';
import assert from 'node:assert/strict';
import { generateBlindfoldQuestion, getSquareColor } from './blindfoldTrainer';

test('getSquareColor matches standard chessboard parity', () => {
  assert.equal(getSquareColor('a1'), 'Dark');
  assert.equal(getSquareColor('h1'), 'Light');
  assert.equal(getSquareColor('e4'), 'Light');
  assert.equal(getSquareColor('f6'), 'Dark');
  assert.equal(getSquareColor('d8'), 'Dark');
  assert.equal(getSquareColor('e8'), 'Light');
});

test('generateBlindfoldQuestion produces valid options containing the exact answer across all 3 modes', () => {
  for (const mode of ['color', 'attack', 'sequence'] as const) {
    for (let i = 0; i < 6; i++) {
      const q = generateBlindfoldQuestion(mode, i);
      assert.ok(q.prompt.length > 8);
      assert.ok(q.options.includes(q.answer), `Expected answer ${q.answer} in options for ${mode}#${i}`);
      assert.ok(q.fen.split(' ').length >= 4);
    }
  }
});
