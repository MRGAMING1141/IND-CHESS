import test from 'node:test';
import assert from 'node:assert/strict';
import { detectOpeningFromMoves, formatOpeningLabel } from './openings';

test('returns null on empty move list', () => {
  assert.equal(detectOpeningFromMoves([]), null);
});

test('detects Italian Game Giuoco Piano Main Line from longest prefix', () => {
  const match = detectOpeningFromMoves(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd4', 'exd4']);
  assert.ok(match);
  assert.equal(match.eco, 'C54');
  assert.equal(match.name, 'Italian Game');
  assert.equal(match.variation, 'Giuoco Piano Attack');
  assert.equal(formatOpeningLabel(match), 'Italian Game · Giuoco Piano Attack');
});

test('detects Sicilian Najdorf variation', () => {
  const match = detectOpeningFromMoves(['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6']);
  assert.ok(match);
  assert.equal(match.eco, 'B90');
  assert.equal(match.name, 'Sicilian Defense');
  assert.equal(match.variation, 'Najdorf Variation');
});

test('detects Queen Gambit Declined and ignores check/mate suffixes', () => {
  const match = detectOpeningFromMoves(['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Nf3+']);
  assert.ok(match);
  assert.equal(match.eco, 'D37');
  assert.equal(match.name, "Queen's Gambit Declined");
});

test('detects London System for d4 Nf6 Bf4 move order', () => {
  const match = detectOpeningFromMoves(['d4', 'Nf6', 'Bf4', 'd5']);
  assert.ok(match);
  assert.equal(match.eco, 'D02');
  assert.equal(match.name, 'London System');
});
