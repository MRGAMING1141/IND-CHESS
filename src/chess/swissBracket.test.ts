import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createSwissTournament,
  formatSwissStandingsText,
  generateNextSwissRound,
  isSwissRoundComplete,
  setSwissMatchResult,
} from './swissBracket.ts';

test('Swiss bracket handles odd player counts with bye, pairings, and Buchholz standings', () => {
  let t = createSwissTournament('Friday Club', [
    { name: 'Alice', rating: 1500 },
    { name: 'Bob', rating: 1400 },
    { name: 'Chitra', rating: 1300 },
    { name: 'Dev', rating: 1200 },
    { name: 'Esha', rating: 1100 },
  ], 2);

  t = generateNextSwissRound(t);
  assert.equal(t.currentRound, 1);
  const r1 = t.pairings.filter((p) => p.round === 1);
  assert.equal(r1.length, 3); // 2 games + 1 bye
  assert.ok(r1.some((p) => p.blackId === null));

  assert.equal(isSwissRoundComplete(t), false);
  for (const m of r1) {
    if (m.result === 'pending') {
      t = setSwissMatchResult(t, m.id, '1-0');
    }
  }
  assert.equal(isSwissRoundComplete(t), true);

  t = generateNextSwissRound(t);
  assert.equal(t.currentRound, 2);
  const r2 = t.pairings.filter((p) => p.round === 2);
  for (const m of r2) {
    if (m.result === 'pending') {
      t = setSwissMatchResult(t, m.id, '1/2-1/2');
    }
  }
  assert.equal(t.status, 'completed');
  assert.ok(formatSwissStandingsText(t).includes('Friday Club — Round 2/2'));
  assert.ok(t.players[0].score >= t.players[t.players.length - 1].score);
});
